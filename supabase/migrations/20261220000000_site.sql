-- 카트만두 사이트용 추가 항목: 익명 표시, 송금 완료 시각, 응원 게시판

alter table public.donations
  add column anonymous  boolean not null default false, -- 순위표에 이름을 숨긴다
  add column claimed_at timestamptz,                    -- 후원자가 송금 완료를 처음 누른 시각
  add column checked_at timestamptz,                    -- 후원자 화면이 마지막으로 확인을 요청한 시각
  add column ip_hash    text;                           -- 도배 방지용. IP 원문은 저장하지 않는다

create index donations_confirmed_idx on public.donations (confirmed_at desc) where status = 'confirmed';
create index donations_ip_idx on public.donations (ip_hash, created_at);

-- 응원 게시판
create table public.messages (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default '' check (char_length(name) <= 12),
  body       text not null check (char_length(body) between 1 and 150),
  created_at timestamptz not null default now(),
  ip_hash    text
);
create index messages_created_idx on public.messages (created_at desc);

-- 다른 테이블과 같이 공개 API 키로는 접근할 수 없다. 읽기와 쓰기 모두 Edge Function을 거친다.
alter table public.messages enable row level security;
