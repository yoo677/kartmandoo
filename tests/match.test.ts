import { test } from "node:test";
import assert from "node:assert/strict";
import { namesMatch, pairDeposits, pickDonation, type DonationLike, type DepositLike } from "../supabase/functions/_shared/match.ts";

const T0 = Date.parse("2026-12-19T10:00:00Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
const don = (id: string, donor_name: string, amount: number, minutes: number): DonationLike => ({ id, donor_name, amount, created_at: at(minutes) });
const dep = (depositor_name: string | null, amount: number, minutes: number): DepositLike => ({ id: "dep", depositor_name, amount, received_at: at(minutes) });

test("이름 비교", () => {
  assert.ok(namesMatch("홍길동", "홍 길동"));
  assert.ok(namesMatch("홍*동", "홍길동"));
  assert.ok(namesMatch("홍길동(토스)", "홍길동"));
  assert.ok(namesMatch("서울과학고", "서울과학고물리동아리")); // 잘린 이름
  assert.ok(!namesMatch("홍*동", "홍길순"));
  assert.ok(!namesMatch("김", "김철수")); // 너무 짧은 앞부분은 인정 안 함
  assert.ok(!namesMatch("홍길동", "홍길순"));
});

test("금액과 이름이 맞으면 연결", () => {
  const pending = [don("a", "홍길동", 5000, 0), don("b", "김철수", 5000, 1)];
  assert.equal(pickDonation(dep("김철수", 5000, 3), pending)?.id, "b");
});

test("이름이 다르면 연결하지 않음", () => {
  assert.equal(pickDonation(dep("이영희", 5000, 3), [don("a", "홍길동", 5000, 0)]), null);
});

test("금액이 다르면 연결하지 않음", () => {
  assert.equal(pickDonation(dep("홍길동", 5001, 3), [don("a", "홍길동", 5000, 0)]), null);
});

test("같은 이름과 금액이 여럿이면 가장 최근 신청", () => {
  const pending = [don("early", "홍길동", 5000, 1), don("late", "홍길동", 5000, 5)];
  assert.equal(pickDonation(dep("홍길동", 5000, 6), pending)?.id, "late");
});

test("먼저 신청하고 늦게 송금한 사람은 다음 입금을 받음", () => {
  // early가 신청하고 송금을 미루는 동안 late가 신청하고 먼저 송금
  let pending = [don("early", "홍길동", 5000, 0), don("late", "홍길동", 5000, 3)];
  const first = pickDonation(dep("홍길동", 5000, 4), pending);
  assert.equal(first?.id, "late");
  pending = pending.filter((d) => d.id !== first!.id);
  assert.equal(pickDonation(dep("홍길동", 5000, 10), pending)?.id, "early");
});

// 송금 완료를 누른 신청. claimed: 처음 누른 시각(분), checked: 마지막 확인 시각(분)
const claimed = (id: string, amount: number, created: number, claimedAt: number, checked = claimedAt): DonationLike =>
  ({ ...don(id, id, amount, created), claimed_at: at(claimedAt), checked_at: at(checked) });
const udep = (id: string, amount: number, minutes: number): DepositLike => ({ id, depositor_name: null, amount, received_at: at(minutes) });

test("이름 없는 입금은 송금 완료를 누른 후보가 하나일 때만 연결", () => {
  assert.equal(pickDonation(udep("d", 7000, 2), [claimed("a", 7000, 0, 3)])?.id, "a");
  assert.equal(pickDonation(udep("d", 7000, 2), [claimed("a", 7000, 0, 3), claimed("b", 7000, 1, 3)]), null);
});

test("송금 완료를 누르지 않은 신청에는 이름 없는 입금을 연결하지 않음", () => {
  assert.equal(pickDonation(udep("d", 7000, 2), [don("a", "홍길동", 7000, 0)]), null);
  // 신청만 하고 떠난 사람이 있어도, 누른 사람이 하나면 그 사람에게 연결
  assert.equal(pickDonation(udep("d", 7000, 2), [don("gone", "홍길동", 7000, 0), claimed("b", 7000, 1, 3)])?.id, "b");
});

test("이름 없는 입금의 시간 범위", () => {
  const pending = [claimed("a", 5000, 0, 5, 7)];
  assert.equal(pickDonation(udep("d", 5000, -1), pending)?.id, "a"); // 신청 직전 송금
  assert.equal(pickDonation(udep("d", 5000, -10), pending), null); // 신청보다 한참 전 입금
  assert.equal(pickDonation(udep("d", 5000, 16), pending)?.id, "a"); // 마지막 확인 뒤 10분 안
  assert.equal(pickDonation(udep("d", 5000, 18), pending), null); // 마지막 확인 뒤 10분 넘음
});

test("같은 금액을 두 사람이 보내고 입금도 두 건이면 둘 다 연결", () => {
  const pending = [claimed("a", 5000, 0, 2), claimed("b", 5000, 1, 3)];
  assert.deepEqual(pairDeposits([udep("d1", 5000, 2)], pending), []); // 한 건뿐이면 누구 것인지 모름
  const pairs = pairDeposits([udep("d1", 5000, 2), udep("d2", 5000, 3)], pending);
  assert.deepEqual(pairs.map((p) => p.donation).sort(), ["a", "b"]);
  assert.equal(new Set(pairs.map((p) => p.deposit)).size, 2);
});

test("여러 건을 한꺼번에 맞출 때 금액과 이름 규칙을 그대로 따름", () => {
  const pending = [claimed("a", 5000, 0, 2), claimed("b", 9000, 0, 2), don("kim", "김철수", 5000, 0)];
  const deposits = [udep("d1", 9000, 1), udep("d2", 5000, 1), { id: "d3", depositor_name: "김철수", amount: 5000, received_at: at(30) }];
  const got = Object.fromEntries(pairDeposits(deposits, pending).map((p) => [p.deposit, p.donation]));
  assert.deepEqual(got, { d1: "b", d2: "a", d3: "kim" });
});

test("시간 범위", () => {
  const pending = [don("a", "홍길동", 5000, 0)];
  assert.equal(pickDonation(dep("홍길동", 5000, -1), pending)?.id, "a"); // 신청 1분 전 송금은 인정
  assert.equal(pickDonation(dep("홍길동", 5000, -10), pending), null); // 10분 전 입금은 다른 사람 것일 수 있음
  assert.equal(pickDonation(dep("홍길동", 5000, 25 * 60), pending), null); // 하루 넘게 지난 입금
});
