-- ============================================================================
-- PKP Puskesmas Kebonagung 2026 — Skema Database & Storage Supabase
-- Jalankan script ini satu kali pada menu: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Tabel Akun Pengguna & Karyawan (kebonagung.tu@gmail.com, kluster1, dst.)
create table if not exists public.pkp_staff_accounts (
  id text primary key,
  user_id text not null unique,
  label text not null default '',
  salt text not null,
  password_hash text not null,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null default 'system'
);

alter table public.pkp_staff_accounts enable row level security;

-- 2. Tabel Kredensial Akun Admin Mandiri
create table if not exists public.pkp_admin_credentials (
  id text primary key,
  user_id text not null,
  salt text not null,
  password_hash text not null,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null default 'admin'
);

alter table public.pkp_admin_credentials enable row level security;

-- 3. Tabel Lembar Kerja PKP & Rekap Bukti Dukung
create table if not exists public.pkp_workspaces (
  id text primary key,
  facility_name text not null,
  cluster_name text not null,
  year integer not null,
  sections jsonb not null default '[]'::jsonb,
  evidences jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text not null default 'user'
);

alter table public.pkp_workspaces enable row level security;

-- 4. Bucket Private untuk Berkas Lampiran Bukti Dukung
insert into storage.buckets (id, name, public)
values ('pkp-bukti-dukung', 'pkp-bukti-dukung', false)
on conflict (id) do nothing;
