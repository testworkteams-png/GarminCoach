-- v179 — EKG kaynak dosyası (PDF/görsel) kullanıcıya özel, kilitli depoda saklanır; sonuç ekranında EKG izi gösterilir.
alter table public.ecg_records
  add column if not exists source_path text,
  add column if not exists source_mime text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ecg-files', 'ecg-files', false, 9437184, array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- Kullanıcı yalnız kendi klasörünü (<user_id>/...) okuyup silebilir; yükleme yalnız Edge Function (service role) ile.
drop policy if exists "ecg_files_select_own" on storage.objects;
create policy "ecg_files_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'ecg-files' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "ecg_files_delete_own" on storage.objects;
create policy "ecg_files_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'ecg-files' and (storage.foldername(name))[1] = auth.uid()::text);
