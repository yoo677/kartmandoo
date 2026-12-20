// DB를 읽어 match.ts 규칙으로 연결을 시도하는 부분.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { MATCH_SLACK_MS, MATCH_WINDOW_MS, pairDeposits, type Pair } from "./match.ts";

async function claim(db: SupabaseClient, depositId: string, donationId: string): Promise<boolean> {
  const { data, error } = await db.rpc("claim_deposit", { p_deposit: depositId, p_donation: donationId });
  if (error) throw error;
  return data === true;
}

// 한 금액에 대해 연결 안 된 입금과 대기 중인 신청을 모두 읽어 맞출 수 있는 것을 전부 연결한다.
// 실제로 연결에 성공한 짝만 돌려준다.
async function resolveAmount(db: SupabaseClient, amount: number): Promise<Pair[]> {
  const since = new Date(Date.now() - MATCH_WINDOW_MS - MATCH_SLACK_MS).toISOString();
  const [pending, deposits] = await Promise.all([
    db.from("donations")
      .select("id, donor_name, amount, created_at, claimed_at, checked_at")
      .eq("status", "pending").eq("amount", amount).gte("created_at", since),
    db.from("deposits")
      .select("id, depositor_name, amount, received_at")
      .is("donation_id", null).eq("amount", amount).gte("received_at", since),
  ]);
  if (pending.error) throw pending.error;
  if (deposits.error) throw deposits.error;

  const done: Pair[] = [];
  for (const pair of pairDeposits(deposits.data ?? [], pending.data ?? [])) {
    if (await claim(db, pair.deposit, pair.donation)) done.push(pair);
  }
  return done;
}

// 새 입금이 들어왔을 때. 이 입금이 연결된 신청 id를 돌려준다(없으면 null).
export async function matchDeposit(db: SupabaseClient, deposit: { id: string; amount: number }): Promise<string | null> {
  const pairs = await resolveAmount(db, deposit.amount);
  return pairs.find((p) => p.deposit === deposit.id)?.donation ?? null;
}

// 후원자 화면이 확인을 요청했을 때. 이 신청이 연결됐는지 돌려준다.
export async function matchDonation(db: SupabaseClient, donation: { id: string; amount: number }): Promise<boolean> {
  const pairs = await resolveAmount(db, donation.amount);
  return pairs.some((p) => p.donation === donation.id);
}
