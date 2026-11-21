// A throwaway PostgreSQL for tests.
//
// By default this starts a private PostgreSQL 17 (the embedded-postgres package) in a
// temp folder and deletes it afterwards. Set TEST_DATABASE_URL to use a server you run
// instead; that database is wiped, so never point it at real data.

import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createPool } from "../../lib/db.js";

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export async function startTestDatabase() {
  if (process.env.TEST_DATABASE_URL) {
    const pool = createPool(process.env.TEST_DATABASE_URL);
    await pool.query(
      "drop table if exists fill_ups, settings, vehicles, schema_migrations cascade; drop function if exists set_updated_at()",
    );
    return { pool, stop: () => pool.end() };
  }

  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const dir = await mkdtemp(join(tmpdir(), "throttle-test-pg-"));
  const port = await freePort();
  const server = new EmbeddedPostgres({
    databaseDir: join(dir, "data"),
    port,
    user: "postgres",
    password: "test",
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });
  await server.initialise();
  await server.start();
  await server.createDatabase("throttle_test");
  const pool = createPool(`postgres://postgres:test@127.0.0.1:${port}/throttle_test`);

  return {
    pool,
    async stop() {
      await pool.end();
      await server.stop();
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    },
  };
}
