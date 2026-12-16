-- Schema Supabase untuk Aplikasi Absensi Guru
-- Seluruh tabel menggunakan prefix gbg_*
-- Jalankan SQL ini sekali di Supabase SQL Editor sebelum pindah ke mode production.

create extension if not exists "pgcrypto";

create table if not exists public.gbg_teachers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  kind text not null default 'guru' check (kind in ('guru', 'kegiatan')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.gbg_classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.gbg_schedules (
  id uuid primary key default gen_random_uuid(),
  class_name text not null unique,
  teacher_name text not null,
  day text not null default 'Semua',
  created_at timestamptz not null default now()
);

create table if not exists public.gbg_attendances (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  class_name text not null,
  teacher_name text not null,
  status text not null check (status in ('Hadir', 'Sakit', 'Izin', 'Alpha')),
  substitute text not null default '',
  substitute_kind text not null default '' check (substitute_kind in ('', 'guru', 'kegiatan')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gbg_attendances_date_class_unique unique (date, class_name)
);

create index if not exists idx_gbg_attendances_date on public.gbg_attendances (date desc);
create index if not exists idx_gbg_attendances_teacher on public.gbg_attendances (teacher_name);
create index if not exists idx_gbg_attendances_substitute on public.gbg_attendances (substitute);

create table if not exists public.gbg_holidays (
  id uuid primary key default gen_random_uuid(),
  date date not null unique,
  title text not null,
  kind text not null default 'khusus',
  created_at timestamptz not null default now()
);

create table if not exists public.gbg_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Pengaturan bawaan (aman dijalankan ulang)
insert into public.gbg_settings (key, value)
values
  ('institution', '{"name":"Absensi Guru","subtitle":"PP DWK 3, Gebangan","logoDataUrl":""}'::jsonb),
  ('honor', '{"nominal":50000}'::jsonb),
  ('holidays_config', '{"weeklyOffDays":[5]}'::jsonb),
  ('waha', '{"groupId":"","groupName":""}'::jsonb),
  ('security', '{"enabled":false,"pinHash":""}'::jsonb)
on conflict (key) do nothing;

-- ============================================================================
-- Row Level Security (RLS)
-- Seluruh akses aplikasi berjalan lewat backend (SUPABASE_SERVICE_ROLE_KEY)
-- yang otomatis melewati RLS. Akses publik langsung (anon / authenticated)
-- ditutup total agar data absensi & hash PIN di gbg_settings aman.
-- ============================================================================
alter table public.gbg_teachers enable row level security;
alter table public.gbg_classes enable row level security;
alter table public.gbg_schedules enable row level security;
alter table public.gbg_attendances enable row level security;
alter table public.gbg_holidays enable row level security;
alter table public.gbg_settings enable row level security;

drop policy if exists "deny_public_gbg_teachers" on public.gbg_teachers;
create policy "deny_public_gbg_teachers"
  on public.gbg_teachers
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_public_gbg_classes" on public.gbg_classes;
create policy "deny_public_gbg_classes"
  on public.gbg_classes
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_public_gbg_schedules" on public.gbg_schedules;
create policy "deny_public_gbg_schedules"
  on public.gbg_schedules
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_public_gbg_attendances" on public.gbg_attendances;
create policy "deny_public_gbg_attendances"
  on public.gbg_attendances
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_public_gbg_holidays" on public.gbg_holidays;
create policy "deny_public_gbg_holidays"
  on public.gbg_holidays
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_public_gbg_settings" on public.gbg_settings;
create policy "deny_public_gbg_settings"
  on public.gbg_settings
  for all
  to anon, authenticated
  using (false)
  with check (false);

