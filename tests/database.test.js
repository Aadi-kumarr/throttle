// Migrations, the seed import and the write rules, against a real PostgreSQL.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";

import { deriveFillUps, summarize } from "../lib/calc.js";
import { migrate, MIGRATIONS_DIR } from "../lib/migrate.js";
import { importSeed } from "../lib/seed.js";
import {
  ConflictError,
  createFillUp,
  createVehicle,
  deleteFillUp,
  deleteVehicle,
  ensureVehicle,
  getVehicle,
  listFillUps,
  listVehicles,
  NotFoundError,
  updateFillUp,
  updateVehicleSettings,
  ValidationError,
  vehicleSettings,
} from "../lib/store.js";
import { startTestDatabase } from "./helpers/database.js";

const OWNER = "00000000-0000-0000-0000-000000000001";
const OTHER_OWNER = "00000000-0000-0000-0000-000000000002";
const TODAY = "2026-11-21";
const DEFAULTS = { name: "Royal Enfield", tankCapacity: 13, usableLitres: 13 };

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
  await pool.query("truncate fill_ups, vehicles");
  const vehicle = await ensureVehicle(pool, OWNER, DEFAULTS);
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
    assert.deepEqual(rows.map((r) => r.version), [
      "20261121000000_create_core_tables",
      "20261122000000_multiple_vehicles",
    ]);
  });

  test("every table has owner_id", async () => {
    const { rows } = await pool.query(
      `select table_name from information_schema.columns
       where table_schema = 'public' and column_name = 'owner_id' order by table_name`,
    );
    assert.deepEqual(rows.map((r) => r.table_name), ["fill_ups", "vehicles"]);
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

    const derived = deriveFillUps(rows, vehicleSettings(await getVehicle(pool, OWNER, ctx.vehicleId)));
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

describe("settings (per vehicle)", () => {
  test("start from the defaults and save changes", async () => {
    const initial = vehicleSettings(await getVehicle(pool, OWNER, ctx.vehicleId));
    assert.equal(initial.tank_capacity_litres, 13);
    assert.equal(initial.usable_litres_for_range, 13);
    const saved = await updateVehicleSettings(pool, ctx, { tank_capacity_litres: 13.5, usable_litres_for_range: 12 });
    assert.equal(saved.usable_litres_for_range, 12);
    await assert.rejects(
      updateVehicleSettings(pool, ctx, { tank_capacity_litres: 13, usable_litres_for_range: 20 }),
      ValidationError,
    );
  });

  test("changing one vehicle's tank leaves the other's alone", async () => {
    const car = await createVehicle(pool, OWNER, { name: "Car", tank_capacity_litres: 40, usable_litres_for_range: 35 }, DEFAULTS);
    await updateVehicleSettings(pool, ctx, { tank_capacity_litres: 14, usable_litres_for_range: 12 });
    const after = await getVehicle(pool, OWNER, car.id);
    assert.equal(after.tank_capacity_litres, 40);
    assert.equal(after.usable_litres_for_range, 35);
  });
});

describe("upgrading a database from before multiple vehicles", () => {
  test("keeps every fill-up on the existing vehicle and moves the tank settings onto it", async () => {
    // Rebuild the old schema with old data in it, as the real database was.
    await pool.query("drop table if exists fill_ups, settings, vehicles, schema_migrations cascade");
    await pool.query(await readFile(join(MIGRATIONS_DIR, "20261121000000_create_core_tables.sql"), "utf8"));
    await pool.query(`create table schema_migrations (version text primary key, applied_at timestamptz not null default now());
      insert into schema_migrations (version) values ('20261121000000_create_core_tables')`);
    const { rows: [old] } = await pool.query(
      "insert into vehicles (owner_id, name) values ($1, 'Royal Enfield') returning id", [OWNER],
    );
    await pool.query(
      "insert into settings (owner_id, tank_capacity_litres, usable_litres_for_range) values ($1, 13.6, 13.5)", [OWNER],
    );
    await importSeed(pool, { ownerId: OWNER, vehicleId: old.id, today: TODAY });

    assert.deepEqual(await migrate(pool), ["20261122000000_multiple_vehicles"]);

    const [vehicle, ...others] = await listVehicles(pool, OWNER);
    assert.equal(others.length, 0);
    assert.equal(vehicle.id, old.id);
    assert.equal(vehicle.name, "Royal Enfield");
    assert.equal(vehicle.fill_up_count, 10);
    assert.equal(vehicle.tank_capacity_litres, 13.6);
    assert.equal(vehicle.usable_litres_for_range, 13.5);
    assert.equal((await pool.query("select to_regclass('settings') as t")).rows[0].t, null);
    const s = summarize(deriveFillUps(await listFillUps(pool, OWNER, old.id), vehicleSettings(vehicle)));
    assert.equal(s.total_distance_km, 2960.8);
  });
});

describe("vehicles", () => {
  test("create with defaults, normalised text and fill_up_count", async () => {
    const v = await createVehicle(
      pool, OWNER, { name: "  Swift   Dzire ", make_model: "Maruti Dzire", registration_number: "ka 01 ab 1234" }, DEFAULTS,
    );
    assert.equal(v.name, "Swift Dzire");
    assert.equal(v.registration_number, "KA 01 AB 1234");
    assert.equal(v.tank_capacity_litres, 13);
    const list = await listVehicles(pool, OWNER);
    assert.deepEqual(list.map((x) => x.name), ["Royal Enfield", "Swift Dzire"]);
    assert.deepEqual(list.map((x) => x.fill_up_count), [0, 0]);
  });

  test("names are unique per owner, ignoring case and spacing; other owners can reuse them", async () => {
    await rejects(createVehicle(pool, OWNER, { name: "royal  enfield" }, DEFAULTS), "name", /already exists/);
    const theirs = await createVehicle(pool, OTHER_OWNER, { name: "Royal Enfield" }, DEFAULTS);
    assert.equal(theirs.name, "Royal Enfield");
    assert.equal((await listVehicles(pool, OWNER)).length, 1);
  });

  test("the database also rejects a duplicate name", async () => {
    await assert.rejects(
      pool.query("insert into vehicles (owner_id, name) values ($1, 'ROYAL ENFIELD')", [OWNER]),
      /vehicles_owner_name_key/,
    );
  });

  test("bad input is rejected on the server", async () => {
    await rejects(createVehicle(pool, OWNER, { name: "   " }, DEFAULTS), "name");
    await rejects(createVehicle(pool, OWNER, { name: "X", tank_capacity_litres: 0 }, DEFAULTS), "tank_capacity_litres");
    await rejects(createVehicle(pool, OWNER, { name: "X", registration_number: "KA@01" }, DEFAULTS), "registration_number");
  });

  test("fill-ups, history rules and figures are kept per vehicle", async () => {
    await importSeed(pool, ctx);
    const car = await createVehicle(pool, OWNER, { name: "Car", tank_capacity_litres: 40, usable_litres_for_range: 40 }, DEFAULTS);
    const carCtx = { ...ctx, vehicleId: car.id };
    // Same date as a bike fill-up and a much lower odometer: fine, it's another vehicle.
    await createFillUp(pool, carCtx, { fill_date: "2026-11-16", odometer_km: 1000, litres: 30, amount_inr: 3000 });
    await createFillUp(pool, carCtx, { fill_date: "2026-11-20", odometer_km: 1450, litres: 30, amount_inr: 3150 });

    const bike = summarize(deriveFillUps(await listFillUps(pool, OWNER, ctx.vehicleId), { usable_litres_for_range: 13 }));
    assert.equal(bike.count, 10);
    assert.equal(bike.total_distance_km, 2960.8);
    assert.equal(bike.cost_per_km.toFixed(2), "4.32");

    const carSummary = summarize(deriveFillUps(await listFillUps(pool, OWNER, car.id), { usable_litres_for_range: 40 }));
    assert.equal(carSummary.count, 2);
    assert.equal(carSummary.total_distance_km, 450);
    assert.equal(carSummary.overall_kmpl, 15);
    assert.equal(carSummary.cost_per_km, 7);

    const counts = Object.fromEntries((await listVehicles(pool, OWNER)).map((v) => [v.name, v.fill_up_count]));
    assert.deepEqual(counts, { "Royal Enfield": 10, Car: 2 });
  });

  test("a fill-up can't be deleted through another vehicle", async () => {
    await importSeed(pool, ctx);
    const car = await createVehicle(pool, OWNER, { name: "Car" }, DEFAULTS);
    const [first] = await listFillUps(pool, OWNER, ctx.vehicleId);
    await assert.rejects(deleteFillUp(pool, { ...ctx, vehicleId: car.id }, first.id), NotFoundError);
  });
});

describe("deleting a vehicle", () => {
  let car;
  beforeEach(async () => {
    await importSeed(pool, ctx);
    car = await createVehicle(pool, OWNER, { name: "Car" }, DEFAULTS);
    await createFillUp(pool, { ...ctx, vehicleId: car.id }, { fill_date: "2026-11-01", odometer_km: 10, litres: 5, amount_inr: 500 });
  });

  const conflict = (promise, pattern) =>
    assert.rejects(promise, (err) => {
      assert.ok(err instanceof ConflictError, `expected ConflictError, got ${err}`);
      assert.match(err.message, pattern);
      return true;
    });

  test("removes the vehicle and exactly its fill-ups once the count is confirmed", async () => {
    const result = await deleteVehicle(pool, OWNER, ctx.vehicleId, "10");
    assert.deepEqual(result, { deleted: ctx.vehicleId, name: "Royal Enfield", fill_ups_removed: 10 });
    assert.equal((await listFillUps(pool, OWNER, ctx.vehicleId)).length, 0);
    const remaining = await listVehicles(pool, OWNER);
    assert.deepEqual(remaining.map((v) => [v.name, v.fill_up_count]), [["Car", 1]]);
  });

  test("needs the confirmed count, and refuses if it no longer matches", async () => {
    await rejects(deleteVehicle(pool, OWNER, car.id, undefined), "expected_fill_ups");
    await rejects(deleteVehicle(pool, OWNER, car.id, "-1"), "expected_fill_ups");
    await conflict(deleteVehicle(pool, OWNER, car.id, "0"), /now has 1 fill-up, not 0/);
    assert.equal((await listVehicles(pool, OWNER)).length, 2); // nothing deleted
  });

  test("the last remaining vehicle can't be deleted", async () => {
    await deleteVehicle(pool, OWNER, car.id, "1");
    await conflict(deleteVehicle(pool, OWNER, ctx.vehicleId, "10"), /only vehicle/);
    assert.equal((await listFillUps(pool, OWNER, ctx.vehicleId)).length, 10);
  });

  test("two deletes at once can't remove both of the last two vehicles", async () => {
    const results = await Promise.allSettled([
      deleteVehicle(pool, OWNER, ctx.vehicleId, "10"),
      deleteVehicle(pool, OWNER, car.id, "1"),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal((await listVehicles(pool, OWNER)).length, 1);
  });

  test("another owner can't delete it, and unknown ids are reported", async () => {
    await assert.rejects(deleteVehicle(pool, OTHER_OWNER, car.id, "1"), NotFoundError);
    await assert.rejects(deleteVehicle(pool, OWNER, "00000000-0000-0000-0000-0000000000ff", "0"), NotFoundError);
  });

  test("a fill-up for a vehicle deleted meanwhile is reported, not saved", async () => {
    await deleteVehicle(pool, OWNER, car.id, "1");
    await assert.rejects(
      createFillUp(pool, { ...ctx, vehicleId: car.id }, { fill_date: "2026-11-02", odometer_km: 20, litres: 5, amount_inr: 500 }),
      NotFoundError,
    );
  });
});

