// 후원자용 공개 API
//  POST { action: "create", name, amount, anonymous }  → { id, amount, donor_name }
//  POST { action: "check", id }                        → { status: "pending" | "confirmed" }
//  POST { action: "feed" }                             → { donations, messages }  순위표와 응원 게시판용
//  POST { action: "post_message", name, text }         → { ok }
// feed는 입금이 확인된 후원만 돌려준다. 익명 후원은 실제 이름 대신 별명을 돌려준다.
import { corsHeaders, ipHash, json, serviceClient } from "../_shared/http.ts";
import { normalizeName } from "../_shared/match.ts";
import { matchDonation } from "../_shared/matching.ts";

const MIN_AMOUNT = Number(Deno.env.get("MIN_AMOUNT") ?? "100");
const MAX_AMOUNT = Number(Deno.env.get("MAX_AMOUNT") ?? "1000000");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 학교 와이파이는 여러 사람이 같은 IP로 나오므로 IP별 제한은 느슨하게 둔다.
const CREATE_PER_IP = { count: 20, ms: 10 * 60 * 1000 };
const MESSAGE_PER_IP = { count: 5, ms: 60 * 1000 };
const MESSAGE_GLOBAL = { count: 30, ms: 60 * 1000 };

type Db = ReturnType<typeof serviceClient>;

async function countRecent(db: Db, table: string, ms: number, ip: string | null): Promise<number> {
  let q = db.from(table).select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - ms).toISOString());
  if (ip) q = q.eq("ip_hash", ip);
  const { count, error } = await q;
  if (error) throw error;
  return count ?? 0;
}

// 줄바꿈을 뺀 제어 문자를 지운다.
const clean = (s: unknown) => String(s ?? "").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim();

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
    if (body.action === "feed") {
      const [donations, messages] = await Promise.all([
        db.from("donations").select("id, donor_name, amount, anonymous, alias, confirmed_at")
          .eq("status", "confirmed").order("confirmed_at", { ascending: false }).limit(1000),
        db.from("messages").select("id, name, body, created_at").order("created_at", { ascending: false }).limit(300),
      ]);
      if (donations.error) throw donations.error;
      if (messages.error) throw messages.error;
      return json({
        donations: donations.data.map((d) => ({ id: d.id, name: d.anonymous ? d.alias : d.donor_name, anonymous: d.anonymous, amount: d.amount, at: d.confirmed_at })),
        messages: messages.data.map((m) => ({ id: m.id, name: m.name, text: m.body, at: m.created_at })),
      });
    }

    if (body.action === "create") {
      const name = clean(body.name).replace(/\n/g, " ");
      const amount = Number(body.amount);
      if (!normalizeName(name) || name.length > 20) {
        return json({ error: "이름은 1~20자로 적어 주세요." }, 400);
      }
      if (!Number.isInteger(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
        return json({ error: `금액은 ${MIN_AMOUNT.toLocaleString()}원 이상 ${MAX_AMOUNT.toLocaleString()}원 이하로 적어 주세요.` }, 400);
      }
      const ip = await ipHash(req);
      if (ip && (await countRecent(db, "donations", CREATE_PER_IP.ms, ip)) >= CREATE_PER_IP.count) {
        return json({ error: "신청이 너무 많아요. 잠시 뒤 다시 해 주세요." }, 429);
      }
      const { data, error } = await db
        .from("donations")
        .insert({ donor_name: name, amount, anonymous: body.anonymous === true, ip_hash: ip })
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
        .select("id, amount, status, claimed_at")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!donation) return json({ error: "신청을 찾을 수 없다." }, 404);
      if (donation.status === "confirmed") return json({ status: "confirmed" });

      // 송금 완료를 누른 신청만 이름 없는 입금의 후보가 된다. 확인 요청이 올 때마다 시각을 갱신한다.
      const now = new Date().toISOString();
      const { error: upErr } = await db
        .from("donations")
        .update({ checked_at: now, claimed_at: donation.claimed_at ?? now })
        .eq("id", id)
        .eq("status", "pending");
      if (upErr) throw upErr;

      const matched = await matchDonation(db, donation);
      return json({ status: matched ? "confirmed" : "pending" });
    }

    if (body.action === "post_message") {
      const name = clean(body.name).replace(/\n/g, " ").slice(0, 12);
      const text = clean(body.text);
      if (!text || text.length > 150) return json({ error: "응원 글은 1~150자로 적어 주세요." }, 400);
      const ip = await ipHash(req);
      if (ip && (await countRecent(db, "messages", MESSAGE_PER_IP.ms, ip)) >= MESSAGE_PER_IP.count) {
        return json({ error: "글을 너무 자주 쓰고 있어요. 1분 뒤에 다시 써 주세요." }, 429);
      }
      if ((await countRecent(db, "messages", MESSAGE_GLOBAL.ms, null)) >= MESSAGE_GLOBAL.count) {
        return json({ error: "지금 글이 너무 많이 올라오고 있어요. 잠시 뒤 다시 써 주세요." }, 429);
      }
      const { error } = await db.from("messages").insert({ name, body: text, ip_hash: ip });
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "알 수 없는 action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "서버 오류" }, 500);
  }
});
