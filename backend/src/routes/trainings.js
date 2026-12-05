const router = require('express').Router();
const { z } = require('zod');
const { query, tx } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { HttpError, parse, int } = require('../utils/http');
const { logActivity } = require('../utils/activity');

// Everyone logged in sees the catalogue; students also see their enrollment
router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT t.*,
            (SELECT count(*) FROM training_enrollments e WHERE e.training_id = t.training_id)                   AS enrolled,
            (SELECT count(*) FROM training_enrollments e WHERE e.training_id = t.training_id AND e.certified)  AS certified_count,
            CASE WHEN CURRENT_DATE < t.start_date THEN 'UPCOMING'
                 WHEN CURRENT_DATE > t.end_date   THEN 'COMPLETED' ELSE 'ONGOING' END                            AS phase,
            me.sessions_attended AS my_sessions, me.final_score AS my_score, me.certified AS my_certified,
            (me.student_id IS NOT NULL) AS is_enrolled
       FROM training_programs t
       LEFT JOIN training_enrollments me ON me.training_id = t.training_id AND me.student_id = $1
      ORDER BY t.start_date DESC`, [req.user.role === 'STUDENT' ? req.user.id : null]);
  res.json(rows);
});

router.post('/', requireRole('ADMIN'), async (req, res) => {
  const d = parse(z.object({
    title: z.string().trim().min(3).max(100),
    training_type: z.enum(['APTITUDE', 'TECHNICAL', 'SOFT_SKILLS', 'MOCK_INTERVIEW']),
    trainer: z.string().trim().max(80).optional().or(z.literal('')),
    description: z.string().trim().max(2000).optional().or(z.literal('')),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    total_sessions: z.coerce.number().int().min(1),
    capacity: z.coerce.number().int().min(1),
  }), req.body);
  const { rows } = await query(
    `INSERT INTO training_programs (title, training_type, trainer, description, start_date, end_date, total_sessions, capacity, created_by)
     VALUES ($1,$2,NULLIF($3,''),NULLIF($4,''),$5,$6,$7,$8,$9) RETURNING *`,
    [d.title, d.training_type, d.trainer || '', d.description || '', d.start_date, d.end_date, d.total_sessions, d.capacity, req.user.id]);
  res.status(201).json(rows[0]);
});

// Enrollment: the BEFORE INSERT trigger locks the training row (FOR UPDATE)
// and checks capacity, so the last seat can never be given to two students.
router.post('/:id/enroll', requireRole('STUDENT'), async (req, res) => {
  const id = int(req.params.id);
  await tx(async (c) => {
    const t = (await c.query('SELECT end_date FROM training_programs WHERE training_id = $1', [id])).rows[0];
    if (!t) throw new HttpError(404, 'Training not found');
    if (new Date(t.end_date) < new Date(new Date().toDateString())) throw new HttpError(400, 'This training has already ended');
    await c.query('INSERT INTO training_enrollments (student_id, training_id) VALUES ($1, $2)', [req.user.id, id]);
  }, { userId: req.user.id });
  logActivity(req.user, 'TRAINING_ENROLLED', 'training', id);
  res.status(201).json({ ok: true });
});

router.get('/:id/enrollments', requireRole('ADMIN'), async (req, res) => {
  const { rows } = await query(
    `SELECT e.*, s.roll_no, fn_full_name(s.first_name, s.middle_name, s.last_name) AS full_name, d.dept_code
       FROM training_enrollments e JOIN students s USING (student_id) JOIN departments d ON d.dept_id = s.dept_id
      WHERE e.training_id = $1 ORDER BY s.roll_no`, [int(req.params.id)]);
  res.json(rows);
});

// TnP records attendance/score; trigger validates and sets `certified`
router.patch('/:id/enrollments/:studentId', requireRole('ADMIN'), async (req, res) => {
  const d = parse(z.object({
    sessions_attended: z.coerce.number().int().min(0),
    final_score: z.coerce.number().min(0).max(100).nullable().optional(),
  }), req.body);
  const { rows } = await tx((c) => c.query(
    `UPDATE training_enrollments SET sessions_attended = $3, final_score = $4
      WHERE training_id = $1 AND student_id = $2 RETURNING *`,
    [int(req.params.id), int(req.params.studentId), d.sessions_attended, d.final_score ?? null]), { userId: req.user.id });
  if (!rows[0]) throw new HttpError(404, 'Enrollment not found');
  res.json(rows[0]);
});

module.exports = router;
