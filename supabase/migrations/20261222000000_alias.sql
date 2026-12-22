-- 익명 후원자마다 'OO하는 OO' 꼴의 랜덤 별명을 붙인다(예: 질주하는 수달).
-- 실제 이름이 같으면 같은 별명을 다시 쓰고, 이름이 다르면 별명도 반드시 다르다.
-- 입금이 확인될 때 붙인다. 신청만 하고 떠난 사람이 별명을 소모하지 않게 하기 위해서다.

alter table public.donations add column alias text; -- 익명 후원의 공개용 별명. 익명이 아니거나 아직 확인 전이면 null

create or replace function public.set_donation_alias()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- match.ts의 normalizeName과 같은 규칙: 괄호 꼬리표, 띄어쓰기, 기호를 무시한다.
  v_key  text;
  v_base text;
  v_n    integer := 1;
begin
  -- 두 후원이 동시에 확인돼도 같은 별명을 가져가지 않게 한 줄로 세운다.
  perform pg_advisory_xact_lock(hashtext('kartmandoo.donation_alias'));

  v_key := lower(regexp_replace(regexp_replace(normalize(new.donor_name, NFC), '\(.*?\)', '', 'g'), '[^0-9A-Za-z가-힣*]', '', 'g'));
  if v_key = '' then v_key := new.donor_name; end if;

  select d.alias into new.alias
    from public.donations d
   where d.alias is not null
     and coalesce(nullif(lower(regexp_replace(regexp_replace(normalize(d.donor_name, NFC), '\(.*?\)', '', 'g'), '[^0-9A-Za-z가-힣*]', '', 'g')), ''), d.donor_name) = v_key
   limit 1;
  if new.alias is not null then return new; end if;

  -- 32 × 40 = 1280가지 가운데 아직 안 쓴 것을 무작위로 고른다.
  select c.name into new.alias
    from (
      select a.w || ' ' || b.w as name
        from unnest(array[
          '질주하는', '응원하는', '산책하는', '노래하는', '점프하는', '여행하는', '공부하는', '요리하는',
          '청소하는', '수영하는', '운동하는', '낚시하는', '캠핑하는', '등산하는', '명상하는', '발명하는',
          '연구하는', '조립하는', '운전하는', '비행하는', '탐험하는', '연주하는', '상상하는', '생각하는',
          '독서하는', '코딩하는', '실험하는', '계산하는', '축하하는', '인사하는', '도전하는', '출발하는'
        ]) as a(w)
        cross join unnest(array[
          '수달', '펭귄', '고래', '돌고래', '고양이', '강아지', '토끼', '다람쥐', '햄스터', '고슴도치',
          '너구리', '여우', '늑대', '호랑이', '사자', '치타', '판다', '코알라', '캥거루', '기린',
          '코끼리', '하마', '얼룩말', '알파카', '낙타', '사슴', '거북이', '개구리', '도마뱀', '오리',
          '부엉이', '참새', '독수리', '앵무새', '문어', '해파리', '물개', '두더지', '카피바라', '만두'
        ]) as b(w)
    ) c
   where not exists (select 1 from public.donations d where d.alias = c.name)
   order by random()
   limit 1;

  -- 조합을 다 쓴 뒤에는 뒤에 번호를 붙인다.
  if new.alias is null then
    v_base := '응원하는 만두';
    loop
      v_n := v_n + 1;
      new.alias := v_base || ' ' || v_n;
      exit when not exists (select 1 from public.donations d where d.alias = new.alias);
    end loop;
  end if;
  return new;
end;
$$;

revoke all on function public.set_donation_alias() from public, anon, authenticated;

create trigger donations_set_alias
  before insert or update on public.donations
  for each row
  when (new.anonymous and new.status = 'confirmed' and new.alias is null)
  execute function public.set_donation_alias();

-- 이미 확인된 익명 후원에도 별명을 붙인다.
update public.donations set status = status where anonymous and status = 'confirmed';
