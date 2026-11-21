// One-time import of the 10 fill-ups from the original spreadsheet.  Usage: npm run seed
// Does nothing if the vehicle already has fill-ups, so it's safe to run twice.

import "./load-env.js";
import { getConfig, todayIn } from "../lib/config.js";
import { createPool } from "../lib/db.js";
import { migrate } from "../lib/migrate.js";
import { importSeed } from "../lib/seed.js";
import { ensureVehicle } from "../lib/store.js";

const config = getConfig();
const pool = createPool(config.databaseUrl);
try {
  await migrate(pool);
  const vehicle = await ensureVehicle(pool, config.ownerId, {
    name: config.vehicleName,
    tankCapacity: config.defaultTankCapacity,
    usableLitres: config.defaultUsableLitres,
  });
  const count = await importSeed(pool, {
    ownerId: config.ownerId,
    vehicleId: vehicle.id,
    today: todayIn(config.timeZone),
  });
  console.log(
    count
      ? `Imported ${count} fill-ups for ${vehicle.name}. Fuel type is unset on each; set it from History.`
      : `${vehicle.name} already has fill-ups, so nothing was imported.`,
  );
} catch (err) {
  console.error(`Import failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
