// 입금 한 건과 후원 신청 한 건을 맞춰 보는 규칙.
// Deno(Edge Function)와 Node(테스트) 양쪽에서 그대로 돌아가도록 외부 의존성이 없다.

export interface DonationLike {
  id: string;
  donor_name: string;
  amount: number;
  created_at: string;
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

export function normalizeName(name: string): string {
  return name
    .normalize("NFC")
    .replace(/\(.*?\)/g, "") // "홍길동(토스)" 같은 괄호 꼬리표 제거
    .replace(/[^0-9A-Za-z가-힣*]/g, "")
    .toLowerCase();
}

// depositName: 알림에 찍힌 이름. 은행이 일부를 가리거나(홍*동) 앞부분만 보여 줄 수 있다.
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

export function inWindow(donation: DonationLike, deposit: DepositLike): boolean {
  const diff = Date.parse(deposit.received_at) - Date.parse(donation.created_at);
  return diff >= -MATCH_SLACK_MS && diff <= MATCH_WINDOW_MS;
}

// 입금 한 건에 대해, 대기 중인 신청 목록에서 연결할 신청을 고른다. 확실하지 않으면 null.
//  - 금액이 같고 시간 범위 안이어야 한다.
//  - 알림에서 이름을 읽었으면 이름도 맞아야 한다. 같은 이름과 금액이 여럿이면 가장 최근 신청.
//    (새로고침 등으로 다시 신청한 경우 지금 보고 있는 화면이 확인되어야 하고,
//     동명이인이 같은 금액을 보낼 때도 방금 신청한 사람이 방금 송금했을 가능성이 높다.)
//  - 이름을 못 읽었으면, 후보가 정확히 하나일 때만 연결한다.
export function pickDonation<T extends DonationLike>(deposit: DepositLike, pending: T[]): T | null {
  const candidates = pending
    .filter((d) => d.amount === deposit.amount && inWindow(d, deposit))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  if (deposit.depositor_name) {
    const named = candidates.filter((d) => namesMatch(deposit.depositor_name!, d.donor_name));
    return named[0] ?? null;
  }
  return candidates.length === 1 ? candidates[0] : null;
}
