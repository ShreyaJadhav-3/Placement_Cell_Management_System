const jwt = require('jsonwebtoken');
const config = require('../config');
const { query } = require('../db/pg');
const { HttpError } = require('../utils/http');

// Verifies the JWT and re-reads the user so a BLOCKED account loses access immediately.
async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Please log in'));
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return next(new HttpError(401, 'Session expired, please log in again'));
  }
  const { rows } = await query('SELECT user_id, email, role, status FROM users WHERE user_id = $1', [payload.id]);
  const user = rows[0];
  if (!user) return next(new HttpError(401, 'Account no longer exists'));
  if (user.status !== 'ACTIVE') return next(new HttpError(403, `Account is ${user.status.toLowerCase()}`));
  req.user = { id: user.user_id, email: user.email, role: user.role };
  next();
}

// Role-based access control: requireRole('ADMIN'), requireRole('STUDENT', 'ALUMNI') ...
const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new HttpError(403, 'You do not have access to this resource'));
  }
  next();
};

const signToken = (user) =>
  jwt.sign({ id: user.user_id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

module.exports = { requireAuth, requireRole, signToken };
