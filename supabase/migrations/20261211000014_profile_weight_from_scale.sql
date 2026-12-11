-- v269 — Profil kilosu (athlete_settings.weight_kg) en son tartı ölçümüyle güncel tutulur.
-- Önceden yalnız Ayarlar › Profil'den elle yazılıyordu; YZ koç bağlamı (buildAthletePromptContext) bayat kiloyu kullanıyordu.
-- Tüm yollar (manuel giriş, Health Connect, ekran görüntüsü) body_composition'a yazdığından tetikleyici tek noktadan çözer.

create or replace function public.sync_profile_weight_from_scale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.weight_kg is null or new.weight_kg < 30 or new.weight_kg > 250 then
    return new;
  end if;
  if exists (
    select 1 from public.body_composition b
    where b.user_id = new.user_id and b.weight_kg is not null and b.measured_at > new.measured_at
  ) then
    return new;
  end if;
  update public.athlete_settings
     set weight_kg = round(new.weight_kg, 2)
   where user_id = new.user_id
     and weight_kg is distinct from round(new.weight_kg, 2);
  return new;
end;
$$;

drop trigger if exists trg_sync_profile_weight_from_scale on public.body_composition;
create trigger trg_sync_profile_weight_from_scale
  after insert or update of weight_kg, measured_at on public.body_composition
  for each row execute function public.sync_profile_weight_from_scale();

-- Mevcut kullanıcılar: profil kilosunu son tartı ölçümüne eşitle.
update public.athlete_settings s
   set weight_kg = round(b.weight_kg, 2)
  from (
    select distinct on (user_id) user_id, weight_kg
      from public.body_composition
     where weight_kg between 30 and 250
     order by user_id, measured_at desc
  ) b
 where b.user_id = s.user_id
   and s.weight_kg is distinct from round(b.weight_kg, 2);
