-- Aynı seansı eşzamanlı iki istekle kaydetmeyi engelle. Önceki kayıtlar kapsam dışı.
create unique index if not exists activities_fresh_manual_unique
  on public.activities (user_id, start_time_local, activity_type, duration_seconds)
  where source_app = 'manual' and session_comparison->>'manual_entry' = 'true';
