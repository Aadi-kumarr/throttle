import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  checkAgainstHistory,
  parseExpectedCount,
  parseFillUpInput,
  parseSettingsInput,
  parseVehicleInput,
} from "../lib/validation.js";

const TODAY = "2026-11-21";
const valid = { fill_date: "2026-11-20", odometer_km: "37600.5", litres: "11.2", amount_inr: "1400", fuel_type: "XP95" };
const parse = (overrides) => parseFillUpInput({ ...valid, ...overrides }, { today: TODAY });

const history = [
  { fill_date: "2026-10-31", odometer_km: 37130 },
  { fill_date: "2026-11-16", odometer_km: 37474 },
];

describe("parseFillUpInput", () => {
  test("accepts a valid fill-up and converts numbers", () => {
    const { value, errors } = parse({ notes: "  highway trip  " });
    assert.equal(errors, undefined);
    assert.deepEqual(value, {
      fill_date: "2026-11-20",
      odometer_km: 37600.5,
      litres: 11.2,
      amount_inr: 1400,
      fuel_type: "XP95",
      notes: "highway trip",
    });
  });

  test("litres must be more than 0", () => {
    for (const litres of [0, -1, "", "abc", null]) {
      assert.ok(parse({ litres }).errors?.litres, `litres=${litres}`);
    }
  });

  test("amount must be more than 0", () => {
    for (const amount_inr of [0, -50, "", "₹100", undefined]) {
      assert.ok(parse({ amount_inr }).errors?.amount_inr, `amount=${amount_inr}`);
    }
  });

  test("date can't be in the future", () => {
    assert.match(parse({ fill_date: "2026-11-22" }).errors.fill_date, /future/);
    assert.equal(parse({ fill_date: TODAY }).errors, undefined);
  });

  test("date must be a real YYYY-MM-DD date", () => {
    for (const fill_date of ["2026-02-30", "21/11/2026", "", undefined, "2026-13-01"]) {
      assert.ok(parse({ fill_date }).errors?.fill_date, `fill_date=${fill_date}`);
    }
  });

  test("fuel type must be Normal, XP95, XP100, or unset", () => {
    for (const fuel_type of ["Normal", "XP95", "XP100"]) {
      assert.equal(parse({ fuel_type }).value.fuel_type, fuel_type);
    }
    for (const fuel_type of [null, "", undefined]) {
      assert.equal(parse({ fuel_type }).value.fuel_type, null);
    }
    for (const fuel_type of ["xp95", "Diesel", "XP 100", 95]) {
      assert.ok(parse({ fuel_type }).errors?.fuel_type, `fuel_type=${fuel_type}`);
    }
  });

  test("odometer must be a number", () => {
    assert.ok(parse({ odometer_km: "" }).errors?.odometer_km);
    assert.ok(parse({ odometer_km: -1 }).errors?.odometer_km);
  });

  test("reports every bad field at once", () => {
    const { errors } = parseFillUpInput({}, { today: TODAY });
    assert.deepEqual(Object.keys(errors).sort(), ["amount_inr", "fill_date", "litres", "odometer_km"]);
  });
});

describe("checkAgainstHistory", () => {
  const value = (fill_date, odometer_km) => ({ fill_date, odometer_km });

  test("odometer must be more than the previous fill-up's", () => {
    assert.match(checkAgainstHistory(value("2026-11-20", 37474), history).errors.odometer_km, /more than 37474/);
    assert.ok(checkAgainstHistory(value("2026-11-20", 37000), history).errors.odometer_km);
    assert.deepEqual(checkAgainstHistory(value("2026-11-20", 37474.1), history), {});
  });

  test("a back-dated fill-up must also be less than the next one's", () => {
    assert.deepEqual(checkAgainstHistory(value("2026-11-05", 37300), history), {});
    assert.match(checkAgainstHistory(value("2026-11-05", 37474), history).errors.odometer_km, /less than 37474/);
    assert.match(checkAgainstHistory(value("2026-11-05", 37100), history).errors.odometer_km, /more than 37130/);
  });

  test("the date can't duplicate an existing fill-up's date", () => {
    assert.match(checkAgainstHistory(value("2026-11-16", 37500), history).errors.fill_date, /already/);
  });

  test("the first fill-up has nothing to compare against", () => {
    assert.deepEqual(checkAgainstHistory(value("2026-01-01", 10), []), {});
  });
});

describe("parseSettingsInput", () => {
  test("accepts positive values with usable ≤ capacity", () => {
    assert.deepEqual(parseSettingsInput({ tank_capacity_litres: "13", usable_litres_for_range: 12 }).value, {
      tank_capacity_litres: 13,
      usable_litres_for_range: 12,
    });
  });

  test("rejects zero, negatives and usable above capacity", () => {
    assert.ok(parseSettingsInput({ tank_capacity_litres: 0, usable_litres_for_range: 0 }).errors.tank_capacity_litres);
    assert.ok(parseSettingsInput({ tank_capacity_litres: 13, usable_litres_for_range: -2 }).errors.usable_litres_for_range);
    assert.ok(parseSettingsInput({ tank_capacity_litres: 13, usable_litres_for_range: 14 }).errors.usable_litres_for_range);
  });
});

describe("parseVehicleInput", () => {
  const DEFAULTS = { tankCapacity: 13, usableLitres: 13 };

  test("cleans text and fills the tank defaults", () => {
    const { value, errors } = parseVehicleInput(
      { name: "  My   Bike ", make_model: "", registration_number: " ka-01 ab 1234 " },
      DEFAULTS,
    );
    assert.equal(errors, undefined);
    assert.deepEqual(value, {
      name: "My Bike",
      make_model: null,
      registration_number: "KA-01 AB 1234",
      tank_capacity_litres: 13,
      usable_litres_for_range: 13,
    });
  });

  test("a smaller tank caps the default usable litres", () => {
    const { value } = parseVehicleInput({ name: "Scooter", tank_capacity_litres: "5.3" }, DEFAULTS);
    assert.equal(value.tank_capacity_litres, 5.3);
    assert.equal(value.usable_litres_for_range, 5.3);
  });

  test("rejects a missing or overlong name and bad fields", () => {
    for (const name of [undefined, null, "", "   ", 42]) {
      assert.ok(parseVehicleInput({ name }, DEFAULTS).errors?.name, `name=${name}`);
    }
    const bad = (body) => parseVehicleInput({ name: "A", ...body }, DEFAULTS).errors ?? {};
    assert.ok(parseVehicleInput({ name: "x".repeat(61) }, DEFAULTS).errors.name);
    assert.ok(bad({ make_model: "x".repeat(81) }).make_model);
    assert.ok(bad({ make_model: 5 }).make_model);
    assert.ok(bad({ registration_number: "KA/01" }).registration_number);
    assert.deepEqual(Object.keys(bad({ tank_capacity_litres: -1 })), ["tank_capacity_litres"]);
    assert.ok(bad({ tank_capacity_litres: 10, usable_litres_for_range: 11 }).usable_litres_for_range);
  });
});

describe("parseExpectedCount", () => {
  test("accepts a whole number from the query string only", () => {
    assert.equal(parseExpectedCount("0").value, 0);
    assert.equal(parseExpectedCount("12").value, 12);
    for (const raw of [null, undefined, "", "-1", "1.5", "abc", 3]) {
      assert.ok(parseExpectedCount(raw).errors?.expected_fill_ups, `raw=${raw}`);
    }
  });
});
