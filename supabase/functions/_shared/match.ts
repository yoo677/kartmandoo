// 입금과 후원 신청을 맞춰 보는 규칙.
// Deno(Edge Function)와 Node(테스트) 양쪽에서 그대로 돌아가도록 외부 의존성이 없다.
//
// 토스머니 입금 알림에는 보낸 사람 이름이 없다("100원이 입금됐어요"). 그래서 알림으로 들어온 입금은
// 금액과 시간만으로 맞춘다. 이름이 있는 입금(관리자가 직접 넣은 것)은 이름까지 본다.

export interface DonationLike {
  id: string;
  donor_name: string;
  amount: number;
  created_at: string;
  claimed_at?: string | null; // 송금 완료를 처음 누른 시각
  checked_at?: string | null; // 마지막으로 확인을 요청한 시각
}

export interface DepositLike {
  id: string;
  depositor_name: string | null;
  amount: number;
  received_at: string;
}

// 신청 버튼을 누르기 직전에 송금한 경우를 위해, 신청 시각보다 조금 이른 입금도 인정한다.
export const MATCH_SLACK_MS = 2 * 60 * 1000;
// 신청 후 이 시간이 지난 입금은 자동으로 연결하지 않는다(관리자 수동 처리).
export const MATCH_WINDOW_MS = 24 * 60 * 60 * 1000;
// 이름 없는 입금은 후원자 화면이 마지막으로 확인을 요청한 뒤 이 시간 안에 들어온 것까지만 연결한다.
export const UNNAMED_AFTER_MS = 10 * 60 * 1000;

export function normalizeName(name: string): string {
  return name
    .normalize("NFC")
    .replace(/\(.*?\)/g, "") // "홍길동(토스)" 같은 괄호 꼬리표 제거
    .replace(/[^0-9A-Za-z가-힣*]/g, "")
    .toLowerCase();
}

// depositName: 입금 쪽 이름. 은행이 일부를 가리거나(홍*동) 앞부분만 보여 줄 수 있다.
export function namesMatch(depositName: string, donorName: string): boolean {
  const dep = normalizeName(depositName);
  const don = normalizeName(donorName);
  if (!dep || !don) return false;
  if (dep === don) return true;

  if (dep.includes("*")) {
    if (dep.length !== don.length) return false;
    for (let i = 0; i < dep.length; i++) {
      if (dep[i] !== "*" && dep[i] !== don[i]) return false;
    }
    return true;
  }

  // 입금자명이 잘려서 오는 경우: 세 글자 이상 일치하면 앞부분 일치로 인정
  return dep.length >= 3 && don.startsWith(dep);
}

// 이름이 있는 입금용 시간 범위
export function inWindow(donation: DonationLike, deposit: DepositLike): boolean {
  const diff = Date.parse(deposit.received_at) - Date.parse(donation.created_at);
  return diff >= -MATCH_SLACK_MS && diff <= MATCH_WINDOW_MS;
}

// 이름 없는 입금용 시간 범위. 송금 완료를 누른 신청만 후보가 된다.
// 신청만 해 두고 떠난 사람의 신청에 다른 사람의 돈이 붙는 일을 막기 위해서다.
export function inUnnamedWindow(donation: DonationLike, deposit: DepositLike): boolean {
  if (!donation.claimed_at) return false;
  const t = Date.parse(deposit.received_at);
  const created = Date.parse(donation.created_at);
  const last = Date.parse(donation.checked_at ?? donation.claimed_at);
  return t >= created - MATCH_SLACK_MS && t <= Math.min(last + UNNAMED_AFTER_MS, created + MATCH_WINDOW_MS);
}

// 입금 한 건에 대해, 대기 중인 신청 목록에서 연결할 신청을 고른다. 확실하지 않으면 null.
//  - 금액이 같아야 한다.
//  - 이름이 있으면 이름도 맞아야 한다. 같은 이름과 금액이 여럿이면 가장 최근 신청.
//  - 이름이 없으면, 송금 완료를 누른 후보가 정확히 하나일 때만 연결한다.
export function pickDonation<T extends DonationLike>(deposit: DepositLike, pending: T[]): T | null {
  const sameAmount = pending.filter((d) => d.amount === deposit.amount);
  if (deposit.depositor_name) {
    const named = sameAmount
      .filter((d) => inWindow(d, deposit) && namesMatch(deposit.depositor_name!, d.donor_name))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return named[0] ?? null;
  }
  const candidates = sameAmount.filter((d) => inUnnamedWindow(d, deposit));
  return candidates.length === 1 ? candidates[0] : null;
}

export interface Pair {
  deposit: string;
  donation: string;
}

// 연결 안 된 입금 여러 건과 대기 중인 신청 여러 건을 한꺼번에 맞춘다.
//  1) 입금을 오래된 순으로 보며 pickDonation으로 확실한 것부터 연결한다.
//  2) 이름 없는 입금이 남았고 같은 금액의 후보가 둘 이상이면, 입금 건수가 후보 수 이상일 때만 순서대로 짝짓는다.
//     (두 사람이 같은 금액을 보냈고 입금도 두 건이면 누가 어느 입금인지는 몰라도 둘 다 보낸 것이다.
//      입금이 한 건뿐이면 누구 것인지 알 수 없으므로 연결하지 않고 관리자에게 넘긴다.)
export function pairDeposits(deposits: DepositLike[], pending: DonationLike[]): Pair[] {
  const pairs: Pair[] = [];
  let left = [...pending];
  const rest: DepositLike[] = [];
  const byTime = [...deposits].sort((a, b) => Date.parse(a.received_at) - Date.parse(b.received_at));

  for (const dep of byTime) {
    const target = pickDonation(dep, left);
    if (target) {
      pairs.push({ deposit: dep.id, donation: target.id });
      left = left.filter((d) => d.id !== target.id);
    } else {
      rest.push(dep);
    }
  }

  const unnamed = rest.filter((d) => !d.depositor_name);
  for (const amount of new Set(unnamed.map((d) => d.amount))) {
    let deps = unnamed.filter((d) => d.amount === amount);
    const cands = left
      .filter((d) => d.amount === amount && deps.some((dep) => inUnnamedWindow(d, dep)))
      .sort((a, b) => Date.parse(a.claimed_at!) - Date.parse(b.claimed_at!));
    if (cands.length < 2 || deps.length < cands.length) continue;
    for (const cand of cands) {
      const dep = deps.find((x) => inUnnamedWindow(cand, x));
      if (!dep) continue;
      pairs.push({ deposit: dep.id, donation: cand.id });
      deps = deps.filter((x) => x.id !== dep.id);
    }
  }
  return pairs;
}
