// 후원자용 공개 API
//  POST { action: "create", name, amount }  → { id, amount, donor_name }
//  POST { action: "check", id }             → { status: "pending" | "confirmed" }
// id(uuid)를 아는 사람만 자기 신청 상태를 볼 수 있다. 다른 사람의 이름이나 금액은 돌려주지 않는다.
import { corsHeaders, json, serviceClient } from "../_shared/http.ts";
import { normalizeName } from "../_shared/match.ts";
import { matchDonation } from "../_shared/matching.ts";

const MIN_AMOUNT = Number(Deno.env.get("MIN_AMOUNT") ?? "1000");
const MAX_AMOUNT = Number(Deno.env.get("MAX_AMOUNT") ?? "1000000");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST만 받는다." }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON 형식이 아니다." }, 400);
  }

  const db = serviceClient();
  try {
    if (body.action === "create") {
      const name = String(body.name ?? "").trim();
      const amount = Number(body.amount);
      if (!normalizeName(name) || name.length > 20) {
        return json({ error: "입금자명은 1~20자로 입력해 주세요." }, 400);
      }
      if (!Number.isInteger(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
        return json({ error: `금액은 ${MIN_AMOUNT.toLocaleString()}원 이상 ${MAX_AMOUNT.toLocaleString()}원 이하로 입력해 주세요.` }, 400);
      }
      const { data, error } = await db
        .from("donations")
        .insert({ donor_name: name, amount })
        .select("id, donor_name, amount")
        .single();
      if (error) throw error;
      return json(data);
    }

    if (body.action === "check") {
      const id = String(body.id ?? "");
      if (!UUID.test(id)) return json({ error: "잘못된 신청 번호다." }, 400);
      const { data: donation, error } = await db
        .from("donations")
        .select("id, donor_name, amount, created_at, status")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!donation) return json({ error: "신청을 찾을 수 없다." }, 404);
      if (donation.status === "confirmed") return json({ status: "confirmed" });

      const matched = await matchDonation(db, donation);
      return json({ status: matched ? "confirmed" : "pending" });
    }

    return json({ error: "알 수 없는 action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "서버 오류" }, 500);
  }
});
