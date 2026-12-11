-- Kutuda kalan adet takibi: kullanıcının girdiği adet ve giriş anı.
-- Kalan = stock_qty − (stock_set_at sonrası "Aldım" kayıtları × doz adedi); istemcide hesaplanır.
alter table public.medications
  add column if not exists stock_qty numeric,
  add column if not exists stock_set_at timestamptz;
