// Student <-> Alumni mentorship chat, stored in MongoDB.
// Each message is one document; conversationId = "<smallerId>_<largerId>".
// Users live in PostgreSQL, so there is no cross-database foreign key:
// the API validates the recipient in Postgres before writing to Mongo.
const router = require('express').Router();
const { z } = require('zod');
const { query } = require('../db/pg');
const { getDb } = require('../db/mongo');
const { requireRole } = require('../middleware/auth');
const { HttpError, parse, int } = require('../utils/http');

router.use(requireRole('STUDENT', 'ALUMNI'));
router.use((_req, _res, next) => (getDb() ? next() : next(new HttpError(503, 'Messaging is not available right now.'))));

const convId = (a, b) => [a, b].sort((x, y) => x - y).join('_');

async function displayUser(userId) {
  const { rows } = await query(
    `SELECT u.user_id, u.role, u.status,
            COALESCE(fn_full_name(s.first_name, s.middle_name, s.last_name), al.full_name) AS name,
            COALESCE(al.current_company, d.dept_code || ' • ' || s.batch_year) AS subtitle
       FROM users u
       LEFT JOIN students s   ON s.student_id = u.user_id
       LEFT JOIN departments d ON d.dept_id = s.dept_id
       LEFT JOIN alumni al    ON al.alumni_id = u.user_id
      WHERE u.user_id = $1`, [userId]);
  return rows[0];
}

// Who can I start a chat with?  students -> mentoring alumni; alumni -> students of their branch
router.get('/contacts', async (req, res) => {
  const sql = req.user.role === 'STUDENT'
    ? `SELECT alumni_id AS user_id, full_name AS name, current_company || ' • ' || designation AS subtitle
         FROM v_alumni_directory WHERE account_status = 'ACTIVE' AND open_to_mentor ORDER BY full_name`
    : `SELECT s.student_id AS user_id, fn_full_name(s.first_name, s.middle_name, s.last_name) AS name,
              d.dept_code || ' • ' || s.batch_year AS subtitle
         FROM students s JOIN departments d USING (dept_id) JOIN users u ON u.user_id = s.student_id
        WHERE u.status = 'ACTIVE' AND s.dept_id = (SELECT dept_id FROM alumni WHERE alumni_id = $1)
          AND s.batch_year >= EXTRACT(YEAR FROM CURRENT_DATE)
        ORDER BY name LIMIT 60`;
  const { rows } = await query(sql, req.user.role === 'STUDENT' ? [] : [req.user.id]);
  res.json(rows);
});

// Inbox: one row per conversation — MongoDB aggregation pipeline
router.get('/conversations', async (req, res) => {
  const me = req.user.id;
  const convs = await getDb().collection('messages').aggregate([
    { $match: { participants: me } },
    { $sort: { createdAt: -1 } },
    { $group: {
        _id: '$conversationId',
        last: { $first: '$$ROOT' },
        unread: { $sum: { $cond: [{ $and: [{ $eq: ['$to.userId', me] }, { $eq: ['$readAt', null] }] }, 1, 0] } },
        total: { $sum: 1 },
    } },
    { $sort: { 'last.createdAt': -1 } },
    { $project: {
        _id: 0, conversationId: '$_id', unread: 1, total: 1,
        lastText: '$last.text', lastAt: '$last.createdAt',
        other: { $cond: [{ $eq: ['$last.from.userId', me] }, '$last.to', '$last.from'] },
    } },
  ]).toArray();
  res.json(convs);
});

router.get('/with/:userId', async (req, res) => {
  const other = int(req.params.userId, 'user');
  const col = getDb().collection('messages');
  const id = convId(req.user.id, other);
  await col.updateMany({ conversationId: id, 'to.userId': req.user.id, readAt: null }, { $set: { readAt: new Date() } });
  const messages = await col.find({ conversationId: id }).sort({ createdAt: 1 }).limit(500).toArray();
  res.json({ user: await displayUser(other), messages });
});

router.post('/', async (req, res) => {
  const { to, text } = parse(z.object({ to: z.number().int().positive(), text: z.string().trim().min(1).max(2000) }), req.body);
  const [from, target] = await Promise.all([displayUser(req.user.id), displayUser(to)]);
  if (!target || target.status !== 'ACTIVE') throw new HttpError(404, 'Recipient not found');
  if (target.role === req.user.role || target.role === 'ADMIN') {
    throw new HttpError(400, 'Chat is available between students and alumni only');
  }
  const doc = {
    conversationId: convId(req.user.id, to),
    participants: [req.user.id, to],                           // array -> multikey index
    from: { userId: from.user_id, name: from.name, role: from.role },
    to: { userId: target.user_id, name: target.name, role: target.role },
    text,
    createdAt: new Date(),
    readAt: null,
  };
  const r = await getDb().collection('messages').insertOne(doc);
  res.status(201).json({ ...doc, _id: r.insertedId });
});

router.get('/unread-count', async (req, res) => {
  const n = await getDb().collection('messages').countDocuments({ 'to.userId': req.user.id, readAt: null });
  res.json({ unread: n });
});

module.exports = router;
