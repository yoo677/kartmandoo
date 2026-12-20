// 관리자용 API. 헤더 x-admin-token 이 ADMIN_TOKEN 과 같아야 한다.
//  POST { action: "overview" }                              → 신청, 입금, 파싱 실패 알림 목록
//  POST { action: "match", deposit_id, donation_id }       → 수동 연결
//  POST { action: "release", deposit_id }                  → 연결 해제
//  POST { action: "add_deposit", name, amount }            → 알림을 놓친 입금을 수동으로 추가
//  POST { action: "parse", title, text }                   → 알림 문구 파싱 테스트(저장 안 함)
//  POST { action: "adopt", deposit_id, name, anonymous }   → 신청 없이 들어온 입금을 후원으로 등록
//  POST { action: "delete_donation", donation_id }         → 대기 중인 신청 삭제
//  POST { action: "delete_message", message_id }           → 응원 글 삭제
import { corsHeaders, json, requireSecret, safeEqual, serviceClient } from "../_shared/http.ts";
import { parseNotification } from "../_shared/parse.ts";
import { matchDeposit } from "../_shared/matching.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST만 받는다." }, 405);

  const expected = requireSecret("ADMIN_TOKEN");
  if (!safeEqual(req.headers.get("x-admin-token") ?? "", expected)) return json({ error: "unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON 형식이 아니다." }, 400);
  }

  const db = serviceClient();
  try {
    switch (body.action) {
      case "overview": {
        const [donations, deposits, failed, messages] = await Promise.all([
          db.from("donations").select("*").order("created_at", { ascending: false }).limit(500),
          db.from("deposits").select("*").order("received_at", { ascending: false }).limit(500),
          db.from("raw_notifications").select("*").eq("parsed", false).order("received_at", { ascending: false }).limit(100),
          db.from("messages").select("id, name, body, created_at").order("created_at", { ascending: false }).limit(300),
        ]);
        for (const r of [donations, deposits, failed, messages]) if (r.error) throw r.error;
        return json({ donations: donations.data, deposits: deposits.data, failed_notifications: failed.data, messages: messages.data });
      }
      case "match": {
        const { data, error } = await db.rpc("claim_deposit", { p_deposit: body.deposit_id, p_donation: body.donation_id });
        if (error) throw error;
        return json({ ok: data === true });
      }
      case "release": {
        const { data, error } = await db.rpc("release_deposit", { p_deposit: body.deposit_id });
        if (error) throw error;
        return json({ ok: data === true });
      }
      case "add_deposit": {
        const amount = Number(body.amount);
        const name = String(body.name ?? "").trim() || null;
        if (!Number.isInteger(amount) || amount <= 0) return json({ error: "금액이 올바르지 않다." }, 400);
        const { data, error } = await db
          .from("deposits")
          .insert({ depositor_name: name, amount, source: "manual", raw_text: "관리자 수동 입력" })
          .select("id, depositor_name, amount, received_at")
          .single();
        if (error) throw error;
        // 수동 입력은 입금 시각을 정확히 모르므로 자동 연결은 시도만 하고, 실패하면 관리자가 직접 연결한다.
        const matched = await matchDeposit(db, data);
        return json({ ok: true, deposit_id: data.id, matched_donation: matched });
      }
      case "adopt": {
        // 사이트에서 신청하지 않고 계좌로 바로 보낸 입금. 토스 앱 거래내역에서 이름을 보고 후원으로 올린다.
        const name = String(body.name ?? "").trim();
        if (!name || name.length > 20) return json({ error: "이름은 1~20자로 적는다." }, 400);
        const { data: dep, error: depErr } = await db
          .from("deposits").select("id, amount, donation_id").eq("id", body.deposit_id).maybeSingle();
        if (depErr) throw depErr;
        if (!dep || dep.donation_id) return json({ ok: false });
        const now = new Date().toISOString();
        const { data: don, error: donErr } = await db
          .from("donations")
          .insert({ donor_name: name, amount: dep.amount, anonymous: body.anonymous === true, claimed_at: now, checked_at: now })
          .select("id").single();
        if (donErr) throw donErr;
        const { data, error } = await db.rpc("claim_deposit", { p_deposit: dep.id, p_donation: don.id });
        if (error) throw error;
        if (data !== true) await db.from("donations").delete().eq("id", don.id);
        return json({ ok: data === true });
      }
      case "delete_donation": {
        const { data, error } = await db
          .from("donations").delete().eq("id", body.donation_id).eq("status", "pending").select("id");
        if (error) throw error;
        return json({ ok: data.length > 0 });
      }
      case "delete_message": {
        const { data, error } = await db.from("messages").delete().eq("id", body.message_id).select("id");
        if (error) throw error;
        return json({ ok: data.length > 0 });
      }
      case "parse":
        return json({ parsed: parseNotification(String(body.title ?? ""), String(body.text ?? "")) });
      default:
        return json({ error: "알 수 없는 action" }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "서버 오류" }, 500);
  }
});
