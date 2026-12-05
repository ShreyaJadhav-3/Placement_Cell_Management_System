const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const { query, tx } = require('../db/pg');
const { requireAuth, signToken } = require('../middleware/auth');
const { HttpError, parse } = require('../utils/http');
const { logActivity } = require('../utils/activity');

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many login attempts, try again in 15 minutes' } });

// ---------- profile loader shared by /login and /me ----------
async function loadProfile(userId, role) {
  const sql = {
    ADMIN: `SELECT a.full_name, a.designation, a.phone FROM admins a WHERE admin_id = $1`,
    STUDENT: `SELECT student_id, roll_no, full_name, first_name, middle_name, last_name, gender, dob, age, phone,
                     city, state, pincode, dept_id, dept_code, dept_name, batch_year, cgpa, tenth_percent,
                     twelfth_percent, diploma_percent, active_backlogs, resume_url, linkedin_url,
                     placement_status, skills
                FROM v_student_details WHERE student_id = $1`,
    ALUMNI: `SELECT * FROM v_alumni_directory WHERE alumni_id = $1`,
  }[role];
  const { rows } = await query(sql, [userId]);
  return rows[0] || null;
}

// POST /api/auth/login   { email, password, role? }
router.post('/login', loginLimiter, async (req, res) => {
  const { email, password, role } = parse(z.object({
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(1),
    role: z.enum(['ADMIN', 'STUDENT', 'ALUMNI']).optional(),
  }), req.body);

  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  if (role && user.role !== role) {
    throw new HttpError(403, `This account is registered as ${user.role.toLowerCase()}. Use the ${user.role.toLowerCase()} login.`);
  }
  if (user.status === 'PENDING') throw new HttpError(403, 'Your account is awaiting verification by the TnP office');
  if (user.status === 'BLOCKED') throw new HttpError(403, 'Your account has been blocked. Contact the TnP office');

  await query('UPDATE users SET last_login_at = now() WHERE user_id = $1', [user.user_id]);
  logActivity({ id: user.user_id, role: user.role, email: user.email }, 'LOGIN', 'user', user.user_id);

  res.json({
    token: signToken(user),
    user: { id: user.user_id, email: user.email, role: user.role, profile: await loadProfile(user.user_id, user.role) },
  });
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  res.json({ ...req.user, profile: await loadProfile(req.user.id, req.user.role) });
});

// ---------- registration (accounts start as PENDING until TnP verifies) ----------
const password = z.string().min(8, 'Password must be at least 8 characters');

const studentSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password,
  roll_no: z.string().trim().toUpperCase().min(3).max(15),
  first_name: z.string().trim().min(1).max(40),
  middle_name: z.string().trim().max(40).optional().or(z.literal('')),
  last_name: z.string().trim().min(1).max(40),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  dept_id: z.coerce.number().int().positive(),
  batch_year: z.coerce.number().int().min(2020).max(2035),
  cgpa: z.coerce.number().min(0).max(10),
  tenth_percent: z.coerce.number().min(0).max(100),
  twelfth_percent: z.coerce.number().min(0).max(100).optional().nullable(),
  diploma_percent: z.coerce.number().min(0).max(100).optional().nullable(),
}).refine((d) => d.twelfth_percent != null || d.diploma_percent != null, {
  message: 'Enter 12th or Diploma percentage', path: ['twelfth_percent'],
});

router.post('/register/student', async (req, res) => {
  const d = parse(studentSchema, req.body);
  const hash = await bcrypt.hash(d.password, 10);
  // Superclass row + subclass row must succeed or fail together -> one transaction
  const id = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'STUDENT') RETURNING user_id`, [d.email, hash]);
    const uid = rows[0].user_id;
    await c.query(
      `INSERT INTO students (student_id, roll_no, first_name, middle_name, last_name, gender, dob, phone,
                             dept_id, batch_year, cgpa, tenth_percent, twelfth_percent, diploma_percent)
       VALUES ($1,$2,$3,NULLIF($4,''),$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [uid, d.roll_no, d.first_name, d.middle_name || '', d.last_name, d.gender, d.dob, d.phone,
       d.dept_id, d.batch_year, d.cgpa, d.tenth_percent, d.twelfth_percent ?? null, d.diploma_percent ?? null]);
    return uid;
  });
  logActivity({ id, role: 'STUDENT', email: d.email }, 'REGISTER', 'user', id);
  res.status(201).json({ message: 'Registration submitted. You can log in after the TnP office verifies your details.' });
});

const alumniSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password,
  full_name: z.string().trim().min(2).max(80),
  dept_id: z.coerce.number().int().positive(),
  passout_year: z.coerce.number().int().min(1980).max(2030),
  current_company: z.string().trim().min(1).max(80),
  designation: z.string().trim().min(1).max(80),
  experience_years: z.coerce.number().min(0).max(60).default(0),
  city: z.string().trim().max(40).optional(),
  linkedin_url: z.string().trim().url().optional().or(z.literal('')),
});

router.post('/register/alumni', async (req, res) => {
  const d = parse(alumniSchema, req.body);
  const hash = await bcrypt.hash(d.password, 10);
  const id = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'ALUMNI') RETURNING user_id`, [d.email, hash]);
    await c.query(
      `INSERT INTO alumni (alumni_id, full_name, dept_id, passout_year, current_company, designation,
                           experience_years, city, linkedin_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULLIF($9,''))`,
      [rows[0].user_id, d.full_name, d.dept_id, d.passout_year, d.current_company, d.designation,
       d.experience_years, d.city || null, d.linkedin_url || '']);
    return rows[0].user_id;
  });
  logActivity({ id, role: 'ALUMNI', email: d.email }, 'REGISTER', 'user', id);
  res.status(201).json({ message: 'Registration submitted. The TnP office will verify your alumni details.' });
});

// POST /api/auth/change-password
router.post('/change-password', requireAuth, async (req, res) => {
  const { current, next } = parse(z.object({ current: z.string().min(1), next: password }), req.body);
  const { rows } = await query('SELECT password_hash FROM users WHERE user_id = $1', [req.user.id]);
  if (!(await bcrypt.compare(current, rows[0].password_hash))) throw new HttpError(400, 'Current password is incorrect');
  await query('UPDATE users SET password_hash = $1 WHERE user_id = $2', [await bcrypt.hash(next, 10), req.user.id]);
  res.json({ message: 'Password updated' });
});

module.exports = router;
