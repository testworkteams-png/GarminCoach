-- HQ panelinde geri bildirim takibi. Mevcut "status" yapay zekânın sınıflama sonucudur, takip için kullanılmaz.
alter table public.app_feedback add column if not exists hq_status text not null default 'new'
  check (hq_status in ('new', 'in_progress', 'resolved'));
