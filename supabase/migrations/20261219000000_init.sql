-- 모금 신청(후원자가 사이트에서 이름과 금액을 입력한 기록)
create table public.donations (
  id           uuid primary key default gen_random_uuid(),
  donor_name   text not null check (char_length(donor_name) between 1 and 20),
  amount       integer not null check (amount > 0 and amount <= 10000000),
  status       text not null default 'pending' check (status in ('pending', 'confirmed')),
  created_at   timestamptz not null default now(),
  confirmed_at timestamptz
);
create index donations_pending_amount_idx on public.donations (amount, created_at) where status = 'pending';

-- 실제 입금 기록(태블릿 알림 전달 또는 관리자 수동 입력)
create table public.deposits (
  id             uuid primary key default gen_random_uuid(),
  depositor_name text,
  amount         integer not null check (amount > 0),
  received_at    timestamptz not null default now(),
  raw_text       text,
  source         text not null default 'notification' check (source in ('notification', 'manual')),
  donation_id    uuid unique references public.donations (id) on delete set null,
  matched_at     timestamptz
);
create index deposits_unmatched_amount_idx on public.deposits (amount, received_at) where donation_id is null;

-- 파싱에 실패한 알림도 버리지 않고 남겨 둔다(관리자가 보고 수동 처리)
create table public.raw_notifications (
  id          uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  title       text,
  body        text,
  parsed      boolean not null,
  deposit_id  uuid references public.deposits (id) on delete set null
);

-- 공개 API 키로는 아무것도 읽거나 쓸 수 없게 한다. 모든 접근은 Edge Function(service role)을 거친다.
alter table public.donations enable row level security;
alter table public.deposits enable row level security;
alter table public.raw_notifications enable row level security;

-- 입금 한 건을 후원 신청 한 건에 원자적으로 연결한다.
-- 동시에 두 요청이 같은 입금을 가져가려 해도 하나만 성공한다.
create or replace function public.claim_deposit(p_deposit uuid, p_donation uuid)
returns boolean
language plpgsql
as $$
begin
  perform 1 from public.donations where id = p_donation and status = 'pending' for update;
  if not found then
    return false;
  end if;

  update public.deposits
     set donation_id = p_donation, matched_at = now()
   where id = p_deposit and donation_id is null;
  if not found then
    return false;
  end if;

  update public.donations
     set status = 'confirmed', confirmed_at = now()
   where id = p_donation;
  return true;
end;
$$;

-- 관리자가 잘못 연결한 것을 되돌릴 때 쓴다.
create or replace function public.release_deposit(p_deposit uuid)
returns boolean
language plpgsql
as $$
declare
  v_donation uuid;
begin
  select donation_id into v_donation from public.deposits where id = p_deposit for update;
  if v_donation is null then
    return false;
  end if;
  update public.deposits set donation_id = null, matched_at = null where id = p_deposit;
  update public.donations set status = 'pending', confirmed_at = null where id = v_donation;
  return true;
end;
$$;

revoke all on function public.claim_deposit(uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_deposit(uuid) from public, anon, authenticated;
