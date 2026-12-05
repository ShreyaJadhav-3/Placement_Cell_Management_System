// =====================================================================
//  TRANSACTION LAB — live demonstrations of Unit 4 on scratch tables
//  (lab_accounts, lab_seats, lab_bookings). Each demo opens real,
//  separate database sessions (T1, T2, ...) and returns a step-by-step
//  timeline that the UI renders as a schedule.
// =====================================================================
const { Pool } = require('pg');
const config = require('../config');

const newPool = (max) => new Pool({
  connectionString: config.databaseUrl, max,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
});

class Timeline {
  constructor() { this.steps = []; this.t0 = Date.now(); }
  add(session, sql, result, note) {
    this.steps.push({ ms: Date.now() - this.t0, session, sql, result: result ?? '', note: note ?? '' });
  }
  async run(client, session, sql, params, note) {
    try {
      const r = await client.query(sql, params);
      const out = r.rows && r.rows.length ? r.rows : (r.command ? `${r.command} ${r.rowCount ?? ''}`.trim() : 'OK');
      this.add(session, sql, out, note);
      return r;
    } catch (e) {
      this.add(session, sql, `ERROR ${e.code}: ${e.message}`, note);
      throw e;
    }
  }
}

const balances = async (c) => (await c.query('SELECT account_no, holder, balance FROM lab_accounts ORDER BY account_no')).rows;
const resetAccounts = (c, a = 50000, b = 10000) => c.query(
  `INSERT INTO lab_accounts VALUES (101, 'Placement Cell Fund', $1), (102, 'Student Welfare Fund', $2)
   ON CONFLICT (account_no) DO UPDATE SET balance = EXCLUDED.balance`, [a, b]);

// ---------------------------------------------------------------------
// 1. ATOMICITY & CONSISTENCY — money transfer
// ---------------------------------------------------------------------
async function atomicity() {
  const pool = newPool(2);
  const tl = new Timeline();
  const c = await pool.connect();
  try {
    await resetAccounts(c);
    tl.add('—', 'Initial balances', await balances(c));

    // (a) failure in the middle -> everything undone
    await tl.run(c, 'T1', 'BEGIN');
    await tl.run(c, 'T1', 'UPDATE lab_accounts SET balance = balance - 5000 WHERE account_no = 101', null, 'debit done…');
    tl.add('T1', '-- 💥 application crashes before the credit step', '', 'simulated failure');
    await tl.run(c, 'T1', 'ROLLBACK', null, 'DBMS undoes the debit');
    tl.add('—', 'Balances after failed transfer', await balances(c), 'Atomicity: no money lost');

    // (b) successful transfer
    await tl.run(c, 'T1', 'BEGIN');
    await tl.run(c, 'T1', 'UPDATE lab_accounts SET balance = balance - 5000 WHERE account_no = 101');
    await tl.run(c, 'T1', 'UPDATE lab_accounts SET balance = balance + 5000 WHERE account_no = 102');
    await tl.run(c, 'T1', 'COMMIT', null, 'both updates become durable together');
    tl.add('—', 'Balances after committed transfer', await balances(c), 'total is still 60000 (consistency)');

    // (c) a CHECK constraint aborts the whole transaction
    await tl.run(c, 'T1', 'BEGIN');
    await tl.run(c, 'T1', 'UPDATE lab_accounts SET balance = balance + 999999 WHERE account_no = 101', null, 'credit first');
    try {
      await tl.run(c, 'T1', 'UPDATE lab_accounts SET balance = balance - 999999 WHERE account_no = 102', null, 'debit violates CHECK (balance >= 0)');
    } catch { /* expected */ }
    await tl.run(c, 'T1', 'ROLLBACK');
    tl.add('—', 'Balances after rejected transfer', await balances(c), 'the earlier credit was also undone');
  } finally {
    c.release(); await pool.end();
  }
  return tl.steps;
}

// ---------------------------------------------------------------------
// 2. SAVEPOINT — partial rollback
// ---------------------------------------------------------------------
async function savepoint() {
  const pool = newPool(1);
  const tl = new Timeline();
  const c = await pool.connect();
  try {
    await c.query('DELETE FROM lab_bookings');
    await tl.run(c, 'T1', 'BEGIN');
    await tl.run(c, 'T1', `INSERT INTO lab_bookings (slot_id, booked_by) VALUES (1, 'Shreya')`);
    await tl.run(c, 'T1', 'SAVEPOINT after_shreya');
    await tl.run(c, 'T1', `INSERT INTO lab_bookings (slot_id, booked_by) VALUES (1, 'Diya')`);
    await tl.run(c, 'T1', `INSERT INTO lab_bookings (slot_id, booked_by) VALUES (1, 'Rohan')`);
    await tl.run(c, 'T1', 'ROLLBACK TO SAVEPOINT after_shreya', null, 'undo only Diya & Rohan');
    await tl.run(c, 'T1', 'COMMIT');
    await tl.run(c, '—', 'SELECT booked_by FROM lab_bookings', null, 'only Shreya survives');
  } finally {
    await c.query('DELETE FROM lab_bookings').catch(() => {});
    c.release(); await pool.end();
  }
  return tl.steps;
}

// ---------------------------------------------------------------------
// 3. RACE CONDITION vs LOCK-BASED CONCURRENCY CONTROL
//    12 students try to book a 5-seat slot at the same moment.
// ---------------------------------------------------------------------
async function race({ withLock }) {
  const N = 12;
  const pool = newPool(N);
  const tl = new Timeline();
  const setup = await pool.connect();
  await setup.query('DELETE FROM lab_bookings');
  await setup.query(`INSERT INTO lab_seats VALUES (1, 'Mock Interview Slot – 10 AM', 5) ON CONFLICT (slot_id) DO UPDATE SET capacity = 5`);
  setup.release();
  tl.add('—', withLock ? 'Strategy: SELECT … FOR UPDATE on the slot row, then count & insert'
                       : 'Strategy: count free seats, then insert (no lock)', `capacity = 5, ${N} concurrent sessions`);

  const attempt = async (i) => {
    const c = await pool.connect();
    const who = `S${String(i + 1).padStart(2, '0')}`;
    try {
      await c.query('BEGIN');
      if (withLock) await c.query('SELECT capacity FROM lab_seats WHERE slot_id = 1 FOR UPDATE');
      const { rows } = await c.query('SELECT count(*)::int AS taken FROM lab_bookings WHERE slot_id = 1');
      await c.query('SELECT pg_sleep(0.05)');            // "think time" that widens the race window
      if (rows[0].taken < 5) {
        await c.query('INSERT INTO lab_bookings (slot_id, booked_by) VALUES (1, $1)', [who]);
        await c.query('COMMIT');
        tl.add(who, 'count → ' + rows[0].taken + ' taken; INSERT; COMMIT', 'booked');
      } else {
        await c.query('ROLLBACK');
        tl.add(who, 'count → ' + rows[0].taken + ' taken; ROLLBACK', 'full');
      }
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      tl.add(who, 'error', e.message);
    } finally { c.release(); }
  };
  await Promise.all(Array.from({ length: N }, (_, i) => attempt(i)));

  const c = await pool.connect();
  const { rows } = await c.query('SELECT count(*)::int AS booked FROM lab_bookings WHERE slot_id = 1');
  await c.query('DELETE FROM lab_bookings');
  c.release(); await pool.end();
  tl.add('—', 'SELECT count(*) FROM lab_bookings', `${rows[0].booked} bookings for 5 seats`,
    rows[0].booked > 5 ? '❌ OVERBOOKED — lost update / inconsistent read' : '✅ exactly 5: the row lock serialised the critical section');
  return tl.steps;
}

// ---------------------------------------------------------------------
// 4. DEADLOCK — detection & resolution by the DBMS
// ---------------------------------------------------------------------
async function deadlock() {
  const pool = newPool(3);
  const tl = new Timeline();
  const [t1, t2] = [await pool.connect(), await pool.connect()];
  try {
    await resetAccounts(t1);
    await tl.run(t1, 'T1', 'BEGIN');
    await tl.run(t2, 'T2', 'BEGIN');
    await tl.run(t1, 'T1', 'UPDATE lab_accounts SET balance = balance - 100 WHERE account_no = 101', null, 'T1 locks row 101');
    await tl.run(t2, 'T2', 'UPDATE lab_accounts SET balance = balance - 100 WHERE account_no = 102', null, 'T2 locks row 102');
    tl.add('T1', 'UPDATE … WHERE account_no = 102', '⏳ blocked: row 102 is locked by T2');
    const p1 = tl.run(t1, 'T1', 'UPDATE lab_accounts SET balance = balance + 100 WHERE account_no = 102', null, 'statement finished');
    await new Promise((r) => setTimeout(r, 150));
    tl.add('T2', 'UPDATE … WHERE account_no = 101', '⏳ blocked: row 101 is locked by T1');
    const p2 = tl.run(t2, 'T2', 'UPDATE lab_accounts SET balance = balance + 100 WHERE account_no = 101', null, 'statement finished');
    const [r1, r2] = await Promise.allSettled([p1, p2]);
    const victim = r1.status === 'rejected' ? 'T1' : 'T2';
    const survivor = victim === 'T1' ? t2 : t1;
    const loser = victim === 'T1' ? t1 : t2;
    tl.add('DBMS', 'wait-for graph: T1 → T2 → T1 (cycle)', 'deadlock');
    tl.add('DBMS', `deadlock detected after deadlock_timeout; ${victim} chosen as victim`, 'ERROR 40P01', 'victim is rolled back, the other proceeds');
    await tl.run(loser, victim, 'ROLLBACK');
    await tl.run(survivor, victim === 'T1' ? 'T2' : 'T1', 'COMMIT');
    tl.add('—', 'Final balances', await balances(t1), 'the API retries the victim transaction automatically (see db/pg.js)');
  } finally {
    await t1.query('ROLLBACK').catch(() => {}); await t2.query('ROLLBACK').catch(() => {});
    t1.release(); t2.release(); await pool.end();
  }
  return tl.steps;
}

// ---------------------------------------------------------------------
// 5. ISOLATION LEVELS — non-repeatable read
// ---------------------------------------------------------------------
async function isolation() {
  const pool = newPool(2);
  const tl = new Timeline();
  const [t1, t2] = [await pool.connect(), await pool.connect()];
  try {
    for (const level of ['READ COMMITTED', 'REPEATABLE READ']) {
      await resetAccounts(t1);
      tl.add('—', `---- ${level} ----`, '');
      await tl.run(t1, 'T1', `BEGIN ISOLATION LEVEL ${level}`);
      await tl.run(t1, 'T1', 'SELECT balance FROM lab_accounts WHERE account_no = 101', null, 'first read');
      await tl.run(t2, 'T2', 'UPDATE lab_accounts SET balance = 1 WHERE account_no = 101', null, 'T2 auto-commits a change');
      await tl.run(t1, 'T1', 'SELECT balance FROM lab_accounts WHERE account_no = 101', null,
        level === 'READ COMMITTED' ? 'different value → non-repeatable read' : 'same value → T1 reads its snapshot');
      await tl.run(t1, 'T1', 'COMMIT');
    }
    await resetAccounts(t1);
  } finally {
    await t1.query('ROLLBACK').catch(() => {});
    t1.release(); t2.release(); await pool.end();
  }
  return tl.steps;
}

// ---------------------------------------------------------------------
// 6. SERIALIZABILITY — write skew (REPEATABLE READ vs SERIALIZABLE)
//    Rule: the two funds together must keep at least 30000.
// ---------------------------------------------------------------------
async function serializable() {
  const pool = newPool(2);
  const tl = new Timeline();
  const [t1, t2] = [await pool.connect(), await pool.connect()];
  try {
    for (const level of ['REPEATABLE READ', 'SERIALIZABLE']) {
      await resetAccounts(t1, 30000, 30000);
      tl.add('—', `---- ${level} ---- rule: total must stay ≥ 30000`, await balances(t1));
      await tl.run(t1, 'T1', `BEGIN ISOLATION LEVEL ${level}`);
      await tl.run(t2, 'T2', `BEGIN ISOLATION LEVEL ${level}`);
      await tl.run(t1, 'T1', 'SELECT sum(balance) AS total FROM lab_accounts', null, 'T1: 60000 - 20000 ≥ 30000, OK to withdraw');
      await tl.run(t2, 'T2', 'SELECT sum(balance) AS total FROM lab_accounts', null, 'T2 makes the same check');
      await tl.run(t1, 'T1', 'UPDATE lab_accounts SET balance = balance - 20000 WHERE account_no = 101');
      let t2failed = false;
      try {
        await tl.run(t2, 'T2', 'UPDATE lab_accounts SET balance = balance - 20000 WHERE account_no = 102');
      } catch { t2failed = true; }
      await tl.run(t1, 'T1', 'COMMIT');
      if (t2failed) {
        await tl.run(t2, 'T2', 'ROLLBACK');
      } else {
        try {
          await tl.run(t2, 'T2', 'COMMIT', null, level === 'SERIALIZABLE' ? 'no serial order explains both reads' : '');
        } catch { await t2.query('ROLLBACK').catch(() => {}); }
      }
      const b = await balances(t1);
      const total = b.reduce((s, r) => s + Number(r.balance), 0);
      tl.add('—', 'Final', b, total < 30000 ? `❌ total ${total}: write skew — schedule was NOT serializable`
                                             : `✅ total ${total}: T2 aborted with 40001, the app retries it`);
    }
    await resetAccounts(t1);
  } finally {
    await t1.query('ROLLBACK').catch(() => {}); await t2.query('ROLLBACK').catch(() => {});
    t1.release(); t2.release(); await pool.end();
  }
  return tl.steps;
}

const demos = [
  { id: 'atomicity', title: 'Atomicity & consistency', subtitle: 'Bank transfer: crash, commit, constraint failure', run: atomicity,
    concept: 'A transaction is all-or-nothing. ROLLBACK undoes partial work; a violated CHECK aborts the whole transaction, so the database moves from one consistent state to another.' },
  { id: 'savepoint', title: 'Savepoints', subtitle: 'Partial rollback inside one transaction', run: savepoint,
    concept: 'SAVEPOINT marks a point inside a transaction. ROLLBACK TO SAVEPOINT undoes only the work after it; COMMIT still applies everything before it.' },
  { id: 'race-nolock', title: 'Race condition (no lock)', subtitle: '12 sessions, 5 seats, check-then-insert', run: () => race({ withLock: false }),
    concept: 'Concurrent transactions read the same "4 seats taken" and all insert — an inconsistent/lost-update anomaly under READ COMMITTED.' },
  { id: 'race-lock', title: 'Lock-based concurrency', subtitle: 'Same race with SELECT … FOR UPDATE', run: () => race({ withLock: true }),
    concept: 'An exclusive row lock (strict two-phase locking: held until COMMIT) serialises the critical section. The training-enrollment trigger in this project uses exactly this.' },
  { id: 'deadlock', title: 'Deadlock handling', subtitle: 'T1 → 101 → 102, T2 → 102 → 101', run: deadlock,
    concept: 'Two transactions wait for each other (cycle in the wait-for graph). PostgreSQL detects it after deadlock_timeout and aborts one victim (40P01).' },
  { id: 'isolation', title: 'Isolation levels', subtitle: 'Non-repeatable read: READ COMMITTED vs REPEATABLE READ', run: isolation,
    concept: 'READ COMMITTED takes a new snapshot per statement; REPEATABLE READ keeps one snapshot for the whole transaction (MVCC), so repeated reads match.' },
  { id: 'serializable', title: 'Serializability', subtitle: 'Write skew: REPEATABLE READ vs SERIALIZABLE', run: serializable,
    concept: 'Each transaction alone keeps the rule, but together they break it. SERIALIZABLE (SSI) detects that the schedule is not conflict-serializable and aborts one (40001).' },
];

module.exports = { demos };
