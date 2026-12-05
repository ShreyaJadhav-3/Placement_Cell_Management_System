// TnP (ADMIN) only: dashboard, account verification, student records, policy, audit
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { query, tx } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { HttpError, parse, int } = require('../utils/http');
const { logActivity } = require('../utils/activity');
const { getDb } = require('../db/mongo');

router.use(requireRole('ADMIN'));

// ---------------- dashboard ----------------
router.get('/dashboard', async (req, res) => {
  const batch = req.query.batch ? int(req.query.batch, 'batch') : null;
  const b = batch ?? (await query(`SELECT max(batch_year) AS b FROM students`)).rows[0].b;

  const [kpi, dept, monthly, companies, pending, upcoming, ctcBands] = await Promise.all([
    query(`SELECT count(*)                                                         AS students,
                  count(*) FILTER (WHERE s.placement_status = 'PLACED')           AS placed,
                  round(100.0 * count(*) FILTER (WHERE s.placement_status = 'PLACED') / NULLIF(count(*),0), 1) AS placement_pct,
                  (SELECT count(*) FROM offers o JOIN applications a USING (application_id) JOIN students x USING (student_id)
                    WHERE x.batch_year = $1 AND o.status <> 'REVOKED')            AS offers,
                  (SELECT max(o.ctc_lpa) FROM offers o JOIN applications a USING (application_id) JOIN students x USING (student_id)
                    WHERE x.batch_year = $1 AND o.status <> 'REVOKED')            AS highest_ctc,
                  (SELECT round(avg(o.ctc_lpa), 2) FROM offers o JOIN applications a USING (application_id) JOIN students x USING (student_id)
                    WHERE x.batch_year = $1 AND o.status = 'ACCEPTED')            AS avg_ctc,
                  (SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY o.ctc_lpa)::numeric, 2)
                     FROM offers o JOIN applications a USING (application_id) JOIN students x USING (student_id)
                    WHERE x.batch_year = $1 AND o.status = 'ACCEPTED')            AS median_ctc,
                  (SELECT count(*) FROM placement_drives WHERE eligible_batch = $1 AND status = 'OPEN') AS open_drives,
                  (SELECT count(DISTINCT company_id) FROM placement_drives WHERE eligible_batch = $1 AND status <> 'DRAFT') AS recruiters
             FROM students s WHERE s.batch_year = $1`, [b]),
    query(`SELECT dept_code, total_students, placed, placement_pct, avg_ctc, max_ctc
             FROM v_dept_placement_stats WHERE batch_year = $1 ORDER BY placement_pct DESC NULLS LAST`, [b]),
    query(`SELECT to_char(date_trunc('month', o.offer_date), 'Mon YY') AS month,
                  count(*) AS offers, date_trunc('month', o.offer_date) AS m
             FROM offers o JOIN applications a USING (application_id) JOIN students s USING (student_id)
            WHERE s.batch_year = $1 AND o.status <> 'REVOKED'
            GROUP BY 1, 3 ORDER BY 3`, [b]),
    query(`SELECT c.company_name, count(*) AS offers, max(o.ctc_lpa) AS ctc
             FROM offers o JOIN applications a USING (application_id) JOIN placement_drives d USING (drive_id)
             JOIN companies c USING (company_id)
            WHERE d.eligible_batch = $1 AND o.status <> 'REVOKED'
            GROUP BY c.company_name ORDER BY offers DESC LIMIT 8`, [b]),
    query(`SELECT role, count(*) AS n FROM users WHERE status = 'PENDING' GROUP BY role`),
    query(`SELECT d.drive_id, c.company_name, d.job_title, d.apply_deadline, d.drive_date, d.status,
                  (SELECT count(*) FROM applications a WHERE a.drive_id = d.drive_id) AS applicants
             FROM placement_drives d JOIN companies c USING (company_id)
            WHERE d.status IN ('OPEN', 'CLOSED') ORDER BY d.apply_deadline LIMIT 6`),
    query(`SELECT CASE width_bucket(o.ctc_lpa, ARRAY[0, 5, 10, 20, 30]::numeric[])
                    WHEN 1 THEN '< 5 LPA' WHEN 2 THEN '5–10 LPA' WHEN 3 THEN '10–20 LPA'
                    WHEN 4 THEN '20–30 LPA' ELSE '30+ LPA' END AS band,
                  width_bucket(o.ctc_lpa, ARRAY[0, 5, 10, 20, 30]::numeric[]) AS k, count(*) AS offers
             FROM offers o JOIN applications a USING (application_id) JOIN students s USING (student_id)
            WHERE s.batch_year = $1 AND o.status = 'ACCEPTED'
            GROUP BY 1, 2 ORDER BY 2`, [b]),
  ]);

  res.json({
    batch: b,
    kpi: kpi.rows[0],
    departments: dept.rows,
    monthly: monthly.rows.map(({ month, offers }) => ({ month, offers })),
    companies: companies.rows,
    ctcBands: ctcBands.rows.map(({ band, offers }) => ({ band, offers })),
    pending: Object.fromEntries(pending.rows.map((r) => [r.role, r.n])),
    upcoming: upcoming.rows,
  });
});

router.get('/batches', async (_req, res) => {
  const { rows } = await query('SELECT DISTINCT batch_year FROM students ORDER BY 1 DESC');
  res.json(rows.map((r) => r.batch_year));
});

// ---------------- account verification ----------------
router.get('/accounts/pending', async (_req, res) => {
  const { rows } = await query(`
      SELECT u.user_id, u.email, u.role, u.created_at,
             COALESCE(fn_full_name(s.first_name, s.middle_name, s.last_name), al.full_name) AS full_name,
             s.roll_no, s.cgpa, s.batch_year, s.active_backlogs,
             d.dept_code, al.passout_year, al.current_company, al.designation
        FROM users u
        LEFT JOIN students s  ON s.student_id = u.user_id
        LEFT JOIN alumni al   ON al.alumni_id = u.user_id
        LEFT JOIN departments d ON d.dept_id = COALESCE(s.dept_id, al.dept_id)
       WHERE u.status = 'PENDING'
       ORDER BY u.created_at`);
  res.json(rows);
});

router.patch('/accounts/:id/status', async (req, res) => {
  const id = int(req.params.id);
  const { status } = parse(z.object({ status: z.enum(['ACTIVE', 'BLOCKED', 'PENDING']) }), req.body);
  if (id === req.user.id) throw new HttpError(400, 'You cannot change your own account status');
  const row = await tx(async (c) => {
    const { rows } = await c.query('UPDATE users SET status = $1 WHERE user_id = $2 RETURNING user_id, email, role, status', [status, id]);
    return rows[0];
  }, { userId: req.user.id });
  if (!row) throw new HttpError(404, 'User not found');
  logActivity(req.user, `ACCOUNT_${status}`, 'user', id, { email: row.email });
  res.json(row);
});

// TnP can add another TnP staff account (no public admin sign-up)
router.post('/admins', async (req, res) => {
  const d = parse(z.object({
    email: z.string().trim().toLowerCase().email(), password: z.string().min(8),
    full_name: z.string().trim().min(2), designation: z.string().trim().min(2).default('Placement Coordinator'),
    phone: z.string().regex(/^[6-9]\d{9}$/).optional(),
  }), req.body);
  const hash = await bcrypt.hash(d.password, 10);
  const id = await tx(async (c) => {
    const { rows } = await c.query(`INSERT INTO users (email, password_hash, role, status) VALUES ($1,$2,'ADMIN','ACTIVE') RETURNING user_id`, [d.email, hash]);
    await c.query('INSERT INTO admins (admin_id, full_name, designation, phone) VALUES ($1,$2,$3,$4)', [rows[0].user_id, d.full_name, d.designation, d.phone || null]);
    return rows[0].user_id;
  }, { userId: req.user.id });
  res.status(201).json({ user_id: id });
});

// ---------------- students ----------------
const listSchema = z.object({
  q: z.string().trim().optional(),
  dept: z.coerce.number().int().optional(),
  batch: z.coerce.number().int().optional(),
  status: z.enum(['PLACED', 'UNPLACED', 'OPTED_OUT']).optional(),
  account: z.enum(['ACTIVE', 'PENDING', 'BLOCKED']).optional(),
  minCgpa: z.coerce.number().optional(),
  sort: z.enum(['name', 'cgpa', 'roll', 'offers']).default('roll'),
  dir: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

router.get('/students', async (req, res) => {
  const f = parse(listSchema, req.query);
  // Dynamic WHERE built from whitelisted pieces; values always go through $n params.
  const where = [];
  const p = [];
  const add = (sql, v) => { p.push(v); where.push(sql.replace('?', `$${p.length}`)); };
  if (f.q) add(`(full_name ILIKE ? OR roll_no ILIKE $${p.length + 1} OR email ILIKE $${p.length + 1})`, `%${f.q}%`);
  if (f.dept) add('dept_id = ?', f.dept);
  if (f.batch) add('batch_year = ?', f.batch);
  if (f.status) add('placement_status = ?', f.status);
  if (f.account) add('account_status = ?', f.account);
  if (f.minCgpa != null) add('cgpa >= ?', f.minCgpa);
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const order = { name: 'full_name', cgpa: 'cgpa', roll: 'roll_no', offers: 'offers_received' }[f.sort];

  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await query(
    `SELECT student_id, roll_no, full_name, email, account_status, dept_code, batch_year, cgpa,
            active_backlogs, placement_status, total_applications, offers_received, best_ctc,
            count(*) OVER () AS total_count                       -- window fn: total rows before LIMIT
       FROM v_student_details ${whereSql}
      ORDER BY ${order} ${f.dir.toUpperCase()} NULLS LAST, roll_no
      LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json({ rows: rows.map(({ total_count, ...r }) => r), total: rows[0]?.total_count || 0, page: f.page, pageSize: f.pageSize });
});

router.get('/students/:id', async (req, res) => {
  const id = int(req.params.id);
  const [s, apps, trainings, skills] = await Promise.all([
    query('SELECT * FROM v_student_details WHERE student_id = $1', [id]),
    query(`SELECT a.application_id, a.status, a.applied_at, a.current_round, d.drive_id, d.job_title, d.ctc_lpa,
                  c.company_name, o.offer_id, o.status AS offer_status
             FROM applications a JOIN placement_drives d USING (drive_id) JOIN companies c USING (company_id)
             LEFT JOIN offers o USING (application_id)
            WHERE a.student_id = $1 ORDER BY a.applied_at DESC`, [id]),
    query(`SELECT t.title, t.training_type, e.sessions_attended, t.total_sessions, e.final_score, e.certified
             FROM training_enrollments e JOIN training_programs t USING (training_id) WHERE e.student_id = $1`, [id]),
    query(`SELECT k.skill_name, k.category, ss.proficiency FROM student_skills ss JOIN skills k USING (skill_id)
            WHERE ss.student_id = $1 ORDER BY ss.proficiency DESC`, [id]),
  ]);
  if (!s.rows[0]) throw new HttpError(404, 'Student not found');
  res.json({ ...s.rows[0], applications: apps.rows, trainings: trainings.rows, skill_list: skills.rows });
});

// Academic record can be changed ONLY by TnP (students cannot edit their own CGPA)
router.patch('/students/:id', async (req, res) => {
  const id = int(req.params.id);
  const d = parse(z.object({
    cgpa: z.coerce.number().min(0).max(10).optional(),
    active_backlogs: z.coerce.number().int().min(0).optional(),
    tenth_percent: z.coerce.number().min(0).max(100).optional(),
    twelfth_percent: z.coerce.number().min(0).max(100).nullable().optional(),
    diploma_percent: z.coerce.number().min(0).max(100).nullable().optional(),
    batch_year: z.coerce.number().int().optional(),
    dept_id: z.coerce.number().int().optional(),
    placement_status: z.enum(['UNPLACED', 'OPTED_OUT']).optional(),   // PLACED is set only by trigger
  }), req.body);
  const keys = Object.keys(d);
  if (!keys.length) throw new HttpError(400, 'Nothing to update');
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');   // keys are whitelisted by zod
  const row = await tx(async (c) => {
    const { rows } = await c.query(`UPDATE students SET ${sets} WHERE student_id = $1 RETURNING *`, [id, ...keys.map((k) => d[k])]);
    return rows[0];
  }, { userId: req.user.id });
  if (!row) throw new HttpError(404, 'Student not found');
  logActivity(req.user, 'STUDENT_UPDATED', 'student', id, d);
  res.json(row);
});

// ---------------- alumni ----------------
router.get('/alumni', async (_req, res) => {
  const { rows } = await query('SELECT * FROM v_alumni_directory ORDER BY passout_year DESC, full_name');
  res.json(rows);
});

// ---------------- placement policy (enterprise constraint parameters) ----------------
router.get('/policy', async (_req, res) => {
  res.json((await query('SELECT * FROM placement_policy WHERE policy_id = 1')).rows[0]);
});

router.put('/policy', async (req, res) => {
  const d = parse(z.object({
    dream_ctc_lpa: z.coerce.number().min(0),
    upgrade_factor: z.coerce.number().min(1).max(5),
    max_active_apps: z.coerce.number().int().min(1).max(100),
    academic_year: z.string().regex(/^\d{4}-\d{2}$/),
  }), req.body);
  const { rows } = await query(
    `UPDATE placement_policy SET dream_ctc_lpa=$1, upgrade_factor=$2, max_active_apps=$3, academic_year=$4
      WHERE policy_id = 1 RETURNING *`, [d.dream_ctc_lpa, d.upgrade_factor, d.max_active_apps, d.academic_year]);
  logActivity(req.user, 'POLICY_UPDATED', 'policy', 1, d);
  res.json(rows[0]);
});

// ---------------- activity feed (MongoDB) ----------------
router.get('/activity', async (_req, res) => {
  const db = getDb();
  if (!db) return res.json([]);
  const rows = await db.collection('activity_logs').find({}, { projection: { _id: 0 } })
    .sort({ at: -1 }).limit(25).toArray();
  res.json(rows);
});

module.exports = router;
