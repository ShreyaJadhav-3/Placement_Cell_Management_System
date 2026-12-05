// Fire-and-forget activity stream in MongoDB (BASE: eventual, non-blocking).
// A failure here never breaks the main (PostgreSQL) transaction.
const { getDb } = require('../db/mongo');

function logActivity(user, action, entity, entityId, meta = {}) {
  const db = getDb();
  if (!db) return;
  db.collection('activity_logs')
    .insertOne({
      actor: user ? { id: user.id, role: user.role, email: user.email } : null,
      action, entity, entityId: entityId ?? null, meta, at: new Date(),
    })
    .catch((e) => console.warn('[activity] skipped:', e.message));
}

module.exports = { logActivity };
