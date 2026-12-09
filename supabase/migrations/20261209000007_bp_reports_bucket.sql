-- v188 — Doktor için ev tansiyon raporu (PDF). Telefonda üretilir; APK'da WebView dosya indiremediği için kullanıcının kendi
-- klasörüne (<user_id>/...) yüklenir ve kısa ömürlü imzalı bağlantıyla tarayıcıda açılır. Klasör yalnız sahibine açıktır.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bp-reports', 'bp-reports', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

drop policy if exists "bp_reports_insert_own" on storage.objects;
create policy "bp_reports_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'bp-reports' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "bp_reports_update_own" on storage.objects;
create policy "bp_reports_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'bp-reports' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'bp-reports' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "bp_reports_select_own" on storage.objects;
create policy "bp_reports_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'bp-reports' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "bp_reports_delete_own" on storage.objects;
create policy "bp_reports_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'bp-reports' and (storage.foldername(name))[1] = auth.uid()::text);
