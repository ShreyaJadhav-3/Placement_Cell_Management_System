// PostgreSQL access layer: one connection pool + a transaction helper.
// All SQL in this project is hand-written and parameterised ($1, $2 ...)
// so user input is never concatenated into a query (prevents SQL injection).
const { Pool, types } = require('pg');
const config = require('../config');

// Return NUMERIC / BIGINT as JS numbers (safe for our value ranges)
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v))); // NUMERIC
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));  // BIGINT (count(*))
types.setTypeParser(1082, (v) => v);                                     // DATE stays 'YYYY-MM-DD'

const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 15,
  idleTimeoutMillis: 30000,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (err) => console.error('[pg] idle client error', err.message));

const query = (text, params) => pool.query(text, params);

/**
 * Run `fn(client)` inside BEGIN ... COMMIT.  Any thrown error -> ROLLBACK.
 * Sets two transaction-local settings used by the database:
 *   app.user_id   -> read by the audit trigger (who made the change)
 *   isolation     -> READ COMMITTED (default) | REPEATABLE READ | SERIALIZABLE
 * Serialization failures (40001) and deadlocks (40P01) are retried.
 */
async function tx(fn, { userId = null, isolation = 'READ COMMITTED', retries = 3 } = {}) {
  for (let attempt = 1; ; attempt++) {
    const client = await pool.connect();
    try {
      await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
      if (userId) await client.query(`SELECT set_config('app.user_id', $1, true)`, [String(userId)]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      if ((err.code === '40001' || err.code === '40P01') && attempt < retries) continue;
      throw err;
    } finally {
      client.release();
    }
  }
}

module.exports = { pool, query, tx };
