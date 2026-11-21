// Applies migrations/*.sql in file-name order, each once, each in its own transaction.
// Applied versions are recorded in schema_migrations.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { withTransaction } from "./db.js";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));

export async function migrate(pool, { log = () => {} } = {}) {
  await pool.query(`create table if not exists schema_migrations (
    version text primary key,
    applied_at timestamptz not null default now()
  )`);

  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  const applied = [];
  for (const file of files) {
    const version = file.replace(/\.sql$/, "");
    const sql = await readFile(join(MIGRATIONS_DIR, file), "utf8");
    const ran = await withTransaction(pool, async (client) => {
      // Stops two runners applying the same migration at once.
      await client.query("lock table schema_migrations in exclusive mode");
      const done = await client.query("select 1 from schema_migrations where version = $1", [version]);
      if (done.rowCount) return false;
      await client.query(sql);
      await client.query("insert into schema_migrations (version) values ($1)", [version]);
      return true;
    });
    if (ran) {
      applied.push(version);
      log(`applied ${version}`);
    }
  }
  return applied;
}
