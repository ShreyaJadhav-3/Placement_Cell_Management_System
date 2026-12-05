// Creates the whole PostgreSQL database from database/postgres/*.sql
//   npm run db:setup              -> schema + functions + triggers + views + DCL + seed
//   npm run db:setup -- --no-seed -> everything except demo data
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const config = require('../src/config');

const dir = path.resolve(__dirname, '../../database/postgres');
const noSeed = process.argv.includes('--no-seed');

(async () => {
  const client = new Client({ connectionString: config.databaseUrl, ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined });
  await client.connect();
  const files = fs.readdirSync(dir).filter((f) => /^0[1-6]_.*\.sql$/.test(f)).sort();
  for (const f of files) {
    if (noSeed && f.includes('seed')) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    process.stdout.write(`→ ${f} ... `);
    const t0 = Date.now();
    try {
      await client.query(sql);
      console.log(`done (${Date.now() - t0} ms)`);
    } catch (e) {
      if (f.includes('dcl')) {
        // managed hosts sometimes forbid CREATE ROLE; the app works without these roles
        console.log(`skipped (${e.message}) — roles are optional`);
      } else {
        console.log('FAILED');
        console.error(e.message, e.where || '');
        process.exit(1);
      }
    }
  }
  const { rows } = await client.query(`SELECT (SELECT count(*) FROM students) AS students, (SELECT count(*) FROM placement_drives) AS drives,
                                              (SELECT count(*) FROM offers) AS offers`);
  console.log('Database ready:', rows[0]);
  await client.end();
})().catch((e) => { console.error(e); process.exit(1); });
