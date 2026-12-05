const router = require('express').Router();
const { z } = require('zod');
const { query } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { parse, int } = require('../utils/http');

// Audience filtering in SQL: ALL + my role (+ my department for students)
router.get('/', async (req, res) => {
  const { role, id } = req.user;
  const { rows } = await query(
    `SELECT n.notice_id, n.title, n.body, n.audience, n.is_pinned, n.posted_at, n.expires_at,
            d.dept_code, a.full_name AS posted_by_name
       FROM notices n
       LEFT JOIN departments d ON d.dept_id = n.dept_id
       LEFT JOIN admins a      ON a.admin_id = n.posted_by
      WHERE ($1::text = 'ADMIN'
             OR (n.audience::text IN ('ALL', $1)
                 AND (n.expires_at IS NULL OR n.expires_at > now())
                 AND (n.dept_id IS NULL OR n.dept_id = (SELECT dept_id FROM students WHERE student_id = $2)
                      OR $1 = 'ALUMNI')))
      ORDER BY n.is_pinned DESC, n.posted_at DESC
      LIMIT 50`, [role, id]);
  res.json(rows);
});

router.post('/', requireRole('ADMIN'), async (req, res) => {
  const d = parse(z.object({
    title: z.string().trim().min(3).max(120),
    body: z.string().trim().min(3).max(5000),
    audience: z.enum(['ALL', 'STUDENT', 'ALUMNI']).default('ALL'),
    dept_id: z.coerce.number().int().positive().nullable().optional(),
    is_pinned: z.boolean().default(false),
    expires_at: z.string().optional().nullable().or(z.literal('')),
  }), req.body);
  const { rows } = await query(
    `INSERT INTO notices (title, body, audience, dept_id, is_pinned, posted_by, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,NULLIF($7,'')::timestamptz) RETURNING *`,
    [d.title, d.body, d.audience, d.dept_id ?? null, d.is_pinned, req.user.id, d.expires_at || '']);
  res.status(201).json(rows[0]);
});

router.delete('/:id', requireRole('ADMIN'), async (req, res) => {
  await query('DELETE FROM notices WHERE notice_id = $1', [int(req.params.id)]);
  res.status(204).end();
});

module.exports = router;
