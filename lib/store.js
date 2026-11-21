// Database reads and writes. Every query is scoped to one owner.

import { withTransaction } from "./db.js";
import {
  checkAgainstHistory,
  parseExpectedCount,
  parseFillUpInput,
  parseSettingsInput,
  parseVehicleInput,
} from "./validation.js";

export class ValidationError extends Error {
  constructor(errors) {
    super(Object.values(errors).join(" "));
    this.errors = errors;
  }
}

export class NotFoundError extends Error {}

const FILL_UP_COLUMNS = `id, vehicle_id, fill_date, odometer_km, litres, amount_inr, fuel_type,
  notes, created_at, updated_at`;

// A request the current state doesn't allow, such as deleting the last vehicle.
export class ConflictError extends Error {}

const VEHICLE_COLUMNS = `id, name, make_model, registration_number, tank_capacity_litres,
  usable_litres_for_range, created_at, updated_at`;

// Serialises vehicle creates and deletes per owner, so "is this the last one?" and
// "does this name exist?" can't race.
const lockVehicles = (client, ownerId) =>
  client.query("select pg_advisory_xact_lock(hashtext($1))", [`vehicle:${ownerId}`]);

// The owner's oldest vehicle, created on first use from the config defaults
// ({ name, tankCapacity, usableLitres }). Used when a request names no vehicle.
export async function ensureVehicle(pool, ownerId, defaults) {
  return withTransaction(pool, async (client) => {
    await lockVehicles(client, ownerId);
    const existing = await client.query(
      `select ${VEHICLE_COLUMNS} from vehicles where owner_id = $1 order by created_at, id limit 1`,
      [ownerId],
    );
    if (existing.rows[0]) return existing.rows[0];
    const created = await client.query(
      `insert into vehicles (owner_id, name, tank_capacity_litres, usable_litres_for_range)
       values ($1, $2, $3, $4) returning ${VEHICLE_COLUMNS}`,
      [ownerId, defaults.name, defaults.tankCapacity, Math.min(defaults.usableLitres, defaults.tankCapacity)],
    );
    return created.rows[0];
  });
}

export async function getVehicle(db, ownerId, id) {
  const { rows } = await db.query(
    `select ${VEHICLE_COLUMNS} from vehicles where id = $1 and owner_id = $2`,
    [id, ownerId],
  );
  if (!rows[0]) throw new NotFoundError("Vehicle not found");
  return rows[0];
}

// Oldest first, each with how many fill-ups it has.
export async function listVehicles(db, ownerId) {
  const { rows } = await db.query(
    `select ${VEHICLE_COLUMNS.replace(/(\w+)/g, "v.$1")},
       (select count(*)::int from fill_ups f where f.vehicle_id = v.id and f.owner_id = v.owner_id)
         as fill_up_count
     from vehicles v where v.owner_id = $1 order by v.created_at, v.id`,
    [ownerId],
  );
  return rows;
}

const nameTaken = (name) => ({ name: `A vehicle named ${name} already exists.` });

export async function createVehicle(pool, ownerId, body, defaults) {
  const { value, errors } = parseVehicleInput(body, defaults);
  if (errors) throw new ValidationError(errors);
  return withTransaction(pool, async (client) => {
    await lockVehicles(client, ownerId);
    const clash = await client.query(
      "select name from vehicles where owner_id = $1 and lower(name) = lower($2)",
      [ownerId, value.name],
    );
    if (clash.rows[0]) throw new ValidationError(nameTaken(clash.rows[0].name));
    const { rows } = await client.query(
      `insert into vehicles
         (owner_id, name, make_model, registration_number, tank_capacity_litres, usable_litres_for_range)
       values ($1, $2, $3, $4, $5, $6)
       returning ${VEHICLE_COLUMNS}`,
      [ownerId, value.name, value.make_model, value.registration_number,
        value.tank_capacity_litres, value.usable_litres_for_range],
    );
    return { ...rows[0], fill_up_count: 0 };
  });
}

// Deletes a vehicle and, through the cascading foreign key, its fill-ups.
// `expectedRaw` is the fill-up count the user confirmed; if fill-ups were added or
// removed since, nothing is deleted, so the number they saw is the number removed.
export async function deleteVehicle(pool, ownerId, id, expectedRaw) {
  const expected = parseExpectedCount(expectedRaw);
  if (expected.errors) throw new ValidationError(expected.errors);
  return withTransaction(pool, async (client) => {
    await lockVehicles(client, ownerId);
    const vehicles = await client.query(
      "select id, name from vehicles where owner_id = $1 for update",
      [ownerId],
    );
    const vehicle = vehicles.rows.find((v) => v.id === id);
    if (!vehicle) throw new NotFoundError("Vehicle not found");
    if (vehicles.rowCount === 1) {
      throw new ConflictError(`${vehicle.name} is your only vehicle. Add another before deleting it.`);
    }
    const { rows } = await client.query(
      "select count(*)::int as n from fill_ups where vehicle_id = $1 and owner_id = $2",
      [id, ownerId],
    );
    const count = rows[0].n;
    if (count !== expected.value) {
      throw new ConflictError(
        `${vehicle.name} now has ${count} fill-up${count === 1 ? "" : "s"}, not ${expected.value}. ` +
          "Nothing was deleted; check again and confirm.",
      );
    }
    await client.query("delete from vehicles where id = $1 and owner_id = $2", [id, ownerId]);
    return { deleted: id, name: vehicle.name, fill_ups_removed: count };
  });
}

// Tank figures for the range estimate, one set per vehicle.
export const vehicleSettings = (vehicle) => ({
  tank_capacity_litres: vehicle.tank_capacity_litres,
  usable_litres_for_range: vehicle.usable_litres_for_range,
  updated_at: vehicle.updated_at,
});

export async function updateVehicleSettings(pool, { ownerId, vehicleId }, body) {
  const { value, errors } = parseSettingsInput(body);
  if (errors) throw new ValidationError(errors);
  const { rows } = await pool.query(
    `update vehicles set tank_capacity_litres = $3, usable_litres_for_range = $4
     where id = $1 and owner_id = $2
     returning ${VEHICLE_COLUMNS}`,
    [vehicleId, ownerId, value.tank_capacity_litres, value.usable_litres_for_range],
  );
  if (!rows[0]) throw new NotFoundError("Vehicle not found");
  return vehicleSettings(rows[0]);
}

export async function listFillUps(db, ownerId, vehicleId) {
  const { rows } = await db.query(
    `select ${FILL_UP_COLUMNS} from fill_ups
     where owner_id = $1 and vehicle_id = $2 order by fill_date`,
    [ownerId, vehicleId],
  );
  return rows;
}

// Locks the vehicle so concurrent writes see each other's fill-ups when
// checking dates and odometer order, then validates against the rest.
async function validateInTransaction(client, ownerId, vehicleId, body, today, excludeId) {
  const { value, errors } = parseFillUpInput(body, { today });
  if (errors) throw new ValidationError(errors);
  const locked = await client.query(
    "select 1 from vehicles where id = $1 and owner_id = $2 for update",
    [vehicleId, ownerId],
  );
  // Deleted in another tab since the page loaded.
  if (!locked.rowCount) throw new NotFoundError("Vehicle not found");
  const others = (await listFillUps(client, ownerId, vehicleId)).filter((r) => r.id !== excludeId);
  const check = checkAgainstHistory(value, others);
  if (check.errors) throw new ValidationError(check.errors);
  return value;
}

function rethrowDuplicate(err, value) {
  if (err.code === "23505" && err.constraint === "fill_ups_one_per_day") {
    throw new ValidationError({ fill_date: `There is already a fill-up on ${value?.fill_date}.` });
  }
  throw err;
}

export async function createFillUp(pool, { ownerId, vehicleId, today }, body) {
  return withTransaction(pool, async (client) => {
    const value = await validateInTransaction(client, ownerId, vehicleId, body, today, null);
    const { rows } = await client
      .query(
        `insert into fill_ups
           (owner_id, vehicle_id, fill_date, odometer_km, litres, amount_inr, fuel_type, notes)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning ${FILL_UP_COLUMNS}`,
        [ownerId, vehicleId, value.fill_date, value.odometer_km, value.litres,
          value.amount_inr, value.fuel_type, value.notes],
      )
      .catch((err) => rethrowDuplicate(err, value));
    return rows[0];
  });
}

export async function updateFillUp(pool, { ownerId, vehicleId, today }, id, body) {
  return withTransaction(pool, async (client) => {
    const value = await validateInTransaction(client, ownerId, vehicleId, body, today, id);
    const { rows } = await client
      .query(
        `update fill_ups set fill_date = $4, odometer_km = $5, litres = $6, amount_inr = $7,
           fuel_type = $8, notes = $9
         where id = $1 and owner_id = $2 and vehicle_id = $3
         returning ${FILL_UP_COLUMNS}`,
        [id, ownerId, vehicleId, value.fill_date, value.odometer_km, value.litres,
          value.amount_inr, value.fuel_type, value.notes],
      )
      .catch((err) => rethrowDuplicate(err, value));
    if (!rows[0]) throw new NotFoundError("Fill-up not found");
    return rows[0];
  });
}

export async function deleteFillUp(pool, { ownerId, vehicleId }, id) {
  const { rowCount } = await pool.query(
    "delete from fill_ups where id = $1 and owner_id = $2 and vehicle_id = $3",
    [id, ownerId, vehicleId],
  );
  if (!rowCount) throw new NotFoundError("Fill-up not found");
}
