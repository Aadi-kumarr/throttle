// Migrations, the seed import and the write rules, against a real PostgreSQL.

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import { deriveFillUps, summarize } from "../lib/calc.js";
import { migrate } from "../lib/migrate.js";
import { importSeed } from "../lib/seed.js";
import {
  createFillUp,
  deleteFillUp,
  ensureVehicle,
  getSettings,
  listFillUps,
  NotFoundError,
  updateFillUp,
  updateSettings,
  ValidationError,
} from "../lib/store.js";
import { startTestDatabase } from "./helpers/database.js";

const OWNER = "00000000-0000-0000-0000-000000000001";
const OTHER_OWNER = "00000000-0000-0000-0000-000000000002";
const TODAY = "2026-11-21";
const DEFAULTS = { tankCapacity: 13, usableLitres: 13 };

let db;
let pool;
let ctx;

before(async () => {
  db = await startTestDatabase();
  pool = db.pool;
});
after(async () => db?.stop());

beforeEach(async () => {
  await migrate(pool);
  await pool.query("truncate fill_ups, vehicles, settings");
  const vehicle = await ensureVehicle(pool, OWNER, "Royal Enfield");
  ctx = { ownerId: OWNER, vehicleId: vehicle.id, today: TODAY };
});

const rejects = (promise, field, pattern) =>
  assert.rejects(promise, (err) => {
    assert.ok(err instanceof ValidationError, `expected ValidationError, got ${err}`);
    assert.ok(err.errors[field], `expected an error on ${field}, got ${JSON.stringify(err.errors)}`);
    if (pattern) assert.match(err.errors[field], pattern);
    return true;
  });

describe("migrations", () => {
  test("apply once and record their versions", async () => {
    assert.deepEqual(await migrate(pool), []); // already applied in beforeEach
    const { rows } = await pool.query("select version from schema_migrations");
    assert.deepEqual(rows.map((r) => r.version), ["20261121000000_create_core_tables"]);
  });

  test("every table has owner_id", async () => {
    const { rows } = await pool.query(
      `select table_name from information_schema.columns
       where table_schema = 'public' and column_name = 'owner_id' order by table_name`,
    );
    assert.deepEqual(rows.map((r) => r.table_name), ["fill_ups", "settings", "vehicles"]);
  });

  test("the database itself rejects bad fuel types, zero litres and duplicate dates", async () => {
    const insert = (date, litres, fuel) =>
      pool.query(
        `insert into fill_ups (owner_id, vehicle_id, fill_date, odometer_km, litres, amount_inr, fuel_type)
         values ($1, $2, $3, 100, $4, 100, $5)`,
        [OWNER, ctx.vehicleId, date, litres, fuel],
      );
    await insert("2026-01-01", 5, null);
    await assert.rejects(insert("2026-01-02", 5, "Diesel"), /check constraint/);
    await assert.rejects(insert("2026-01-03", 0, null), /check constraint/);
    await assert.rejects(insert("2026-01-01", 5, null), /fill_ups_one_per_day/);
  });

  test("a fill-up can't point at another owner's vehicle", async () => {
    await assert.rejects(
      pool.query(
        `insert into fill_ups (owner_id, vehicle_id, fill_date, odometer_km, litres, amount_inr)
         values ($1, $2, '2026-01-01', 1, 1, 1)`,
        [OTHER_OWNER, ctx.vehicleId],
      ),
      /foreign key/,
    );
  });
});

describe("seed import", () => {
  test("imports 10 rows with fuel type unset and the expected derived values", async () => {
    assert.equal(await importSeed(pool, ctx), 10);

    const rows = await listFillUps(pool, OWNER, ctx.vehicleId);
    assert.equal(rows.length, 10);
    assert.ok(rows.every((r) => r.fuel_type === null));
    assert.equal(rows[0].fill_date, "2026-07-11");
    assert.equal(rows[9].amount_inr, 1825.79);

    const derived = deriveFillUps(rows, await getSettings(pool, OWNER, DEFAULTS));
    const on = (date) => derived.find((r) => r.fill_date === date);
    assert.equal(on("2026-07-21").mileage_kmpl.toFixed(2), "25.29");
    assert.equal(on("2026-11-16").mileage_kmpl.toFixed(2), "31.53");
    assert.equal(on("2026-11-16").price_per_litre.toFixed(2), "167.35");
    assert.equal(on("2026-09-06").price_per_litre.toFixed(2), "125.17");

    const s = summarize(derived);
    assert.equal(s.overall_kmpl.toFixed(1), "29.3");
    assert.equal(s.total_distance_km, 2960.8);
    assert.equal(s.total_spend_inr, 12794.89);
    assert.equal(s.cost_per_km.toFixed(2), "4.32");
  });

  test("running it again imports nothing", async () => {
    await importSeed(pool, ctx);
    assert.equal(await importSeed(pool, ctx), 0);
    assert.equal((await listFillUps(pool, OWNER, ctx.vehicleId)).length, 10);
  });
});

describe("writing fill-ups", () => {
  const base = { fill_date: "2026-11-20", odometer_km: 37700, litres: 11, amount_inr: 1400, fuel_type: "XP95" };

  beforeEach(async () => importSeed(pool, ctx));

  test("creates a valid fill-up", async () => {
    const row = await createFillUp(pool, ctx, base);
    assert.equal(row.fuel_type, "XP95");
    assert.equal(row.odometer_km, 37700);
    assert.equal(row.fill_date, "2026-11-20");
  });

  test("odometer must be more than the previous fill-up's", async () => {
    await rejects(createFillUp(pool, ctx, { ...base, odometer_km: 37474 }), "odometer_km", /37474/);
  });

  test("litres and amount must be more than 0", async () => {
    await rejects(createFillUp(pool, ctx, { ...base, litres: 0 }), "litres");
    await rejects(createFillUp(pool, ctx, { ...base, amount_inr: -1 }), "amount_inr");
  });

  test("date can't be in the future or repeat an existing date", async () => {
    await rejects(createFillUp(pool, ctx, { ...base, fill_date: "2026-11-22" }), "fill_date", /future/);
    await rejects(createFillUp(pool, ctx, { ...base, fill_date: "2026-11-16" }), "fill_date", /already/);
  });

  test("fuel type must be allowed", async () => {
    await rejects(createFillUp(pool, ctx, { ...base, fuel_type: "Premium" }), "fuel_type");
  });

  test("editing sets fuel type and keeps the row's own date valid", async () => {
    const [first] = await listFillUps(pool, OWNER, ctx.vehicleId);
    const updated = await updateFillUp(pool, ctx, first.id, { ...first, fuel_type: "Normal" });
    assert.equal(updated.fuel_type, "Normal");
    assert.equal(updated.fill_date, first.fill_date);
  });

  test("editing can't break odometer order", async () => {
    const rows = await listFillUps(pool, OWNER, ctx.vehicleId);
    await rejects(updateFillUp(pool, ctx, rows[4].id, { ...rows[4], odometer_km: 36100 }), "odometer_km", /less than/);
  });

  test("delete removes the row; missing rows are reported", async () => {
    const [first] = await listFillUps(pool, OWNER, ctx.vehicleId);
    await deleteFillUp(pool, ctx, first.id);
    assert.equal((await listFillUps(pool, OWNER, ctx.vehicleId)).length, 9);
    await assert.rejects(deleteFillUp(pool, ctx, first.id), NotFoundError);
  });

  test("another owner can't see or change these fill-ups", async () => {
    const [first] = await listFillUps(pool, OWNER, ctx.vehicleId);
    assert.equal((await listFillUps(pool, OTHER_OWNER, ctx.vehicleId)).length, 0);
    const other = { ownerId: OTHER_OWNER, vehicleId: ctx.vehicleId, today: TODAY };
    await assert.rejects(deleteFillUp(pool, other, first.id), NotFoundError);
  });
});

describe("settings", () => {
  test("start from the defaults and save changes", async () => {
    const initial = await getSettings(pool, OWNER, DEFAULTS);
    assert.equal(initial.tank_capacity_litres, 13);
    assert.equal(initial.usable_litres_for_range, 13);
    const saved = await updateSettings(pool, OWNER, { tank_capacity_litres: 13.5, usable_litres_for_range: 12 }, DEFAULTS);
    assert.equal(saved.usable_litres_for_range, 12);
    await assert.rejects(
      updateSettings(pool, OWNER, { tank_capacity_litres: 13, usable_litres_for_range: 20 }, DEFAULTS),
      ValidationError,
    );
  });
});
