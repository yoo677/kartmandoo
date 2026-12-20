-- 권한을 명시한다.
-- 새 Supabase 프로젝트는 테이블을 만들어도 API 역할에 읽기와 쓰기 권한을 자동으로 주지 않는다.
-- Edge Function이 쓰는 service_role에만 필요한 권한을 주고, 공개 키 역할(anon, authenticated)에서는 전부 회수한다.

revoke all on public.donations, public.deposits, public.raw_notifications, public.messages from anon, authenticated;

grant select, insert, update, delete
  on public.donations, public.deposits, public.raw_notifications, public.messages
  to service_role;

grant execute on function public.claim_deposit(uuid, uuid) to service_role;
grant execute on function public.release_deposit(uuid) to service_role;
