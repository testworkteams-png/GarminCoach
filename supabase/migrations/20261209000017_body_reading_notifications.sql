-- v201 / engine v87: Health Connect değişiklik izleyicisi (APK v1.0.42) — yeni tartı ölçümü bildirimi (BODY_READING).
-- Aynı tartı ölçümü eşzamanlı iki eşitlemede (15 dk izleyici + saatlik eşitleme) iki kez yazılıp iki kez bildirilmesin diye
-- (user_id, measured_at) tekil indeksi (tansiyondaki uq_bp_logs_user_measured_at ile aynı yaklaşım).
create unique index if not exists uq_body_comp_user_measured_at on public.body_composition (user_id, measured_at);

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type = any (array['MORNING_REPORT','WORKOUT_REPORT','WEEKLY_CEO','MONTHLY_CEO','HEALTH_ALERT','AI_INSIGHT','APP_UPDATE','ADMIN_ALERT','BP_READING','BODY_READING']::text[]));
