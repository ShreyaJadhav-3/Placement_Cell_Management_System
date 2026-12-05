// Interview experiences — a natural DOCUMENT model:
// {
//   company, role, year, verdict, difficulty,
//   rounds: [ { name, type, durationMins, questions: [ "...", "..." ] } ],   <- nested array
//   tips, tags: [ "dsa", "sql" ],                                             <- multikey index
//   author: { userId, name, role, dept }, upvotes: [userId], createdAt
// }
// Each experience has a different number of rounds and questions, so a
// schema-flexible document avoids 3 extra relational tables and joins.
const router = require('express').Router();
const { z } = require('zod');
const { ObjectId } = require('mongodb');
const { query } = require('../db/pg');
const { getDb } = require('../db/mongo');
const { requireRole } = require('../middleware/auth');
const { HttpError, parse } = require('../utils/http');
const { logActivity } = require('../utils/activity');

router.use((_req, _res, next) => (getDb() ? next() : next(new HttpError(503, 'Interview experiences are not available right now.'))));
const col = () => getDb().collection('interview_experiences');
const oid = (s) => { if (!ObjectId.isValid(s)) throw new HttpError(400, 'Invalid id'); return new ObjectId(s); };

router.get('/', async (req, res) => {
  const f = parse(z.object({
    company: z.string().trim().optional(), tag: z.string().trim().optional(), q: z.string().trim().optional(),
    verdict: z.enum(['SELECTED', 'REJECTED']).optional(),
  }), req.query);
  const filter = {};
  if (f.company) filter.company = f.company;
  if (f.tag) filter.tags = f.tag.toLowerCase();               // matches inside the array
  if (f.verdict) filter.verdict = f.verdict;
  if (f.q) filter.$text = { $search: f.q };
  const docs = await col().find(filter)
    .sort(f.q ? { score: { $meta: 'textScore' } } : { createdAt: -1 })
    .limit(100).toArray();
  res.json(docs.map((d) => ({ ...d, upvoteCount: d.upvotes?.length || 0, upvoted: d.upvotes?.includes(req.user.id) || false, upvotes: undefined })));
});

// Aggregation pipeline: per-company summary + tag cloud ($unwind on an array)
router.get('/stats', async (_req, res) => {
  const [byCompany, tags] = await Promise.all([
    col().aggregate([
      { $group: {
          _id: '$company',
          experiences: { $sum: 1 },
          avgDifficulty: { $avg: '$difficulty' },
          selected: { $sum: { $cond: [{ $eq: ['$verdict', 'SELECTED'] }, 1, 0] } },
          avgRounds: { $avg: { $size: '$rounds' } },
      } },
      { $project: { _id: 0, company: '$_id', experiences: 1, selected: 1,
          avgDifficulty: { $round: ['$avgDifficulty', 1] }, avgRounds: { $round: ['$avgRounds', 1] } } },
      { $sort: { experiences: -1 } },
    ]).toArray(),
    col().aggregate([
      { $unwind: '$tags' },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1 } }, { $limit: 20 },
      { $project: { _id: 0, tag: '$_id', count: 1 } },
    ]).toArray(),
  ]);
  res.json({ byCompany, tags });
});

const roundSchema = z.object({
  name: z.string().trim().min(2).max(60),
  type: z.enum(['APTITUDE', 'CODING', 'GROUP_DISCUSSION', 'TECHNICAL', 'HR']),
  durationMins: z.coerce.number().int().min(0).max(600).optional(),
  questions: z.array(z.string().trim().min(2).max(500)).max(20).default([]),
});

router.post('/', requireRole('STUDENT', 'ALUMNI'), async (req, res) => {
  const d = parse(z.object({
    company: z.string().trim().min(2).max(80),
    role: z.string().trim().min(2).max(80),
    year: z.coerce.number().int().min(2000).max(2100),
    verdict: z.enum(['SELECTED', 'REJECTED']),
    difficulty: z.coerce.number().int().min(1).max(5),
    title: z.string().trim().min(5).max(140),
    rounds: z.array(roundSchema).min(1).max(10),
    tips: z.string().trim().max(3000).optional().default(''),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(10).default([]),
  }), req.body);
  const { rows } = await query(
    `SELECT COALESCE(fn_full_name(s.first_name, s.middle_name, s.last_name), al.full_name) AS name,
            COALESCE(d1.dept_code, d2.dept_code) AS dept
       FROM users u LEFT JOIN students s ON s.student_id = u.user_id LEFT JOIN departments d1 ON d1.dept_id = s.dept_id
       LEFT JOIN alumni al ON al.alumni_id = u.user_id LEFT JOIN departments d2 ON d2.dept_id = al.dept_id
      WHERE u.user_id = $1`, [req.user.id]);
  const doc = { ...d, author: { userId: req.user.id, role: req.user.role, ...rows[0] }, upvotes: [], createdAt: new Date() };
  const r = await col().insertOne(doc);
  logActivity(req.user, 'EXPERIENCE_SHARED', 'experience', String(r.insertedId), { company: d.company });
  res.status(201).json({ ...doc, _id: r.insertedId });
});

// Toggle upvote atomically with $addToSet / $pull (no read-modify-write race)
router.post('/:id/upvote', async (req, res) => {
  const _id = oid(req.params.id);
  const has = await col().countDocuments({ _id, upvotes: req.user.id });
  await col().updateOne({ _id }, has ? { $pull: { upvotes: req.user.id } } : { $addToSet: { upvotes: req.user.id } });
  res.json({ upvoted: !has });
});

router.delete('/:id', async (req, res) => {
  const filter = { _id: oid(req.params.id) };
  if (req.user.role !== 'ADMIN') filter['author.userId'] = req.user.id;
  const r = await col().deleteOne(filter);
  if (!r.deletedCount) throw new HttpError(404, 'Not found or not yours');
  res.status(204).end();
});

module.exports = router;
