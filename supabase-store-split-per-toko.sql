-- ============================================================
-- Pembagian toko per PIC (bukan per kategori lagi) — Des 2026
--   Rona : Shopee KLA (semua kategori) + Shopee Lenovo Authorized
--   Dina : TikTok Tokped KLA + Gadget Klik
-- Jalankan SEKALI di Supabase → SQL Editor → Run.
-- Toko "SHOPEE KLA (Aksesoris)" digabung ke "SHOPEE KLA" milik Rona:
-- orderan & retur-nya ikut pindah, tokonya dinonaktifkan (tidak dihapus).
-- ============================================================

begin;

-- ID toko
--   de2992b5-4fe3-4b21-9405-291744585700  SHOPEE KLA (Laptop/Tablet/AIO) — Rona  → jadi Shopee KLA (semua)
--   132a78d0-dd0a-4e28-bd27-5d8357b43a5b  SHOPEE KLA (Aksesoris)        — Dina  → digabung, dinonaktifkan
--   56df3fbe-7505-482a-9ee0-c18ff492dbb9  SHOPEE LENOVO SMG                — Rona
--   fcfad26b-4efc-484c-b65b-35689848429f  TOKPED KLA                       — Dina  → TIKTOK TOKPED KLA
--   e811358e-f60b-4909-b6e8-82544685a326  GADGETKLIK                       — Dina

-- 1. Shopee KLA jadi satu toko, semua kategori, milik Rona
update store_accounts set categories = array['All'], pic_name = 'Rona'
  where id = 'de2992b5-4fe3-4b21-9405-291744585700';

-- 2. Orderan & retur Shopee KLA Aksesoris pindah ke Shopee KLA (gabungan)
update warehouse_orders set store_account_id = 'de2992b5-4fe3-4b21-9405-291744585700'
  where store_account_id = '132a78d0-dd0a-4e28-bd27-5d8357b43a5b';
update stock_returns set store_account_id = 'de2992b5-4fe3-4b21-9405-291744585700'
  where store_account_id = '132a78d0-dd0a-4e28-bd27-5d8357b43a5b';

-- 3. Report harian & daftar pending yang dulu disimpan Dina di toko Aksesoris
--    tetap milik Dina → pindah ke toko utama Dina (GADGETKLIK).
update daily_sales_reports r set store_account_id = 'e811358e-f60b-4909-b6e8-82544685a326'
  where r.store_account_id = '132a78d0-dd0a-4e28-bd27-5d8357b43a5b'
    and not exists (
      select 1 from daily_sales_reports x
      where x.store_account_id = 'e811358e-f60b-4909-b6e8-82544685a326' and x.report_date = r.report_date);
update report_pending_items set store_account_id = 'e811358e-f60b-4909-b6e8-82544685a326'
  where store_account_id = '132a78d0-dd0a-4e28-bd27-5d8357b43a5b';

-- 4. Toko Aksesoris lama dinonaktifkan (riwayat tetap ada)
update store_accounts set is_active = false, name = 'SHOPEE KLA (AKSESORIS - DIGABUNG)'
  where id = '132a78d0-dd0a-4e28-bd27-5d8357b43a5b';

-- 5. Toko Dina
update store_accounts set name = 'TIKTOK TOKPED KLA', pic_name = 'Dina', categories = array['All']
  where id = 'fcfad26b-4efc-484c-b65b-35689848429f';
update store_accounts set name = 'GADGET KLIK', pic_name = 'Dina', categories = array['All']
  where id = 'e811358e-f60b-4909-b6e8-82544685a326';

-- 6. Toko Lenovo
update store_accounts set name = 'SHOPEE LENOVO AUTHORIZED', pic_name = 'Rona', categories = array['All']
  where id = '56df3fbe-7505-482a-9ee0-c18ff492dbb9';

-- 7. Nama indikator KPI ikut pembagian per toko
update kpi_indicators set name = 'Revenue (Shopee KLA + Lenovo Authorized)'
  where pic_name = 'Rona' and source_field = 'revenue';
update kpi_indicators set name = 'Margin (Shopee KLA + Lenovo Authorized)'
  where pic_name = 'Rona' and name like 'Margin (%';
update kpi_indicators set name = 'Revenue (TikTok Tokped KLA + Gadget Klik)'
  where pic_name = 'Dina' and source_field = 'revenue';
update kpi_indicators set name = 'Margin (TikTok Tokped KLA + Gadget Klik)'
  where pic_name = 'Dina' and name like 'Margin (%';

commit;

-- Cek hasil
select name, pic_name, categories, is_active from store_accounts order by is_active desc, pic_name, name;
