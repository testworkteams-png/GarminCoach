-- Denetim G-08 (2026-12-12, AUDIT_2026-12.md): Mücadele davet kodu `VA-` + 4 karakterdi (32⁴ ≈ 1 M); anonim
-- `challenge_invite_info` ile taranabiliyordu. Yeni ve yenilenen kodlar 6 karakter (32⁶ ≈ 1 milyar).
-- Mevcut 4 karakterli kodlar paylaşılmış bağlantılar bozulmasın diye geçerli kalır; kurucu "Yeni kod" ile 6 karaktere geçer.
-- Web (v322) ve APK (v1.0.68) iki uzunluğu da kabul eder.

alter table public.challenge_groups drop constraint if exists challenge_groups_invite_code_check;
alter table public.challenge_groups add constraint challenge_groups_invite_code_check
  check (invite_code ~ '^VA-([A-Z2-9]{4}|[A-Z2-9]{6})$');

CREATE OR REPLACE FUNCTION public.challenge_create(p_name text, p_consent boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_name text := left(btrim(coalesce(p_name, '')), 40);
  v_code text;
  v_id uuid;
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if v_uid is null then raise exception 'Oturum gerekli'; end if;
  if not coalesce(p_consent, false) then raise exception 'Adım paylaşımını onaylaman gerekiyor'; end if;
  if not challenge_has_watch_steps(v_uid) then
    raise exception 'Önce saatini bağla: son 7 günde saatten adım gelmedi';
  end if;
  if v_name = '' then raise exception 'Grup adı gerekli'; end if;
  if (select count(*) from challenge_groups where owner_id = v_uid) >= 3 then
    raise exception 'En çok 3 grup kurabilirsin';
  end if;
  loop
    v_code := 'VA-' || (
      select string_agg(substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1), '')
      from generate_series(1, 6)
    );
    exit when not exists (select 1 from challenge_groups where invite_code = v_code);
  end loop;
  insert into challenge_groups (name, invite_code, owner_id) values (v_name, v_code, v_uid) returning id into v_id;
  insert into challenge_members (group_id, user_id, share_consent_at) values (v_id, v_uid, now());
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.challenge_new_code(p_group uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_code text;
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  perform challenge_assert_owner(p_group);
  loop
    v_code := 'VA-' || (
      select string_agg(substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1), '')
      from generate_series(1, 6)
    );
    exit when not exists (select 1 from challenge_groups where invite_code = v_code);
  end loop;
  update challenge_groups set invite_code = v_code where id = p_group;
  return v_code;
end;
$function$;

CREATE OR REPLACE FUNCTION public.challenge_invite_info(p_code text)
 RETURNS TABLE(group_name text, owner_name text, member_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select g.name,
         coalesce(nullif(split_part(btrim(s.display_name), ' ', 1), ''), 'Bir arkadaşın'),
         (select count(*)::int from challenge_members m where m.group_id = g.id)
  from challenge_groups g
  left join athlete_settings s on s.user_id = g.owner_id
  where g.invite_code = upper(btrim(coalesce(p_code, '')))
    and upper(btrim(coalesce(p_code, ''))) ~ '^VA-([A-Z2-9]{4}|[A-Z2-9]{6})$';
$function$;
