-- Login: when the first hub account is created it takes over the rows that were saved
-- before login existed (owner_id = the old fixed OWNER_ID). That changes vehicles.owner_id,
-- so the foreign key from fill_ups has to carry the change along instead of blocking it.
do $$
declare
  fk text;
begin
  select conname into fk
    from pg_constraint
   where conrelid = 'fill_ups'::regclass
     and contype = 'f'
     and confrelid = 'vehicles'::regclass;
  if fk is not null then
    execute format('alter table fill_ups drop constraint %I', fk);
  end if;
  alter table fill_ups
    add constraint fill_ups_vehicle_owner_fkey
    foreign key (vehicle_id, owner_id) references vehicles (id, owner_id)
    on delete cascade on update cascade;
end
$$;
