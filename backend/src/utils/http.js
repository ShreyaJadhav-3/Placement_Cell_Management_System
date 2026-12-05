const { ZodError } = require('zod');

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Validate req.body / req.query with a zod schema
const parse = (schema, data) => {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new HttpError(400, `${first.path.join('.') || 'input'}: ${first.message}`, r.error.issues);
  }
  return r.data;
};

const int = (v, name = 'id') => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `Invalid ${name}`);
  return n;
};

// Translate PostgreSQL SQLSTATE codes into HTTP responses.
// Many business rules live in the database (CHECK, FK, triggers), so the
// API simply surfaces the database's own message.
function mapPgError(err) {
  switch (err.code) {
    case '23505': { // unique_violation
      const map = {
        uq_one_application: 'You have already applied to this drive',
        users_email_key: 'An account with this email already exists',
        students_roll_no_key: 'This roll number is already registered',
        companies_company_name_key: 'A company with this name already exists',
        training_enrollments_pkey: 'You are already enrolled in this training',
        company_contacts_pkey: 'Contact number already used for this company',
      };
      return new HttpError(409, map[err.constraint] || 'Duplicate value: ' + (err.detail || err.constraint));
    }
    case '23503': return new HttpError(400, 'Referenced record does not exist or is still in use (' + err.constraint + ')');
    case '23502': return new HttpError(400, `Missing required field: ${err.column}`);
    case '23514': { // check_violation (CHECK constraints, domains, our triggers)
      if (err.message.startsWith('value for domain')) {
        const dom = (err.message.match(/domain (\w+)/) || [])[1];
        const nice = { cgpa_t: 'CGPA must be between 0 and 10', phone_t: 'Phone must be a valid 10-digit mobile number',
          email_t: 'Invalid email address', percent_t: 'Percentage must be between 0 and 100',
          pincode_t: 'Invalid 6-digit PIN code', lpa_t: 'CTC must be positive', year_t: 'Invalid year' };
        return new HttpError(400, nice[dom] || err.message);
      }
      return new HttpError(400, err.message);
    }
    case '22P02': return new HttpError(400, 'Invalid value: ' + err.message);
    case '22007': case '22008': return new HttpError(400, 'Invalid date');
    case '40P01': return new HttpError(409, 'Deadlock detected, please retry');
    case '40001': return new HttpError(409, 'Concurrent update conflict, please retry');
    case '57014': return new HttpError(408, 'Query took too long and was cancelled');
    case '25006': return new HttpError(400, 'Only read-only statements are allowed here');
    case 'P0001': return new HttpError(400, err.message);
    default: return null;
  }
}

function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) err = new HttpError(400, err.issues[0].message);
  if (!(err instanceof HttpError) && err.code) err = mapPgError(err) || err;
  const status = err.status || 500;
  const known = err instanceof HttpError;
  if (!known) console.error(err);
  res.status(status).json({ error: known ? err.message : 'Internal server error', details: known ? err.details : undefined });
}

module.exports = { HttpError, parse, int, errorHandler, mapPgError };
