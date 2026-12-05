// Student self-service profile (academic fields are read-only for students)
const router = require('express').Router();
const { z } = require('zod');
const { query, tx } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { parse } = require('../utils/http');

router.use(requireRole('STUDENT'));

router.get('/me/dashboard', async (req, res) => {
  const id = req.user.id;
  const [profile, counts, upcoming, offers, eligible, skills] = await Promise.all([
    query('SELECT * FROM v_student_details WHERE student_id = $1', [id]),
    query(`SELECT count(*) AS total,
                  count(*) FILTER (WHERE status IN ('APPLIED','SHORTLISTED','IN_PROCESS')) AS active,
                  count(*) FILTER (WHERE status = 'SELECTED') AS selected,
                  count(*) FILTER (WHERE status = 'REJECTED') AS rejected
             FROM applications WHERE student_id = $1`, [id]),
    query(`SELECT c.company_name, d.job_title, r.round_no, r.round_name, r.round_type, r.scheduled_at, r.venue
             FROM applications a JOIN placement_drives d USING (drive_id) JOIN companies c USING (company_id)
             JOIN drive_rounds r ON r.drive_id = d.drive_id AND r.round_no = a.current_round + 1
            WHERE a.student_id = $1 AND a.status IN ('APPLIED','SHORTLISTED','IN_PROCESS')
            ORDER BY r.scheduled_at NULLS LAST LIMIT 5`, [id]),
    query(`SELECT o.offer_id, o.status, o.ctc_lpa, o.respond_by, c.company_name, d.job_title
             FROM offers o JOIN applications a USING (application_id) JOIN placement_drives d USING (drive_id)
             JOIN companies c USING (company_id)
            WHERE a.student_id = $1 AND o.status IN ('PENDING','ACCEPTED') ORDER BY o.offer_date DESC`, [id]),
    query(`SELECT count(*) FILTER (WHERE is_eligible AND NOT already_applied) AS can_apply,
                  count(*) AS open_total FROM fn_eligible_drives($1)`, [id]),
    query('SELECT count(*) AS n FROM student_skills WHERE student_id = $1', [id]),
  ]);
  const p = profile.rows[0];
  // profile completeness = share of optional fields that are filled
  const fields = [p.phone, p.city, p.pincode, p.resume_url, p.linkedin_url, Number(skills.rows[0].n) >= 3 ? 1 : null];
  res.json({
    profile: p,
    applications: counts.rows[0],
    upcoming: upcoming.rows,
    offers: offers.rows,
    drives: eligible.rows[0],
    completeness: Math.round((fields.filter(Boolean).length / fields.length) * 100),
  });
});

router.get('/me/skills', async (req, res) => {
  const { rows } = await query(
    `SELECT k.skill_id, k.skill_name, k.category, ss.proficiency
       FROM student_skills ss JOIN skills k USING (skill_id) WHERE ss.student_id = $1 ORDER BY k.skill_name`, [req.user.id]);
  res.json(rows);
});

router.get('/skills', async (_req, res) => {
  res.json((await query('SELECT * FROM skills ORDER BY category, skill_name')).rows);
});

// Only contact & link fields are editable by the student
router.patch('/me', async (req, res) => {
  const d = parse(z.object({
    middle_name: z.string().trim().max(40).optional().or(z.literal('')),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number').optional(),
    city: z.string().trim().max(40).optional().or(z.literal('')),
    state: z.string().trim().max(40).optional().or(z.literal('')),
    pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Invalid PIN code').optional().or(z.literal('')),
    resume_url: z.string().trim().url('Resume must be a link (Google Drive, etc.)').optional().or(z.literal('')),
    linkedin_url: z.string().trim().url().optional().or(z.literal('')),
  }), req.body);
  const keys = Object.keys(d);
  if (!keys.length) return res.json({});
  const sets = keys.map((k, i) => `${k} = NULLIF($${i + 2}, '')`).join(', ');
  const { rows } = await tx((c) => c.query(
    `UPDATE students SET ${sets} WHERE student_id = $1 RETURNING student_id`, [req.user.id, ...keys.map((k) => d[k])]),
  { userId: req.user.id });
  res.json(rows[0]);
});

// Replace the multivalued attribute in one transaction (DELETE + INSERT)
router.put('/me/skills', async (req, res) => {
  const { skills } = parse(z.object({
    skills: z.array(z.object({ skill_id: z.number().int().positive(), proficiency: z.number().int().min(1).max(5) })).max(20),
  }), req.body);
  await tx(async (c) => {
    await c.query('DELETE FROM student_skills WHERE student_id = $1', [req.user.id]);
    if (skills.length) {
      await c.query(
        `INSERT INTO student_skills (student_id, skill_id, proficiency)
         SELECT $1, s, p FROM unnest($2::int[], $3::smallint[]) AS t(s, p)`,
        [req.user.id, skills.map((s) => s.skill_id), skills.map((s) => s.proficiency)]);
    }
  }, { userId: req.user.id });
  res.json({ ok: true });
});

module.exports = router;
