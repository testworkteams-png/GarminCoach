-- v199 / engine v85: Health Connect'ten yeni tansiyon ölçümü gelince yorumlu bildirim (BP_READING).
-- APK v1.0.41 tansiyon izleyicisi 15 dakikada bir yeni ölçümü arar; motor yeni ölçüm için bildirim merkezi kaydı + push üretir.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type = any (array['MORNING_REPORT','WORKOUT_REPORT','WEEKLY_CEO','MONTHLY_CEO','HEALTH_ALERT','AI_INSIGHT','APP_UPDATE','ADMIN_ALERT','BP_READING']::text[]));
