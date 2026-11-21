-- Multiple vehicles per owner.
--
-- fill_ups.vehicle_id already exists (not null, cascading foreign key), so every existing
-- fill-up already belongs to the vehicle created on first run. This migration:
--   1. adds make/model, registration number and the tank figures to vehicles,
--   2. moves each owner's tank figures from settings onto their existing vehicles, so the
--      range estimate doesn't change, then drops settings (it held nothing else),
--   3. makes vehicle names unique per owner, ignoring case.

alter table vehicles
  add column make_model text
    check (make_model is null or length(make_model) between 1 and 80),
  add column registration_number text
    check (registration_number is null or registration_number ~ '^[A-Z0-9][A-Z0-9 -]{0,19}$'),
  add column tank_capacity_litres numeric(6, 2) not null default 13
    check (tank_capacity_litres > 0),
  add column usable_litres_for_range numeric(6, 2) not null default 13
    check (usable_litres_for_range > 0),
  add constraint vehicles_usable_within_tank
    check (usable_litres_for_range <= tank_capacity_litres),
  add constraint vehicles_name_length check (length(name) <= 60);

update vehicles v
   set tank_capacity_litres = s.tank_capacity_litres,
       usable_litres_for_range = s.usable_litres_for_range
  from settings s
 where s.owner_id = v.owner_id;

drop table settings;

-- The app trims and collapses spaces before saving, so lower(name) is enough here.
create unique index vehicles_owner_name_key on vehicles (owner_id, lower(name));
