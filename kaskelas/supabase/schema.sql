-- Jalankan SQL ini di Supabase SQL Editor

create table if not exists public.kas_payments (
  id uuid primary key default gen_random_uuid(),
  month_key text not null,
  npm text not null,
  week_key text not null check (week_key in ('w1', 'w2', 'w3', 'w4')),
  order_id text,
  amount integer not null default 5000,
  paid_at timestamptz not null default now(),
  unique (month_key, npm, week_key)
);

create table if not exists public.kas_transactions (
  order_id text primary key,
  month_key text not null,
  npm text not null,
  student_name text not null,
  weeks jsonb not null,
  amount integer not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired', 'failed')),
  qris_url text,
  qr_string text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists idx_kas_payments_month on public.kas_payments (month_key);
create index if not exists idx_kas_transactions_status on public.kas_transactions (status);
