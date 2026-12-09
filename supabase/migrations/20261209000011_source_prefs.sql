-- v193 — Veri türü → kaynak tercihleri (ana saat + ölçüm cihazları; v194 çoklu saat de aynı yapıyı kullanacak).
-- Biçim: { "v": 1, "types": { "blood_pressure": { "source": "health_connect", "since": "<iso>" }, "body": { ... } } }
-- Tür yoksa "auto" sayılır. Ana bağlantısı Health Connect olmayan (ör. Garmin) kullanıcıda Health Connect eşitlemesi
-- yalnızca burada "health_connect" seçilmiş ölçüm türlerini yazar (sunucu tarafı koruma, garmin-coach-engine v83).
alter table public.athlete_settings add column if not exists source_prefs jsonb not null default '{}'::jsonb;
