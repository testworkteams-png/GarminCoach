alter table public.user_push_tokens add column if not exists private_preview boolean not null default false;
