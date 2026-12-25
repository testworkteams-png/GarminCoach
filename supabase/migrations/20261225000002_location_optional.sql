-- Konumu bilinmeyen hesaba sabit şehir yazılmaz: alanlar boş kalabilir, uygulama "Konum seç" der.
-- Yalnız varsayılan ve zorunluluk kalkar; var olan satırlara dokunulmaz (motor ilk çalışmada düzeltir).
alter table public.athlete_settings
  alter column default_city drop default, alter column default_city drop not null,
  alter column default_lat drop default, alter column default_lat drop not null,
  alter column default_lon drop default, alter column default_lon drop not null,
  alter column active_city drop default, alter column active_city drop not null,
  alter column active_lat drop default, alter column active_lat drop not null,
  alter column active_lon drop default, alter column active_lon drop not null;
