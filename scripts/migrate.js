// Applies pending migrations to DATABASE_URL.  Usage: npm run migrate

import "./load-env.js";
import { getConfig } from "../lib/config.js";
import { createPool } from "../lib/db.js";
import { migrate } from "../lib/migrate.js";

const pool = createPool(getConfig().databaseUrl);
try {
  const applied = await migrate(pool, { log: (line) => console.log(line) });
  console.log(applied.length ? `${applied.length} migration(s) applied.` : "Database is up to date.");
} catch (err) {
  console.error(`Migration failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
