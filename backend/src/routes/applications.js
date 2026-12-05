// Student's own applications + offers; TnP offer overview
const router = require('express').Router();
const { z } = require('zod');
const { query, tx } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { HttpError, parse, int } = require('../utils/http');
const { logActivity } = require('../utils/activity');

// GET /api/applications/me  -> timeline with every round result (nested JSON)
router.get('/me', requireRole('STUDENT'), async (req, res) => {
  const { rows } = await query(
    `SELECT a.application_id, a.status, a.current_round, a.applied_at, a.updated_at,
            d.drive_id, d.job_title, d.job_type, d.ctc_lpa, d.location, d.drive_date, d.status AS drive_status,
            c.company_name,
            (SELECT json_agg(json_build_object(
                       'round_no', r.round_no, 'round_name', r.round_name, 'round_type', r.round_type,
                       'scheduled_at', r.scheduled_at, 'venue', r.venue,
                       'result', rr.result, 'score', rr.score, 'remarks', rr.remarks) ORDER BY r.round_no)
               FROM drive_rounds r
               LEFT JOIN round_results rr ON rr.application_id = a.application_id AND rr.round_no = r.round_no
              WHERE r.drive_id = d.drive_id) AS rounds,
            o.offer_id, o.status AS offer_status, o.ctc_lpa AS offer_ctc
       FROM applications a
       JOIN placement_drives d USING (drive_id)
       JOIN companies c USING (company_id)
       LEFT JOIN offers o USING (application_id)
      WHERE a.student_id = $1
      ORDER BY a.applied_at DESC`, [req.user.id]);
  res.json(rows);
});

router.post('/:id/withdraw', requireRole('STUDENT'), async (req, res) => {
  const id = int(req.params.id);
  const r = await tx((c) => c.query(
    `UPDATE applications SET status = 'WITHDRAWN'
      WHERE application_id = $1 AND student_id = $2 AND status IN ('APPLIED', 'SHORTLISTED')`,
    [id, req.user.id]), { userId: req.user.id });
  if (!r.rowCount) throw new HttpError(400, 'Only applications that are not yet in process can be withdrawn');
  logActivity(req.user, 'WITHDREW', 'application', id);
  res.json({ ok: true });
});

// ------------------------- offers -------------------------
router.get('/offers/me', requireRole('STUDENT'), async (req, res) => {
  const { rows } = await query(
    `SELECT o.*, d.job_title, d.location, d.job_type, c.company_name
       FROM offers o JOIN applications a USING (application_id)
       JOIN placement_drives d USING (drive_id) JOIN companies c USING (company_id)
      WHERE a.student_id = $1 ORDER BY o.offer_date DESC`, [req.user.id]);
  res.json(rows);
});

/**
 * Accept an offer — the showcase TRANSACTION of the project.
 *   BEGIN
 *   SELECT ... FROM students WHERE student_id = me FOR UPDATE   -- row lock: serialises my own
 *                                                                --   concurrent accept clicks
 *   SELECT the offer FOR UPDATE, verify it is PENDING & mine & not expired
 *   SAVEPOINT before_upgrade
 *     UPDATE any previously ACCEPTED offer -> DECLINED (dream-company upgrade)
 *   UPDATE this offer -> ACCEPTED   (trigger marks student PLACED)
 *   COMMIT
 * Either all of these happen or none (Atomicity); a student can never end
 * up with two ACCEPTED offers (Consistency); two tabs clicking at once are
 * serialised by the lock (Isolation); once COMMIT returns, the WAL makes it
 * survive a crash (Durability).
 */
router.post('/offers/:id/accept', requireRole('STUDENT'), async (req, res) => {
  const offerId = int(req.params.id);
  const result = await tx(async (c) => {
    await c.query('SELECT student_id FROM students WHERE student_id = $1 FOR UPDATE', [req.user.id]);
    const { rows } = await c.query(
      `SELECT o.*, a.student_id FROM offers o JOIN applications a USING (application_id)
        WHERE o.offer_id = $1 FOR UPDATE OF o`, [offerId]);
    const offer = rows[0];
    if (!offer || offer.student_id !== req.user.id) throw new HttpError(404, 'Offer not found');
    if (offer.status !== 'PENDING') throw new HttpError(400, `Offer is already ${offer.status.toLowerCase()}`);
    if (new Date(offer.respond_by) < new Date(new Date().toDateString())) throw new HttpError(400, 'The response deadline for this offer has passed');

    await c.query('SAVEPOINT before_upgrade');
    const prev = await c.query(
      `UPDATE offers o SET status = 'DECLINED', responded_at = now()
         FROM applications a
        WHERE a.application_id = o.application_id AND a.student_id = $1
          AND o.status = 'ACCEPTED' AND o.offer_id <> $2
       RETURNING o.offer_id, o.ctc_lpa`, [req.user.id, offerId]);
    if (prev.rows.some((p) => p.ctc_lpa >= offer.ctc_lpa)) {
      // never "upgrade" to a lower package: undo only this step, then refuse
      await c.query('ROLLBACK TO SAVEPOINT before_upgrade');
      throw new HttpError(400, 'You already hold an equal or better accepted offer');
    }
    await c.query(`UPDATE offers SET status = 'ACCEPTED', responded_at = now() WHERE offer_id = $1`, [offerId]);
    return { accepted: offerId, released: prev.rows.map((p) => p.offer_id) };
  }, { userId: req.user.id });
  logActivity(req.user, 'OFFER_ACCEPTED', 'offer', offerId, result);
  res.json(result);
});

router.post('/offers/:id/decline', requireRole('STUDENT'), async (req, res) => {
  const offerId = int(req.params.id);
  const r = await tx((c) => c.query(
    `UPDATE offers o SET status = 'DECLINED', responded_at = now()
       FROM applications a
      WHERE a.application_id = o.application_id AND o.offer_id = $1 AND a.student_id = $2 AND o.status = 'PENDING'`,
    [offerId, req.user.id]), { userId: req.user.id });
  if (!r.rowCount) throw new HttpError(400, 'Offer cannot be declined');
  logActivity(req.user, 'OFFER_DECLINED', 'offer', offerId);
  res.json({ ok: true });
});

// TnP: every offer, filterable
router.get('/offers', requireRole('ADMIN'), async (req, res) => {
  const { status, batch } = parse(z.object({
    status: z.enum(['PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED']).optional(),
    batch: z.coerce.number().int().optional(),
  }), req.query);
  const { rows } = await query(
    `SELECT o.offer_id, o.status, o.ctc_lpa, o.offer_date, o.respond_by, o.joining_date, o.responded_at,
            s.student_id, s.roll_no, fn_full_name(s.first_name, s.middle_name, s.last_name) AS full_name,
            dp.dept_code, s.batch_year, c.company_name, d.job_title
       FROM offers o JOIN applications a USING (application_id)
       JOIN students s USING (student_id) JOIN departments dp ON dp.dept_id = s.dept_id
       JOIN placement_drives d USING (drive_id) JOIN companies c USING (company_id)
      WHERE ($1::offer_status_t IS NULL OR o.status = $1) AND ($2::int IS NULL OR s.batch_year = $2)
      ORDER BY o.offer_date DESC, o.ctc_lpa DESC`, [status || null, batch || null]);
  res.json(rows);
});

module.exports = router;
