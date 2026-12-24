-- RWA Connect — Phase 1 core schema (free-tier friendly, multi-society ready)
-- Run in Supabase Dashboard → SQL Editor → New query → Run.
-- Every table carries society_id so one database can serve many RWAs later.

create extension if not exists pgcrypto;

create table if not exists societies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text default '',
  created_at timestamptz default now()
);

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  society_id uuid references societies(id),
  role text not null check (role in ('admin','owner','tenant','worker','dealer','manager')),
  name text not null,
  phone text default '',
  flat_id uuid,
  created_at timestamptz default now()
);

create table if not exists flats (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  block text not null,
  flat_no text not null,
  owner_name text not null,
  owner_phone text not null,
  tenant_name text default '',
  tenant_phone text default '',
  status text not null default 'occupied'
    check (status in ('occupied','vacant_handed','vacant_booked','vacant_open')),
  listing text not null default 'none' check (listing in ('none','rent','sale')),
  rent int default 0,
  sale_price int default 0,
  created_at timestamptz default now()
);

create table if not exists dues (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  flat_id uuid references flats(id) on delete cascade,
  amount int not null,
  due_date date not null,
  paid_date date,
  status text not null default 'pending' check (status in ('pending','paid')),
  mode text default '',
  receipt_no text default '',
  created_at timestamptz default now()
);

create table if not exists complaints (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  flat_id uuid references flats(id) on delete cascade,
  category text not null,
  title text not null,
  description text default '',
  status text not null default 'open' check (status in ('open','assigned','in-progress','resolved')),
  assigned_to text default '',
  rating int default 0 check (rating between 0 and 5),
  created_at timestamptz default now()
);

create table if not exists notices (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  title text not null,
  body text not null,
  type text not null default 'notice' check (type in ('notice','goodwork')),
  created_at timestamptz default now()
);

create table if not exists parking_passes (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  flat_id uuid references flats(id) on delete cascade,
  vehicle_no text not null,
  vehicle_type text default 'Car',
  valid_to date not null,
  pass_no text not null,
  created_at timestamptz default now()
);

create table if not exists workers (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  name text not null,
  phone text not null,
  skill text not null,
  rating numeric default 0,
  jobs int default 0,
  created_at timestamptz default now()
);

create table if not exists roster (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  worker_id uuid references workers(id) on delete cascade,
  duty_date date not null,
  shift text not null,
  duty text default '',
  created_at timestamptz default now()
);

-- MVP RLS: open for anon/authenticated (demo). Tighten per-role before launch.
alter table societies enable row level security;
alter table profiles enable row level security;
alter table flats enable row level security;
alter table dues enable row level security;
alter table complaints enable row level security;
alter table notices enable row level security;
alter table parking_passes enable row level security;
alter table workers enable row level security;
alter table roster enable row level security;

do $$
declare t text;
begin
  foreach t in array array['societies','profiles','flats','dues','complaints','notices','parking_passes','workers','roster']
  loop
    execute format('drop policy if exists "mvp_open" on %I', t);
    execute format('create policy "mvp_open" on %I for all using (true) with check (true)', t);
  end loop;
end $$;
