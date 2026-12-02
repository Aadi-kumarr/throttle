import pg from "pg";

// Return DATE columns as "YYYY-MM-DD" strings. The default turns them into a Date
// at local midnight, which shifts the day when converted to UTC.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
// NUMERIC arrives as a string to avoid precision loss. Fill-up values are small
// enough (a few decimals) for JavaScript numbers to hold exactly.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));

export function createPool(connectionString) {
  // Hosted on Vercel, each short-lived function instance keeps one connection, so the
  // database is not flooded. Locally one app instance can use a few.
  return new pg.Pool({
    connectionString,
    max: process.env.VERCEL ? 1 : 5,
    connectionTimeoutMillis: 5000,
  });
}

// Runs fn(client) inside a transaction.
export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
