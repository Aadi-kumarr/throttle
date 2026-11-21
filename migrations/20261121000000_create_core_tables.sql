-- Throttle: vehicles, fill-ups and per-owner settings.
-- Plain PostgreSQL that also runs unchanged on Supabase.
--
-- owner_id is the user who owns a row. Locally it's the fixed OWNER_ID from .env.
-- On Supabase it will hold auth.users.id, and row level security policies will
-- compare it with auth.uid() (added in a later migration).

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table vehicles (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null,
  name        text not null check (length(trim(name)) > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Lets fill_ups reference (id, owner_id), so a fill-up can never point at
  -- another owner's vehicle.
  unique (id, owner_id)
);
create index vehicles_owner_id_idx on vehicles (owner_id);

create table fill_ups (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null,
  vehicle_id   uuid not null,
  fill_date    date not null,
  odometer_km  numeric(10, 2) not null check (odometer_km >= 0),
  litres       numeric(8, 3) not null check (litres > 0),
  amount_inr   numeric(12, 2) not null check (amount_inr > 0),
  -- Null until the user sets it (imported rows start that way).
  fuel_type    text check (fuel_type in ('Normal', 'XP95', 'XP100')),
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (vehicle_id, owner_id) references vehicles (id, owner_id) on delete cascade,
  -- One fill-up per day per vehicle. Rising odometer readings and "not in the
  -- future" depend on other rows and on today's date, so the app checks those.
  constraint fill_ups_one_per_day unique (vehicle_id, fill_date)
);
create index fill_ups_owner_id_idx on fill_ups (owner_id);

create table settings (
  owner_id                 uuid primary key,
  tank_capacity_litres     numeric(6, 2) not null default 13 check (tank_capacity_litres > 0),
  usable_litres_for_range  numeric(6, 2) not null default 13 check (usable_litres_for_range > 0),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  check (usable_litres_for_range <= tank_capacity_litres)
);

create trigger vehicles_set_updated_at before update on vehicles
  for each row execute function set_updated_at();
create trigger fill_ups_set_updated_at before update on fill_ups
  for each row execute function set_updated_at();
create trigger settings_set_updated_at before update on settings
  for each row execute function set_updated_at();

-- On Supabase this keeps the tables closed to the public API until policies are
-- added. The app connects as the table owner, which RLS doesn't restrict.
alter table vehicles enable row level security;
alter table fill_ups enable row level security;
alter table settings enable row level security;
