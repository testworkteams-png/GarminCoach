-- web v254 — Davet karşılama sayfası (davet.html, oturumsuz): kodu bilen kişi grubun adını, kurucunun adının
-- ilk kelimesini ve üye sayısını görür. Başka bilgi dönmez.
create or replace function public.challenge_invite_info(p_code text)
returns table (group_name text, owner_name text, member_count int)
language sql
stable
security definer
set search_path = public
as $$
  select g.name,
         coalesce(nullif(split_part(btrim(s.display_name), ' ', 1), ''), 'Bir arkadaşın'),
         (select count(*)::int from challenge_members m where m.group_id = g.id)
  from challenge_groups g
  left join athlete_settings s on s.user_id = g.owner_id
  where g.invite_code = upper(btrim(coalesce(p_code, '')))
    and upper(btrim(coalesce(p_code, ''))) ~ '^VA-[A-Z2-9]{4}$';
$$;

revoke all on function public.challenge_invite_info(text) from public;
grant execute on function public.challenge_invite_info(text) to anon, authenticated;
