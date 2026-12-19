// 은행 앱 입금 알림 문구에서 입금자명과 금액을 뽑는다.
// 토스뱅크 알림의 실제 문구는 아직 확인하지 못했다. 아래 패턴은 흔한 형식을 넓게 잡은 추정이고,
// 실제 알림을 받아 본 뒤 tests/parse.test.ts에 예시를 추가하고 패턴을 다듬어야 한다.

export interface ParsedDeposit {
  amount: number;
  name: string | null;
}

// 내가 돈을 보낸 알림, 카드 결제 알림 등은 입금이 아니다.
const OUTGOING = /(님에게|에게\s*[0-9,]+\s*원|출금|결제|승인|자동이체|이체했|송금했)/;
const INCOMING = /(입금|님이|받았|들어왔|보냈어요|보냈습니다)/;
const AMOUNT = /([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\s*원/;

const NAME_CHARS = "[0-9A-Za-z가-힣*()]";
const NAME_PATTERNS: RegExp[] = [
  // "홍길동님이 10,000원을 보냈어요"
  new RegExp(`(${NAME_CHARS}{1,20})\\s*님이`),
  // "입금 10,000원 | 홍길동", "입금 10,000원 홍길동"
  new RegExp(`입금\\s*[0-9,]+\\s*원\\s*[|ㅣ·:,\\-]?\\s*(${NAME_CHARS}{1,20})`),
  // "홍길동 10,000원 입금", "홍길동 | 10,000원 입금"
  new RegExp(`(${NAME_CHARS}{1,20})\\s*[|ㅣ·:,\\-]?\\s*[0-9,]+\\s*원\\s*입금`),
  // "홍길동 → 토스뱅크 통장"
  new RegExp(`(${NAME_CHARS}{1,20})\\s*(?:→|->|>)`),
];

const NOT_A_NAME = new Set(["입금", "출금", "잔액", "토스", "토스뱅크", "통장", "원", "내", "알림"]);

function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/g, "").trim();
  if (!name || NOT_A_NAME.has(name) || /^[0-9,]+$/.test(name)) return null;
  return name;
}

export function parseNotification(title: string | null | undefined, body: string | null | undefined): ParsedDeposit | null {
  const text = `${title ?? ""}\n${body ?? ""}`
    .replace(/잔액\s*[:：]?\s*[0-9,]+\s*원/g, " ") // 잔액 숫자를 금액으로 착각하지 않도록 제거
    .trim();
  if (!text) return null;
  if (OUTGOING.test(text) || !INCOMING.test(text)) return null;

  const amountMatch = text.match(AMOUNT);
  if (!amountMatch) return null;
  const amount = Number(amountMatch[1].replace(/,/g, ""));
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;

  for (const line of text.split("\n")) {
    for (const pattern of NAME_PATTERNS) {
      const m = line.match(pattern);
      const name = m ? cleanName(m[1]) : null;
      if (name) return { amount, name };
    }
  }
  return { amount, name: null };
}
