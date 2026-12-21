-- Yalnızca demo kullanıcılarının eksik günlerini ekle, mevcut ölçümleri koru.
do $$
declare
  u uuid;
  d date := (now() at time zone 'Europe/Istanbul')::date;
  n int;
  src text;
begin
  for u,n,src in
    select id, num, source from auth.users join (values
      ('garmin@vitalarc.test',1,'garmin'),('samsung@vitalarc.test',2,'com.sec.android.app.shealth'),
      ('fitbit@vitalarc.test',3,'com.fitbit.FitbitMobile')
    ) as demo(address,num,source) on email=address
  loop
    insert into public.daily_biometrics(user_id,log_date,steps,sleep_seconds,sleep_score,rhr,hrv_nightly_avg,
      stress_avg,body_battery_max,readiness_score,readiness_status,active_kilocalories)
      select u,d-i,4000+900*n+(i*719)%5200,24000+500*n+(i*851)%4900,75+(i+n)%19,53+n+i%6,
        44+n+i%11,23+i%16,84-i%7,80-i%6,'OPTIMAL',310+20*n+i from generate_series(0,13) i on conflict do nothing;
    insert into public.weekly_strategies(user_id,week_start_date,wow_deltas,zone_distribution,cardio_vs_strength,
      mvp_and_flags,weather_forecast_7d,weekly_schedule,ai_executive_summary)
      values (u,date_trunc('week',d::timestamp)::date-7,jsonb_build_object('readiness_avg',70+n),
        '[]','{}','{}','[]','[]','Örnek hafta') on conflict do nothing;
    insert into public.monthly_reports(user_id,month_key,kpis,mom_deltas,ceo_brief)
      values (u,to_char(d-interval '1 month','YYYY-MM'),'{}','{}','{"verdict_headline":"Örnek ay"}') on conflict do nothing;
    insert into public.device_daily_metrics(user_id,log_date,source,metrics)
      select u,log_date,src,jsonb_build_object('steps',steps,'sleep_seconds',sleep_seconds,'rhr',rhr)
      from public.daily_biometrics where user_id=u and log_date between d-13 and d on conflict do nothing;
  end loop;
end $$;
