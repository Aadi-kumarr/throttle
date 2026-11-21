import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { daysBetween, deriveFillUps, fuelBreakdown, summarize } from "../lib/calc.js";
import { SEED_ROWS } from "../lib/seed.js";

const SETTINGS = { tank_capacity_litres: 13, usable_litres_for_range: 13 };
const seed = SEED_ROWS.map((r) => ({ ...r, fuel_type: null }));
const derived = deriveFillUps(seed, SETTINGS);
const on = (date) => derived.find((r) => r.fill_date === date);

const close = (actual, expected, places = 2) =>
  assert.ok(
    Math.abs(actual - expected) < 0.5 * 10 ** -places,
    `expected ${actual} to be ${expected} to ${places} decimal places`,
  );

describe("per fill-up values", () => {
  test("first fill-up is a starting point with no distance-based values", () => {
    const first = derived[0];
    assert.equal(first.fill_date, "2026-07-11");
    for (const key of ["distance_km", "mileage_kmpl", "days_since_previous", "avg_km_per_day", "cost_per_km", "range_estimate_odometer"]) {
      assert.equal(first[key], null, key);
    }
  });

  test("distance_km is odometer minus previous odometer, without float noise", () => {
    assert.equal(on("2026-07-21").distance_km, 300.7);
    assert.equal(on("2026-11-16").distance_km, 344);
    assert.equal(on("2026-10-11").distance_km, 399);
  });

  test("mileage_kmpl is distance over this fill-up's litres", () => {
    close(on("2026-07-21").mileage_kmpl, 25.29);
    close(on("2026-11-16").mileage_kmpl, 31.53);
    close(on("2026-10-11").mileage_kmpl, 399 / 13.35, 6);
  });

  test("price_per_litre is amount over litres, including the first fill-up", () => {
    close(on("2026-11-16").price_per_litre, 167.35);
    close(on("2026-09-06").price_per_litre, 125.17);
    close(on("2026-07-11").price_per_litre, 1580 / 13.67, 6);
  });

  test("days_since_previous counts calendar days between fill dates", () => {
    assert.equal(on("2026-07-21").days_since_previous, 10);
    assert.equal(on("2026-07-30").days_since_previous, 9);
    assert.equal(on("2026-08-24").days_since_previous, 15);
    assert.equal(on("2026-10-11").days_since_previous, 19);
  });

  test("avg_km_per_day is distance over days since previous", () => {
    close(on("2026-07-21").avg_km_per_day, 30.07);
    close(on("2026-11-16").avg_km_per_day, 344 / 16, 6);
  });

  test("cost_per_km is this fill-up's amount over the distance it replaced", () => {
    close(on("2026-11-16").cost_per_km, 1825.79 / 344, 6);
  });

  test("range_estimate_odometer adds mileage times usable litres", () => {
    const latest = on("2026-11-16");
    close(latest.range_estimate_odometer, 37474 + (344 / 10.91) * 13, 1);
    close(latest.range_estimate_odometer, 37883.9, 1);
    const half = deriveFillUps(seed, { ...SETTINGS, usable_litres_for_range: 6.5 });
    close(half.at(-1).range_estimate_odometer, 37474 + (344 / 10.91) * 6.5, 1);
  });

  test("rows are ordered by date whatever order they arrive in", () => {
    const shuffled = deriveFillUps([...seed].reverse(), SETTINGS);
    assert.deepEqual(shuffled.map((r) => r.fill_date), seed.map((r) => r.fill_date));
    close(shuffled[1].mileage_kmpl, 25.29);
  });
});

describe("summary", () => {
  const s = summarize(derived);

  test("total distance runs from first to latest odometer", () => {
    assert.equal(s.total_distance_km, 2960.8);
  });

  test("total litres and spend leave out the first fill-up", () => {
    assert.equal(s.total_litres, 101.1);
    assert.equal(s.total_spend_inr, 12794.89);
  });

  test("overall km/L and cost per km", () => {
    close(s.overall_kmpl, 29.3, 1);
    close(s.overall_kmpl, 2960.8 / 101.1, 6);
    close(s.cost_per_km, 4.32);
  });

  test("average km/day spans the whole period", () => {
    assert.equal(s.total_days, 128);
    close(s.avg_km_per_day, 2960.8 / 128, 6);
  });

  test("latest is the newest fill-up", () => {
    assert.equal(s.latest.fill_date, "2026-11-16");
  });

  test("fewer than two fill-ups gives no totals", () => {
    assert.equal(summarize([]).total_distance_km, null);
    const one = summarize(deriveFillUps(seed.slice(0, 1), SETTINGS));
    assert.equal(one.count, 1);
    assert.equal(one.overall_kmpl, null);
  });
});

describe("fuel breakdown", () => {
  test("with fuel unset everywhere, one 'Not set' group matches the overall figures", () => {
    const [group, ...rest] = fuelBreakdown(derived);
    assert.equal(rest.length, 0);
    assert.equal(group.fuel_type, "Not set");
    assert.equal(group.count, 10);
    assert.equal(group.distance_km, 2960.8);
    close(group.avg_mileage_kmpl, 2960.8 / 101.1, 6);
    close(group.cost_per_km, 12794.89 / 2960.8, 6); // same as the overall ₹/km
    // ₹/L over all ten fill-ups bought.
    const litres = seed.reduce((a, r) => a + r.litres, 0);
    const spend = seed.reduce((a, r) => a + r.amount_inr, 0);
    close(group.avg_price_per_litre, spend / litres, 6);
  });

  test("riding is credited to the fuel bought at the start of the stretch", () => {
    // Fill-up 1 is XP95, 2 is Normal, 3 is XP100.
    const rows = deriveFillUps(
      [
        { fill_date: "2026-01-01", odometer_km: 1000, litres: 10, amount_inr: 1000, fuel_type: "XP95" },
        { fill_date: "2026-01-11", odometer_km: 1300, litres: 10, amount_inr: 900, fuel_type: "Normal" },
        { fill_date: "2026-01-21", odometer_km: 1550, litres: 10, amount_inr: 1200, fuel_type: "XP100" },
      ],
      SETTINGS,
    );
    const byType = Object.fromEntries(fuelBreakdown(rows).map((g) => [g.fuel_type, g]));

    assert.deepEqual(Object.keys(byType), ["Normal", "XP95", "XP100"]);
    // XP95 carried the bike 300 km on the 10 L that fill-up 2 replaced for ₹900.
    assert.equal(byType.XP95.avg_mileage_kmpl, 30);
    assert.equal(byType.XP95.cost_per_km, 900 / 300);
    assert.equal(byType.XP95.avg_price_per_litre, 100);
    // Normal: 250 km on the 10 L that fill-up 3 replaced for ₹1200.
    assert.equal(byType.Normal.avg_mileage_kmpl, 25);
    assert.equal(byType.Normal.cost_per_km, 1200 / 250);
    // XP100 was just bought; nothing has been ridden on it yet.
    assert.equal(byType.XP100.count, 1);
    assert.equal(byType.XP100.avg_price_per_litre, 120);
    assert.equal(byType.XP100.avg_mileage_kmpl, null);
    assert.equal(byType.XP100.cost_per_km, null);
  });

  test("₹/L is weighted by litres", () => {
    const rows = deriveFillUps(
      [
        { fill_date: "2026-01-01", odometer_km: 0, litres: 2, amount_inr: 200, fuel_type: "Normal" },
        { fill_date: "2026-01-02", odometer_km: 50, litres: 8, amount_inr: 1200, fuel_type: "Normal" },
      ],
      SETTINGS,
    );
    assert.equal(fuelBreakdown(rows)[0].avg_price_per_litre, 140);
  });
});

test("daysBetween ignores timezones and DST", () => {
  assert.equal(daysBetween("2026-07-11", "2026-11-16"), 128);
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
  assert.equal(daysBetween("2024-02-28", "2024-03-01"), 2);
});
