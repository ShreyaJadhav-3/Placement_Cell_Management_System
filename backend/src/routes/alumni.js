const router = require('express').Router();
const { z } = require('zod');
const { query, tx } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { parse } = require('../utils/http');

// Directory of verified alumni (students use it to find mentors)
router.get('/', async (req, res) => {
  const { q, dept } = parse(z.object({ q: z.string().trim().optional(), dept: z.coerce.number().int().optional() }), req.query);
  const { rows } = await query(
    `SELECT a.alumni_id, a.full_name, a.dept_code, a.dept_name, a.passout_year, a.current_company, a.designation,
            a.experience_years, a.city, a.linkedin_url, a.bio, a.open_to_mentor
       FROM v_alumni_directory a JOIN departments d ON d.dept_code = a.dept_code
      WHERE a.account_status = 'ACTIVE'
        AND ($1::text IS NULL OR a.full_name ILIKE '%' || $1 || '%' OR a.current_company ILIKE '%' || $1 || '%')
        AND ($2::int IS NULL OR d.dept_id = $2)
      ORDER BY a.open_to_mentor DESC, a.passout_year DESC`, [q || null, dept || null]);
  res.json(rows);
});

router.patch('/me', requireRole('ALUMNI'), async (req, res) => {
  const d = parse(z.object({
    current_company: z.string().trim().min(1).max(80),
    designation: z.string().trim().min(1).max(80),
    experience_years: z.coerce.number().min(0).max(60),
    city: z.string().trim().max(40).optional().or(z.literal('')),
    linkedin_url: z.string().trim().url().optional().or(z.literal('')),
    bio: z.string().trim().max(1000).optional().or(z.literal('')),
    open_to_mentor: z.boolean(),
  }), req.body);
  const { rows } = await tx((c) => c.query(
    `UPDATE alumni SET current_company=$2, designation=$3, experience_years=$4, city=NULLIF($5,''),
            linkedin_url=NULLIF($6,''), bio=NULLIF($7,''), open_to_mentor=$8
      WHERE alumni_id = $1 RETURNING *`,
    [req.user.id, d.current_company, d.designation, d.experience_years, d.city || '', d.linkedin_url || '', d.bio || '', d.open_to_mentor]),
  { userId: req.user.id });
  res.json(rows[0]);
});

// Alumni dashboard: batch-mates' placement stats + their department's numbers
router.get('/me/dashboard', requireRole('ALUMNI'), async (req, res) => {
  const [me, dept, companies] = await Promise.all([
    query('SELECT * FROM v_alumni_directory WHERE alumni_id = $1', [req.user.id]),
    query(`SELECT v.batch_year, v.total_students, v.placed, v.placement_pct, v.max_ctc
             FROM v_dept_placement_stats v JOIN alumni a ON a.alumni_id = $1
             JOIN departments d ON d.dept_id = a.dept_id AND d.dept_code = v.dept_code
            ORDER BY v.batch_year DESC`, [req.user.id]),
    query(`SELECT company_name, selected, highest_ctc FROM v_company_stats ORDER BY selected DESC LIMIT 6`),
  ]);
  res.json({ profile: me.rows[0], department: dept.rows, topRecruiters: companies.rows });
});

module.exports = router;
