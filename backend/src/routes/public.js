// Unauthenticated endpoints for the landing and registration pages
const router = require('express').Router();
const { query } = require('../db/pg');

router.get('/departments', async (_req, res) => {
  const { rows } = await query('SELECT dept_id, dept_code, dept_name FROM departments ORDER BY dept_name');
  res.json(rows);
});

router.get('/stats', async (_req, res) => {
  const [summary, recruiters, top] = await Promise.all([
    query(`SELECT batch_year, students, placed, placement_pct, total_offers, highest_ctc, avg_ctc
             FROM mv_batch_summary ORDER BY batch_year DESC`),
    query(`SELECT c.company_name, c.website FROM companies c
            WHERE EXISTS (SELECT 1 FROM placement_drives d WHERE d.company_id = c.company_id AND d.status <> 'DRAFT')
            ORDER BY 1`),
    query(`SELECT count(*) AS companies FROM companies`),
  ]);
  res.json({ batches: summary.rows, recruiters: recruiters.rows.map((r) => ({ name: r.company_name, website: r.website })), companies: top.rows[0].companies });
});

module.exports = router;
