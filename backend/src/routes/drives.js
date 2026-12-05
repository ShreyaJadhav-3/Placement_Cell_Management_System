// Placement drives: TnP creates & runs them, students view & apply
const router = require('express').Router();
const { z } = require('zod');
const { query, tx, pool } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { HttpError, parse, int } = require('../utils/http');
const { logActivity } = require('../utils/activity');

const roundSchema = z.object({
  round_type: z.enum(['APTITUDE', 'CODING', 'GROUP_DISCUSSION', 'TECHNICAL', 'HR']),
  round_name: z.string().trim().min(2).max(60),
  scheduled_at: z.string().optional().nullable().or(z.literal('')),
  venue: z.string().trim().max(100).optional().nullable().or(z.literal('')),
});

const driveSchema = z.object({
  company_id: z.coerce.number().int().positive(),
  job_title: z.string().trim().min(2).max(80),
  job_type: z.enum(['FULL_TIME', 'INTERNSHIP', 'INTERNSHIP_PPO']),
  job_description: z.string().trim().max(5000).optional().or(z.literal('')),
  location: z.string().trim().min(2).max(60),
  ctc_lpa: z.coerce.number().min(0).max(9999),
  stipend_monthly: z.coerce.number().int().min(0).nullable().optional(),
  min_cgpa: z.coerce.number().min(0).max(10).default(0),
  max_backlogs: z.coerce.number().int().min(0).default(0),
  min_tenth: z.coerce.number().min(0).max(100).default(0),
  min_twelfth: z.coerce.number().min(0).max(100).default(0),
  eligible_batch: z.coerce.number().int().min(2000).max(2100),
  openings: z.coerce.number().int().min(1).default(1),
  apply_deadline: z.string().min(10),
  drive_date: z.string().optional().nullable().or(z.literal('')),
  status: z.enum(['DRAFT', 'OPEN']).default('DRAFT'),
  dept_ids: z.array(z.coerce.number().int().positive()).default([]),
  rounds: z.array(roundSchema).min(1, 'Add at least one round').max(10),
});

// ------------------------------------------------------------------
// STUDENT: open drives with eligibility verdict (table-valued function)
// ------------------------------------------------------------------
router.get('/eligible', requireRole('STUDENT'), async (req, res) => {
  const { rows } = await query('SELECT * FROM fn_eligible_drives($1)', [req.user.id]);
  res.json(rows);
});

router.post('/:id/apply', requireRole('STUDENT'), async (req, res) => {
  const driveId = int(req.params.id);
  // The BEFORE INSERT trigger runs fn_check_eligibility(); the UNIQUE
  // constraint stops double applications even under concurrent clicks.
  const app = await tx(async (c) => (await c.query(
    'INSERT INTO applications (student_id, drive_id) VALUES ($1, $2) RETURNING *', [req.user.id, driveId])).rows[0],
  { userId: req.user.id });
  logActivity(req.user, 'APPLIED', 'drive', driveId, { application_id: app.application_id });
  res.status(201).json(app);
});

// ------------------------------------------------------------------
// ADMIN
// ------------------------------------------------------------------
router.get('/', requireRole('ADMIN'), async (req, res) => {
  const { status, batch } = parse(z.object({
    status: z.enum(['DRAFT', 'OPEN', 'CLOSED', 'COMPLETED']).optional(),
    batch: z.coerce.number().int().optional(),
  }), req.query);
  const { rows } = await query(
    `SELECT * FROM v_drive_summary
      WHERE ($1::drive_status_t IS NULL OR status = $1) AND ($2::int IS NULL OR eligible_batch = $2)
      ORDER BY CASE status WHEN 'OPEN' THEN 1 WHEN 'CLOSED' THEN 2 WHEN 'DRAFT' THEN 3 ELSE 4 END,
               apply_deadline DESC`, [status || null, batch || null]);
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const id = int(req.params.id);
  const { rows } = await query(
    `SELECT d.*, c.company_name, c.industry, c.website, c.hq_city, c.description AS company_description,
            COALESCE((SELECT json_agg(json_build_object('dept_id', dp.dept_id, 'dept_code', dp.dept_code) ORDER BY dp.dept_code)
                        FROM drive_eligible_departments e JOIN departments dp USING (dept_id)
                       WHERE e.drive_id = d.drive_id), '[]') AS departments,
            COALESCE((SELECT json_agg(r ORDER BY r.round_no) FROM drive_rounds r WHERE r.drive_id = d.drive_id), '[]') AS rounds
       FROM placement_drives d JOIN companies c USING (company_id)
      WHERE d.drive_id = $1`, [id]);
  const drive = rows[0];
  if (!drive || (req.user.role !== 'ADMIN' && drive.status === 'DRAFT')) throw new HttpError(404, 'Drive not found');
  if (req.user.role === 'ADMIN') {
    drive.funnel = (await query('SELECT * FROM fn_drive_funnel($1)', [id])).rows;
  } else if (req.user.role === 'STUDENT') {
    const r = await query(
      `SELECT fn_check_eligibility($1, $2) AS reason,
              (SELECT row_to_json(a) FROM applications a WHERE a.student_id = $1 AND a.drive_id = $2) AS application`,
      [req.user.id, id]);
    drive.eligibility_reason = r.rows[0].reason;
    drive.my_application = r.rows[0].application;
  }
  res.json(drive);
});

router.post('/', requireRole('ADMIN'), async (req, res) => {
  const d = parse(driveSchema, req.body);
  const drive = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO placement_drives (company_id, job_title, job_type, job_description, location, ctc_lpa, stipend_monthly,
              min_cgpa, max_backlogs, min_tenth, min_twelfth, eligible_batch, openings, apply_deadline, drive_date, status, created_by)
       VALUES ($1,$2,$3,NULLIF($4,''),$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,NULLIF($15,'')::date,$16,$17) RETURNING *`,
      [d.company_id, d.job_title, d.job_type, d.job_description || '', d.location, d.ctc_lpa, d.stipend_monthly ?? null,
       d.min_cgpa, d.max_backlogs, d.min_tenth, d.min_twelfth, d.eligible_batch, d.openings, d.apply_deadline,
       d.drive_date || '', d.status, req.user.id]);
    const driveId = rows[0].drive_id;
    if (d.dept_ids.length) {
      // set-based insert from an array parameter
      await c.query('INSERT INTO drive_eligible_departments (drive_id, dept_id) SELECT $1, unnest($2::smallint[])', [driveId, d.dept_ids]);
    }
    for (const [i, r] of d.rounds.entries()) {
      await c.query(
        `INSERT INTO drive_rounds (drive_id, round_no, round_type, round_name, scheduled_at, venue)
         VALUES ($1,$2,$3,$4,NULLIF($5,'')::timestamptz,NULLIF($6,''))`,
        [driveId, i + 1, r.round_type, r.round_name, r.scheduled_at || '', r.venue || '']);
    }
    return rows[0];
  }, { userId: req.user.id });
  logActivity(req.user, 'DRIVE_CREATED', 'drive', drive.drive_id, { title: drive.job_title });
  res.status(201).json(drive);
});

router.put('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = int(req.params.id);
  const d = parse(driveSchema.omit({ status: true }), req.body);
  const drive = await tx(async (c) => {
    const { rows } = await c.query(
      `UPDATE placement_drives SET company_id=$2, job_title=$3, job_type=$4, job_description=NULLIF($5,''), location=$6,
              ctc_lpa=$7, stipend_monthly=$8, min_cgpa=$9, max_backlogs=$10, min_tenth=$11, min_twelfth=$12,
              eligible_batch=$13, openings=$14, apply_deadline=$15, drive_date=NULLIF($16,'')::date
        WHERE drive_id = $1 RETURNING *`,
      [id, d.company_id, d.job_title, d.job_type, d.job_description || '', d.location, d.ctc_lpa, d.stipend_monthly ?? null,
       d.min_cgpa, d.max_backlogs, d.min_tenth, d.min_twelfth, d.eligible_batch, d.openings, d.apply_deadline, d.drive_date || '']);
    if (!rows[0]) throw new HttpError(404, 'Drive not found');
    await c.query('DELETE FROM drive_eligible_departments WHERE drive_id = $1', [id]);
    if (d.dept_ids.length) await c.query('INSERT INTO drive_eligible_departments SELECT $1, unnest($2::smallint[])', [id, d.dept_ids]);

    const evaluated = await c.query(
      'SELECT 1 FROM round_results rr JOIN applications a USING (application_id) WHERE a.drive_id = $1 LIMIT 1', [id]);
    if (!evaluated.rowCount) {               // rounds can be redefined only before evaluation starts
      await c.query('DELETE FROM drive_rounds WHERE drive_id = $1', [id]);
      for (const [i, r] of d.rounds.entries()) {
        await c.query(
          `INSERT INTO drive_rounds (drive_id, round_no, round_type, round_name, scheduled_at, venue)
           VALUES ($1,$2,$3,$4,NULLIF($5,'')::timestamptz,NULLIF($6,''))`,
          [id, i + 1, r.round_type, r.round_name, r.scheduled_at || '', r.venue || '']);
      }
    }
    return rows[0];
  }, { userId: req.user.id });
  res.json(drive);
});

// Allowed state transitions (a tiny state machine)
const transitions = { DRAFT: ['OPEN'], OPEN: ['CLOSED', 'DRAFT'], CLOSED: ['OPEN', 'COMPLETED'], COMPLETED: [] };

router.patch('/:id/status', requireRole('ADMIN'), async (req, res) => {
  const id = int(req.params.id);
  const { status } = parse(z.object({ status: z.enum(['DRAFT', 'OPEN', 'CLOSED', 'COMPLETED']) }), req.body);
  const result = await tx(async (c) => {
    const cur = (await c.query('SELECT status FROM placement_drives WHERE drive_id = $1 FOR UPDATE', [id])).rows[0];
    if (!cur) throw new HttpError(404, 'Drive not found');
    if (!transitions[cur.status].includes(status)) throw new HttpError(400, `Cannot move a ${cur.status} drive to ${status}`);
    if (status === 'COMPLETED') {
      // procedure: reject everyone still in the pipeline and mark COMPLETED
      const r = await c.query('CALL sp_finalize_drive($1, NULL)', [id]);
      return { status, rejected: r.rows[0].rejected };
    }
    await c.query('UPDATE placement_drives SET status = $2 WHERE drive_id = $1', [id, status]);
    return { status };
  }, { userId: req.user.id });
  logActivity(req.user, `DRIVE_${status}`, 'drive', id);
  res.json(result);
});

// Procedure with its own COMMIT: must be CALLed outside an explicit transaction
router.post('/close-expired', requireRole('ADMIN'), async (_req, res) => {
  const { rows } = await pool.query('CALL sp_close_expired_drives(NULL)');
  res.json({ closed: rows[0].closed_count });
});

router.delete('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = int(req.params.id);
  const r = await tx((c) => c.query(`DELETE FROM placement_drives WHERE drive_id = $1 AND status = 'DRAFT'`, [id]), { userId: req.user.id });
  if (!r.rowCount) throw new HttpError(400, 'Only DRAFT drives can be deleted');
  res.status(204).end();
});

// ---------------- applicants & round evaluation ----------------
router.get('/:id/applicants', requireRole('ADMIN'), async (req, res) => {
  const id = int(req.params.id);
  const { rows } = await query(
    `SELECT a.application_id, a.status, a.current_round, a.applied_at,
            s.student_id, s.roll_no, fn_full_name(s.first_name, s.middle_name, s.last_name) AS full_name,
            dp.dept_code, s.cgpa, s.active_backlogs, s.placement_status, s.resume_url, u.email,
            COALESCE(json_object_agg(rr.round_no, json_build_object('result', rr.result, 'score', rr.score))
                     FILTER (WHERE rr.round_no IS NOT NULL), '{}') AS rounds,
            o.offer_id, o.status AS offer_status
       FROM applications a
       JOIN students s     USING (student_id)
       JOIN users u        ON u.user_id = s.student_id
       JOIN departments dp ON dp.dept_id = s.dept_id
       LEFT JOIN round_results rr ON rr.application_id = a.application_id
       LEFT JOIN offers o  ON o.application_id = a.application_id
      WHERE a.drive_id = $1
      GROUP BY a.application_id, s.student_id, dp.dept_code, u.email, o.offer_id
      ORDER BY a.status, s.cgpa DESC`, [id]);
  res.json(rows);
});

router.post('/:id/shortlist', requireRole('ADMIN'), async (req, res) => {
  const id = int(req.params.id);
  const { application_ids, status } = parse(z.object({
    application_ids: z.array(z.number().int().positive()).min(1),
    status: z.enum(['SHORTLISTED', 'REJECTED']),
  }), req.body);
  const r = await tx((c) => c.query(
    `UPDATE applications SET status = $3
      WHERE drive_id = $1 AND application_id = ANY($2::int[]) AND status = 'APPLIED'`,
    [id, application_ids, status]), { userId: req.user.id });
  res.json({ updated: r.rowCount });
});

// Enter results of one round for many candidates — ALL OR NOTHING (atomicity).
// If any row violates a trigger rule (e.g. candidate did not clear the previous
// round) the whole batch is rolled back and the error names the candidate.
router.post('/:id/rounds/:no/results', requireRole('ADMIN'), async (req, res) => {
  const id = int(req.params.id);
  const roundNo = int(req.params.no, 'round');
  const { results } = parse(z.object({
    results: z.array(z.object({
      application_id: z.number().int().positive(),
      result: z.enum(['PASSED', 'FAILED', 'ABSENT', 'PENDING']),
      score: z.coerce.number().min(0).max(100).nullable().optional(),
      remarks: z.string().max(200).optional().nullable(),
    })).min(1),
  }), req.body);

  if (new Set(results.map((r) => r.application_id)).size !== results.length) {
    throw new HttpError(400, 'Each application can appear only once per round');
  }
  const summary = await tx(async (c) => {
    const appIds = (await c.query('SELECT application_id FROM applications WHERE drive_id = $1', [id])).rows.map((r) => r.application_id);
    for (const r of results) {
      if (!appIds.includes(r.application_id)) throw new HttpError(400, `Application ${r.application_id} is not part of this drive`);
      await c.query('SAVEPOINT row_sp');
      try {
        await c.query(
          `INSERT INTO round_results (application_id, round_no, result, score, remarks, evaluated_by)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (application_id, round_no)
           DO UPDATE SET result = EXCLUDED.result, score = EXCLUDED.score, remarks = EXCLUDED.remarks,
                         evaluated_by = EXCLUDED.evaluated_by`,
          [r.application_id, roundNo, r.result, r.score ?? null, r.remarks || null, req.user.id]);
        await c.query('RELEASE SAVEPOINT row_sp');
      } catch (e) {
        await c.query('ROLLBACK TO SAVEPOINT row_sp');
        throw new HttpError(400, `Application #${r.application_id}: ${e.message}`);
      }
    }
    return (await c.query(
      `SELECT status, count(*) AS n FROM applications WHERE drive_id = $1 GROUP BY status`, [id])).rows;
  }, { userId: req.user.id });
  logActivity(req.user, 'ROUND_EVALUATED', 'drive', id, { round: roundNo, count: results.length });
  res.json({ saved: results.length, pipeline: summary });
});

// CSV export of applicants (for sharing shortlists with the company)
router.get('/:id/export.csv', requireRole('ADMIN'), async (req, res) => {
  const id = int(req.params.id);
  const { rows } = await query(
    `SELECT s.roll_no, fn_full_name(s.first_name, s.middle_name, s.last_name) AS name, u.email, s.phone,
            dp.dept_code AS branch, s.cgpa, s.tenth_percent, COALESCE(s.twelfth_percent, s.diploma_percent) AS twelfth_or_diploma,
            s.active_backlogs, a.status, s.resume_url
       FROM applications a JOIN students s USING (student_id) JOIN users u ON u.user_id = s.student_id
       JOIN departments dp ON dp.dept_id = s.dept_id
      WHERE a.drive_id = $1 ORDER BY s.roll_no`, [id]);
  const cols = ['roll_no', 'name', 'email', 'phone', 'branch', 'cgpa', 'tenth_percent', 'twelfth_or_diploma', 'active_backlogs', 'status', 'resume_url'];
  const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="drive-${id}-applicants.csv"`);
  res.send(csv);
});

module.exports = router;
