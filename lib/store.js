// Database reads and writes. Every query is scoped to one owner.

import { withTransaction } from "./db.js";
import { checkAgainstHistory, parseFillUpInput, parseSettingsInput } from "./validation.js";

export class ValidationError extends Error {
  constructor(errors) {
    super(Object.values(errors).join(" "));
    this.errors = errors;
  }
}

export class NotFoundError extends Error {}

const FILL_UP_COLUMNS = `id, vehicle_id, fill_date, odometer_km, litres, amount_inr, fuel_type,
  notes, created_at, updated_at`;

// The owner's vehicle, created on first use. With one vehicle per owner for now,
// that's their oldest one.
export async function ensureVehicle(pool, ownerId, name) {
  return withTransaction(pool, async (client) => {
    // Serialises first-use per owner so two requests can't both create a vehicle.
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [`vehicle:${ownerId}`]);
    const existing = await client.query(
      "select id, name from vehicles where owner_id = $1 order by created_at, id limit 1",
      [ownerId],
    );
    if (existing.rows[0]) return existing.rows[0];
    const created = await client.query(
      "insert into vehicles (owner_id, name) values ($1, $2) returning id, name",
      [ownerId, name],
    );
    return created.rows[0];
  });
}

export async function getSettings(pool, ownerId, defaults) {
  await pool.query(
    `insert into settings (owner_id, tank_capacity_litres, usable_litres_for_range)
     values ($1, $2, $3) on conflict (owner_id) do nothing`,
    [ownerId, defaults.tankCapacity, Math.min(defaults.usableLitres, defaults.tankCapacity)],
  );
  const { rows } = await pool.query(
    "select tank_capacity_litres, usable_litres_for_range, updated_at from settings where owner_id = $1",
    [ownerId],
  );
  return rows[0];
}

export async function updateSettings(pool, ownerId, body, defaults) {
  const { value, errors } = parseSettingsInput(body);
  if (errors) throw new ValidationError(errors);
  await getSettings(pool, ownerId, defaults);
  const { rows } = await pool.query(
    `update settings set tank_capacity_litres = $2, usable_litres_for_range = $3
     where owner_id = $1
     returning tank_capacity_litres, usable_litres_for_range, updated_at`,
    [ownerId, value.tank_capacity_litres, value.usable_litres_for_range],
  );
  return rows[0];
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
  await client.query("select 1 from vehicles where id = $1 and owner_id = $2 for update", [
    vehicleId,
    ownerId,
  ]);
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
