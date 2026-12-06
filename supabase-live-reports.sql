-- ============================================================
-- Report Live (host live harian)
-- Jalankan SEKALI di Supabase → SQL Editor → Run.
-- Satu baris per host per tanggal; tiap sesi live (per toko) disimpan
-- di kolom sessions (jsonb): toko, durasi, GMV, order, deal, barang dicari.
-- ============================================================

create table if not exists public.live_reports (
  id           uuid primary key default gen_random_uuid(),
  report_date  date not null,
  host_name    text not null,
  sessions     jsonb not null default '[]'::jsonb,
  created_by   uuid references auth.users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (report_date, host_name)
);

alter table public.live_reports enable row level security;

-- Host (akses 'live') dan tim yang punya akses Dashboard boleh lihat & isi.
drop policy if exists lr_select on public.live_reports;
create policy lr_select on public.live_reports for select
  using ( public.has_section('live') or public.has_section('dashboard') );

drop policy if exists lr_insert on public.live_reports;
create policy lr_insert on public.live_reports for insert
  with check ( public.has_section('live') or public.has_section('dashboard') );

drop policy if exists lr_update on public.live_reports;
create policy lr_update on public.live_reports for update
  using ( public.has_section('live') or public.has_section('dashboard') )
  with check ( public.has_section('live') or public.has_section('dashboard') );

drop policy if exists lr_delete on public.live_reports;
create policy lr_delete on public.live_reports for delete
  using ( public.has_section('live') or public.has_section('dashboard') );

-- Host perlu bisa baca daftar toko buat pilihan "Live di toko".
drop policy if exists sa_select_live on public.store_accounts;
create policy sa_select_live on public.store_accounts for select
  using ( public.has_section('live') );

notify pgrst, 'reload schema';
