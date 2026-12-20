// 맨 위 두 건이 실제로 확인한 토스머니 입금 알림 문구다(2026-12-20, 100원 송금으로 확인). 이름이 나오지 않는다.
// 나머지는 다른 형식이 와도 읽을 수 있게 넣어 둔 추정 형식이다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNotification } from "../supabase/functions/_shared/parse.ts";

const cases: Array<[string, string, { amount: number; name: string | null } | null]> = [
  ["토스머니 입금", "100원이 입금됐어요", { amount: 100, name: null }],
  ["토스머니 입금", "10,000원이 입금됐어요", { amount: 10000, name: null }],
  ["입금 10,000원", "홍길동님이 보냈어요", { amount: 10000, name: "홍길동" }],
  ["토스뱅크", "홍길동님이 10,000원을 보냈어요", { amount: 10000, name: "홍길동" }],
  ["입금", "입금 25,000원 | 김철수\n잔액 1,234,000원", { amount: 25000, name: "김철수" }],
  ["", "이영희 3,000원 입금", { amount: 3000, name: "이영희" }],
  ["입금 5,000원", "홍*동 → 내 토스뱅크 통장", { amount: 5000, name: "홍*동" }],
  ["입금 1,000,000원", "", { amount: 1000000, name: null }],
  ["토스뱅크", "잔액 50,000원\n입금 7,000원 박민수", { amount: 7000, name: "박민수" }],
  // 입금이 아닌 알림
  ["출금 10,000원", "편의점", null],
  ["토스뱅크", "홍길동님에게 10,000원을 보냈어요", null],
  ["결제", "스타벅스 4,500원 승인", null],
  ["광고", "이번 주 혜택을 확인하세요", null],
];

for (const [title, text, expected] of cases) {
  test(`${title} / ${text.replace(/\n/g, " ")}`, () => {
    assert.deepEqual(parseNotification(title, text), expected);
  });
}
