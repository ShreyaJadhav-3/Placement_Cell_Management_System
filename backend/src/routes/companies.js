// Company master data — maintained ONLY by the TnP office
const router = require('express').Router();
const { z } = require('zod');
const { query, tx } = require('../db/pg');
const { requireRole } = require('../middleware/auth');
const { HttpError, parse, int } = require('../utils/http');
const { logActivity } = require('../utils/activity');

router.use(requireRole('ADMIN'));

const companySchema = z.object({
  company_name: z.string().trim().min(2).max(80),
  industry: z.string().trim().min(2).max(50),
  company_type: z.enum(['PRODUCT', 'SERVICE', 'STARTUP', 'CORE', 'CONSULTING', 'BFSI']),
  website: z.string().trim().url().optional().or(z.literal('')),
  hq_city: z.string().trim().max(40).optional().or(z.literal('')),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
});

const contactSchema = z.object({
  contact_name: z.string().trim().min(2).max(80),
  designation: z.string().trim().max(60).optional().or(z.literal('')),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Invalid phone').optional().or(z.literal('')),
});

router.get('/', async (_req, res) => {
  const { rows } = await query(`
    SELECT c.*,
           (SELECT count(*) FROM placement_drives d WHERE d.company_id = c.company_id)                       AS drives,
           (SELECT count(*) FROM offers o JOIN applications a USING (application_id)
              JOIN placement_drives d USING (drive_id) WHERE d.company_id = c.company_id AND o.status <> 'REVOKED') AS offers,
           (SELECT max(ctc_lpa) FROM placement_drives d WHERE d.company_id = c.company_id)                   AS highest_ctc,
           COALESCE((SELECT json_agg(cc ORDER BY cc.contact_no) FROM company_contacts cc
                      WHERE cc.company_id = c.company_id), '[]')                                            AS contacts
      FROM companies c ORDER BY c.company_name`);
  res.json(rows);
});

router.post('/', async (req, res) => {
  const d = parse(companySchema.extend({ contacts: z.array(contactSchema).max(5).default([]) }), req.body);
  const company = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO companies (company_name, industry, company_type, website, hq_city, description, created_by)
       VALUES ($1,$2,$3,NULLIF($4,''),NULLIF($5,''),NULLIF($6,''),$7) RETURNING *`,
      [d.company_name, d.industry, d.company_type, d.website || '', d.hq_city || '', d.description || '', req.user.id]);
    // weak entity rows: partial key contact_no = 1..n inside this company
    for (const [i, ct] of d.contacts.entries()) {
      await c.query(
        `INSERT INTO company_contacts (company_id, contact_no, contact_name, designation, email, phone)
         VALUES ($1,$2,$3,NULLIF($4,''),NULLIF($5,''),NULLIF($6,''))`,
        [rows[0].company_id, i + 1, ct.contact_name, ct.designation || '', ct.email || '', ct.phone || '']);
    }
    return rows[0];
  }, { userId: req.user.id });
  logActivity(req.user, 'COMPANY_CREATED', 'company', company.company_id, { name: company.company_name });
  res.status(201).json(company);
});

router.put('/:id', async (req, res) => {
  const id = int(req.params.id);
  const d = parse(companySchema, req.body);
  const row = await tx(async (c) => (await c.query(
    `UPDATE companies SET company_name=$2, industry=$3, company_type=$4, website=NULLIF($5,''), hq_city=NULLIF($6,''),
            description=NULLIF($7,'') WHERE company_id = $1 RETURNING *`,
    [id, d.company_name, d.industry, d.company_type, d.website || '', d.hq_city || '', d.description || ''])).rows[0],
  { userId: req.user.id });
  if (!row) throw new HttpError(404, 'Company not found');
  res.json(row);
});

// ON DELETE RESTRICT on placement_drives protects companies that have drives
router.delete('/:id', async (req, res) => {
  const id = int(req.params.id);
  try {
    const r = await tx((c) => c.query('DELETE FROM companies WHERE company_id = $1', [id]), { userId: req.user.id });
    if (!r.rowCount) throw new HttpError(404, 'Company not found');
  } catch (e) {
    if (e.code === '23503') throw new HttpError(409, 'Company has placement drives and cannot be deleted (ON DELETE RESTRICT)');
    throw e;
  }
  res.status(204).end();
});

// ---- weak entity: contacts ----
router.post('/:id/contacts', async (req, res) => {
  const id = int(req.params.id);
  const d = parse(contactSchema, req.body);
  const { rows } = await query(
    `INSERT INTO company_contacts (company_id, contact_no, contact_name, designation, email, phone)
     VALUES ($1, (SELECT COALESCE(max(contact_no), 0) + 1 FROM company_contacts WHERE company_id = $1),
             $2, NULLIF($3,''), NULLIF($4,''), NULLIF($5,'')) RETURNING *`,
    [id, d.contact_name, d.designation || '', d.email || '', d.phone || '']);
  res.status(201).json(rows[0]);
});

router.delete('/:id/contacts/:no', async (req, res) => {
  await query('DELETE FROM company_contacts WHERE company_id = $1 AND contact_no = $2', [int(req.params.id), int(req.params.no, 'contact')]);
  res.status(204).end();
});

module.exports = router;
