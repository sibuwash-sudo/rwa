-- RWA Sewa — dedicated Supabase schema (v0.3 scaffold data model)
-- Run this in the SQL Editor of the NEW, RWA-Sewa-only Supabase project.
-- Idempotent: safe to re-run. Demo policies are permissive — tighten with real
-- auth (Resident/RWA/Provider roles + RLS per society_id) before real blood data.
-- Phone numbers are stored/displayed masked (last 2 digits only) per founder decision.

create extension if not exists pgcrypto;

create table if not exists societies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text, city text default 'Delhi',
  towers int, flats_count int,
  created_at timestamptz default now()
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  name text not null,
  role text not null check (role in ('resident','owner','tenant','rwa_admin','guard','provider','flat_manager','dealer')),
  flat text, phone_masked text, trade text,
  created_at timestamptz default now()
);

-- Flat Registry: ownership, occupant/tenant, 3 vacant states, parking pass
create table if not exists flats (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  flat text not null, config text default '2 BHK',
  owner text, owner_phone_masked text,
  occupant_type text check (occupant_type in ('Owner','Tenant','Vacant')),
  tenant text,
  status text not null, -- Owner Occupied | Tenant Occupied | Vacant — Handovered, not occupied | Vacant — Booked, not handed over | Vacant — Not booked / returned / lapsed
  parking_pass text,
  created_at timestamptz default now(),
  unique (society_id, flat)
);

-- Dues ledger with receipts
create table if not exists dues (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  flat_id uuid references flats(id),
  resident text, amount numeric(12,2) not null, month text,
  status text default 'Pending' check (status in ('Pending','Paid','Overdue')),
  due_date date, receipt_no text unique, paid_at timestamptz,
  created_at timestamptz default now()
);

-- Complaints incl. geo-tagged photo (GPS Camera = both)
create table if not exists complaints (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  title text not null, category text, priority text default 'Medium',
  status text default 'Open', flat text, raised_by text, assigned_to text,
  notes text, photo_url text, gps jsonb, -- {lat,lng,label}
  escalations int default 0,
  created_at timestamptz default now()
);

create table if not exists notices (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  title text not null, body text, tag text default 'Notice', author text,
  created_at timestamptz default now()
);

create table if not exists services (
  id uuid primary key default gen_random_uuid(),
  name text not null, trade text not null, icon text, rating numeric default 5,
  jobs int default 0, price text, area text, available boolean default true,
  phone_masked text, -- only last 2 digits visible, always
  created_at timestamptz default now()
);

create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid references services(id),
  service_name text, booked_by text, slot text,
  status text default 'Requested',
  created_at timestamptz default now()
);

create table if not exists visitors (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  name text not null, purpose text, host_flat text,
  status text default 'Expected', in_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists suggestions (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  title text not null, by_label text, anonymous boolean default false,
  status text default 'Open',
  created_at timestamptz default now()
);

-- Duty roster + GPS/photo check-ins
create table if not exists roster (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  name text not null, role text, shift text
);

create table if not exists duty_checkins (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  staff text not null, role text, action text default 'Check-in',
  gps jsonb, photo_url text,
  created_at timestamptz default now()
);

-- Prepaid electricity meters (Delhi pilot) + wallet transactions
create table if not exists meters (
  id uuid primary key default gen_random_uuid(),
  society_id uuid references societies(id),
  flat text not null, meter_no text unique, holder text,
  type text default 'Prepaid' check (type in ('Prepaid','Postpaid')),
  balance numeric(12,2) default 0,
  created_at timestamptz default now()
);

create table if not exists meter_transactions (
  id uuid primary key default gen_random_uuid(),
  meter_id uuid references meters(id) on delete cascade,
  kind text check (kind in ('Recharge','Usage')),
  amount numeric(12,2) not null, -- negative for usage
  created_at timestamptz default now()
);

-- Demo access: enable RLS with permissive policies until real auth lands.
do $$
declare t text;
begin
  for t in select unnest(array['societies','users','flats','dues','complaints','notices','services','bookings','visitors','suggestions','roster','duty_checkins','meters','meter_transactions']) loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "demo_all_%s" on %I', t, t);
    execute format('create policy "demo_all_%s" on %I for all using (true) with check (true)', t, t);
  end loop;
end $$;
