-- Oturumlar yerel Auth API'sinde oluşturulmuş olmalı. Örnekler gerçek kayıtlardan türetilmez.
do $$
declare
  u uuid;
  b text;
  src text;
  n int := 0;
begin
  foreach b in array array['garmin','samsung','fitbit'] loop
    n := n + 1;
    select id into strict u from auth.users where email = b || '@vitalarc.test';
    src := case b when 'samsung' then 'com.sec.android.app.shealth'
                  when 'fitbit' then 'com.fitbit.FitbitMobile' else 'garmin' end;
    insert into public.athlete_settings(user_id,display_name,device_brand,device_model,onboarding_completed,
      plan_tier,feature_flags,device_capabilities)
    values(u,'Demo '||initcap(b),b,'Demo '||n,true,'pro','{"fresh_beta":true}','{"steps":true,"sleep":true}');
    insert into public.user_integrations(user_id,provider,allow_system_gemini)
      values(u,case when b='samsung' then 'health_connect' else b end,false);
    insert into public.activities(user_id,activity_id,activity_name,activity_type,start_time_local,duration_seconds,
      distance_meters,calories,avg_hr,max_hr,source_app)
      select u,100*n+i,'Demo yürüyüş','walking',now()-i*interval '2 days',1800+60*i,
        2200+120*i,150+5*i,102+n,125+n,src from generate_series(1,5) i;
    insert into public.body_composition(user_id,measured_at,weight_kg,body_fat_pct,source)
      values(u,now()-interval '2 hours',64+n,21+n,'manual');
    insert into public.blood_pressure_logs(user_id,measured_at,systolic,diastolic,pulse_bpm)
      values(u,now()-interval '1 hour',110+n,72+n,63+n);
    insert into public.ecg_records(user_id,recorded_at,avg_hr) values(u,now()-interval '3 hours',65+n);
  end loop;
end $$;
notify pgrst, 'reload schema';
