// DB를 읽어 pickDonation 규칙으로 연결을 시도하는 부분.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { MATCH_SLACK_MS, MATCH_WINDOW_MS, pickDonation, type DepositLike, type DonationLike } from "./match.ts";

async function pendingWithAmount(db: SupabaseClient, amount: number): Promise<DonationLike[]> {
  const since = new Date(Date.now() - MATCH_WINDOW_MS - MATCH_SLACK_MS).toISOString();
  const { data, error } = await db
    .from("donations")
    .select("id, donor_name, amount, created_at")
    .eq("status", "pending")
    .eq("amount", amount)
    .gte("created_at", since);
  if (error) throw error;
  return data ?? [];
}

async function claim(db: SupabaseClient, depositId: string, donationId: string): Promise<boolean> {
  const { data, error } = await db.rpc("claim_deposit", { p_deposit: depositId, p_donation: donationId });
  if (error) throw error;
  return data === true;
}

// 새 입금이 들어왔을 때: 맞는 신청을 찾아 연결한다. 연결된 신청 id를 돌려준다.
export async function matchDeposit(db: SupabaseClient, deposit: DepositLike): Promise<string | null> {
  const pending = await pendingWithAmount(db, deposit.amount);
  const target = pickDonation(deposit, pending);
  if (!target) return null;
  return (await claim(db, deposit.id, target.id)) ? target.id : null;
}

// 후원자가 송금 완료를 눌렀을 때: 아직 연결되지 않은 같은 금액의 입금들을 다시 훑는다.
// 다른 신청에 맞는 입금을 만나면 그것도 연결해 준다.
export async function matchDonation(db: SupabaseClient, donation: DonationLike): Promise<boolean> {
  const since = new Date(Date.parse(donation.created_at) - MATCH_SLACK_MS).toISOString();
  const { data: deposits, error } = await db
    .from("deposits")
    .select("id, depositor_name, amount, received_at")
    .is("donation_id", null)
    .eq("amount", donation.amount)
    .gte("received_at", since)
    .order("received_at", { ascending: true });
  if (error) throw error;
  if (!deposits?.length) return false;

  let pending = await pendingWithAmount(db, donation.amount);
  for (const dep of deposits) {
    const target = pickDonation(dep, pending);
    if (!target) continue;
    if (await claim(db, dep.id, target.id)) {
      if (target.id === donation.id) return true;
      pending = pending.filter((p) => p.id !== target.id);
    }
  }
  return false;
}
