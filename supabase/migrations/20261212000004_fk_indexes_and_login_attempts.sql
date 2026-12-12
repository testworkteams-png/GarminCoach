-- Denetim (2026-12-12, AUDIT_2026-12.md P-02, G-03).
--
-- P-02: indekssiz 6 yabancı anahtar (danışman unindexed_foreign_keys). "Kullanılmayan" görünen 6 indeks
-- bilerek kalır: az trafikte kullanılmamış görünürler (ör. tartı eşitlemesi, davet kodu araması).
create index if not exists challenge_cheers_group_id_idx on public.challenge_cheers (group_id);
create index if not exists challenge_cheers_to_user_idx on public.challenge_cheers (to_user);
create index if not exists challenge_groups_owner_id_idx on public.challenge_groups (owner_id);
create index if not exists challenge_week_results_user_id_idx on public.challenge_week_results (user_id);
create index if not exists invite_codes_created_by_idx on public.invite_codes (created_by);
create index if not exists trial_claims_user_id_idx on public.trial_claims (user_id);

-- G-03: giriş Edge Function içinden yapıldığı için Supabase Auth'un IP sınırı gerçek istemciyi görmez.
-- Hesap kimliği (e-posta) özeti başına başarısız deneme sayacı: 15 dakikada 10 hata → 15 dakika kilit.
-- Kilit, hesap var mı yok mu ayırt etmeden her tanımlayıcıya uygulanır (hesap varlığı sızmaz).
create table if not exists public.login_attempts (
  key_hash text primary key,
  fail_count integer not null default 0,
  window_start timestamptz not null default now(),
  locked_until timestamptz
);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;
grant select, insert, update, delete on public.login_attempts to service_role;

-- Başarısız denemeyi atomik sayar; kilit başladıysa bitiş zamanını döndürür. Bir günden eski kayıtları temizler.
create or replace function public.login_attempt_fail(p_key text)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_locked timestamptz;
begin
  insert into public.login_attempts as la (key_hash, fail_count, window_start)
  values (p_key, 1, now())
  on conflict (key_hash) do update set
    fail_count = case when la.window_start < now() - interval '15 minutes' then 1 else la.fail_count + 1 end,
    window_start = case when la.window_start < now() - interval '15 minutes' then now() else la.window_start end,
    locked_until = case
      when la.window_start >= now() - interval '15 minutes' and la.fail_count + 1 >= 10 then now() + interval '15 minutes'
      else la.locked_until
    end
  returning la.locked_until into v_locked;

  delete from public.login_attempts
  where window_start < now() - interval '1 day' and (locked_until is null or locked_until < now());

  return case when v_locked > now() then v_locked else null end;
end;
$$;
revoke all on function public.login_attempt_fail(text) from public, anon, authenticated;
grant execute on function public.login_attempt_fail(text) to service_role;
