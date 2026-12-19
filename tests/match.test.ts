import { test } from "node:test";
import assert from "node:assert/strict";
import { namesMatch, pickDonation, type DonationLike, type DepositLike } from "../supabase/functions/_shared/match.ts";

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

test("이름을 못 읽은 입금은 후보가 하나일 때만 연결", () => {
  assert.equal(pickDonation(dep(null, 7000, 2), [don("a", "홍길동", 7000, 0)])?.id, "a");
  assert.equal(pickDonation(dep(null, 7000, 2), [don("a", "홍길동", 7000, 0), don("b", "김철수", 7000, 1)]), null);
});

test("시간 범위", () => {
  const pending = [don("a", "홍길동", 5000, 0)];
  assert.equal(pickDonation(dep("홍길동", 5000, -1), pending)?.id, "a"); // 신청 1분 전 송금은 인정
  assert.equal(pickDonation(dep("홍길동", 5000, -10), pending), null); // 10분 전 입금은 다른 사람 것일 수 있음
  assert.equal(pickDonation(dep("홍길동", 5000, 25 * 60), pending), null); // 하루 넘게 지난 입금
});
