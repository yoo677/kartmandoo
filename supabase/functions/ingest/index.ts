// 태블릿(MacroDroid)이 은행 앱 알림을 보내는 곳.
// 토큰은 헤더 x-ingest-token 또는 쿼리 ?token= 으로 받는다.
// 본문은 JSON {title, text}, 폼 인코딩 title=...&text=..., 또는 알림 문구 그대로(text/plain) 모두 받는다.
// MacroDroid 변수에 따옴표나 줄바꿈이 섞이면 JSON이 깨지기 쉬워서 형식을 넓게 받는다.
import { corsHeaders, json, requireSecret, safeEqual, serviceClient } from "../_shared/http.ts";
import { parseNotification } from "../_shared/parse.ts";
import { matchDeposit } from "../_shared/matching.ts";

// 같은 알림이 연달아 두 번 전달되는 경우만 거른다.
// 토스머니 알림에는 이름이 없어서 두 사람이 같은 금액을 보내면 문구가 완전히 같다. 범위를 길게 잡으면 진짜 입금을 버리게 된다.
const DUPLICATE_WINDOW_MS = 5 * 1000;

async function readPayload(req: Request): Promise<{ title: string; text: string }> {
  const url = new URL(req.url);
  const raw = await req.text();
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj === "object") return { title: String(obj.title ?? ""), text: String(obj.text ?? "") };
  } catch { /* JSON이 아니면 아래로 */ }

  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(raw);
    return { title: form.get("title") ?? "", text: form.get("text") ?? "" };
  }
  if (!raw && (url.searchParams.has("title") || url.searchParams.has("text"))) {
    return { title: url.searchParams.get("title") ?? "", text: url.searchParams.get("text") ?? "" };
  }
  return { title: "", text: raw };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST만 받는다." }, 405);

  const expected = requireSecret("INGEST_TOKEN");
  const given = req.headers.get("x-ingest-token") ?? new URL(req.url).searchParams.get("token") ?? "";
  if (!safeEqual(given, expected)) return json({ error: "unauthorized" }, 401);

  const { title, text } = await readPayload(req);
  if (!title && !text) return json({ error: "알림 내용이 비어 있다." }, 400);

  const db = serviceClient();
  try {
    const since = new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString();
    const { data: dup } = await db
      .from("raw_notifications")
      .select("id")
      .eq("title", title)
      .eq("body", text)
      .gte("received_at", since)
      .limit(1);
    if (dup?.length) return json({ ok: true, duplicate: true });

    const parsed = parseNotification(title, text);
    let deposit: { id: string; depositor_name: string | null; amount: number; received_at: string } | null = null;
    if (parsed) {
      const { data, error } = await db
        .from("deposits")
        .insert({ depositor_name: parsed.name, amount: parsed.amount, raw_text: `${title}\n${text}`.trim(), source: "notification" })
        .select("id, depositor_name, amount, received_at")
        .single();
      if (error) throw error;
      deposit = data;
    }

    await db.from("raw_notifications").insert({ title, body: text, parsed: !!parsed, deposit_id: deposit?.id ?? null });

    const matchedDonation = deposit ? await matchDeposit(db, deposit) : null;
    return json({ ok: true, parsed, deposit_id: deposit?.id ?? null, matched_donation: matchedDonation });
  } catch (e) {
    console.error(e);
    return json({ error: "서버 오류" }, 500);
  }
});
