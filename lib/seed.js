// The fill-ups from the original spreadsheet. Fuel type wasn't recorded, so it
// starts unset on every row and can be filled in from the History screen.

import { withTransaction } from "./db.js";
import { checkAgainstHistory, parseFillUpInput } from "./validation.js";
import { ValidationError } from "./store.js";

export const SEED_ROWS = [
  { fill_date: "2026-07-11", odometer_km: 34513.2, litres: 13.67, amount_inr: 1580 },
  { fill_date: "2026-07-21", odometer_km: 34813.9, litres: 11.89, amount_inr: 1376 },
  { fill_date: "2026-07-30", odometer_km: 35111.0, litres: 11.06, amount_inr: 1279.42 },
  { fill_date: "2026-08-09", odometer_km: 35417.3, litres: 10.84, amount_inr: 1254.08 },
  { fill_date: "2026-08-24", odometer_km: 35744.3, litres: 11.23, amount_inr: 1405.66 },
  { fill_date: "2026-09-06", odometer_km: 36064.3, litres: 10.56, amount_inr: 1321.8 },
  { fill_date: "2026-09-22", odometer_km: 36421.6, litres: 11.03, amount_inr: 1380.63 },
  { fill_date: "2026-10-11", odometer_km: 36820.6, litres: 13.35, amount_inr: 1671.02 },
  { fill_date: "2026-10-31", odometer_km: 37130.0, litres: 10.23, amount_inr: 1280.49 },
  { fill_date: "2026-11-16", odometer_km: 37474.0, litres: 10.91, amount_inr: 1825.79 },
];

// Imports the rows once. Returns the number inserted: 0 if the vehicle already
// has fill-ups, so running it again never duplicates or overwrites anything.
export async function importSeed(pool, { ownerId, vehicleId, today }, rows = SEED_ROWS) {
  return withTransaction(pool, async (client) => {
    await client.query("select 1 from vehicles where id = $1 and owner_id = $2 for update", [
      vehicleId,
      ownerId,
    ]);
    const existing = await client.query(
      "select count(*)::int as n from fill_ups where owner_id = $1 and vehicle_id = $2",
      [ownerId, vehicleId],
    );
    if (existing.rows[0].n > 0) return 0;

    const accepted = [];
    for (const row of rows) {
      const { value, errors } = parseFillUpInput({ ...row, fuel_type: null }, { today });
      if (errors) throw new ValidationError(errors);
      const check = checkAgainstHistory(value, accepted);
      if (check.errors) throw new ValidationError(check.errors);
      accepted.push(value);
      await client.query(
        `insert into fill_ups
           (owner_id, vehicle_id, fill_date, odometer_km, litres, amount_inr, fuel_type, notes)
         values ($1, $2, $3, $4, $5, $6, null, null)`,
        [ownerId, vehicleId, value.fill_date, value.odometer_km, value.litres, value.amount_inr],
      );
    }
    return accepted.length;
  });
}
