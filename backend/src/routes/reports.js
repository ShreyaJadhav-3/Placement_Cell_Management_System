// Reports for TnP (all numbers come from SQL views)
const router = require('express').Router();
const { z } = require('zod');
const { query } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { parse } = require('../utils/http');

router.use(requireRole('ADMIN'));

router.get('/', async (req, res) => {
  const { batch } = parse(z.object({ batch: z.coerce.number().int().optional() }), req.query);
  const [dept, companies, batches, toppers, unplaced] = await Promise.all([
    query('SELECT * FROM v_dept_placement_stats WHERE ($1::int IS NULL OR batch_year = $1) ORDER BY batch_year DESC, dept_code', [batch || null]),
    query(`SELECT cs.* FROM v_company_stats cs
            WHERE $1::int IS NULL OR EXISTS (SELECT 1 FROM placement_drives d WHERE d.company_id = cs.company_id AND d.eligible_batch = $1)
            ORDER BY joined DESC, highest_ctc DESC`, [batch || null]),
    query('SELECT * FROM mv_batch_summary ORDER BY batch_year DESC'),
    query(`SELECT * FROM v_student_rankings WHERE ($1::int IS NULL OR batch_year = $1) AND dept_rank = 1 ORDER BY cgpa DESC`, [batch || null]),
    // unplaced but eligible-looking students: candidates for extra training
    query(`SELECT v.student_id, v.roll_no, v.full_name, v.dept_code, v.cgpa, v.total_applications,
                  (SELECT count(*) FROM training_enrollments e WHERE e.student_id = v.student_id AND e.certified) AS certifications
             FROM v_student_details v
            WHERE v.placement_status = 'UNPLACED' AND v.account_status = 'ACTIVE'
              AND ($1::int IS NULL OR v.batch_year = $1)
            ORDER BY v.total_applications DESC, v.cgpa DESC LIMIT 25`, [batch || null]),
  ]);
  res.json({ departments: dept.rows, companies: companies.rows, batches: batches.rows, toppers: toppers.rows, unplaced: unplaced.rows });
});

router.post('/refresh', async (_req, res) => {
  await query('REFRESH MATERIALIZED VIEW CONCURRENTLY mv_batch_summary');
  res.json({ refreshed: true });
});

module.exports = router;
