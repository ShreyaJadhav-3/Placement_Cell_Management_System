-- =====================================================================
--  04_views.sql  —  Views, updatable view, materialized view
--  Syllabus: Views (create / drop / update), joins, aggregate functions,
--            GROUP BY / HAVING, FILTER, window functions, derived attributes
-- =====================================================================
SET search_path = public;

-- ---------------------------------------------------------------------
-- v_student_details : one row per student with derived & aggregated data
-- (multi-table JOIN + LEFT JOIN LATERAL sub-queries)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_student_details AS
SELECT s.student_id,
       s.roll_no,
       fn_full_name(s.first_name, s.middle_name, s.last_name) AS full_name,
       s.first_name, s.middle_name, s.last_name,
       u.email,
       u.status                         AS account_status,
       s.gender,
       s.dob,
       fn_age(s.dob)                    AS age,                 -- derived attribute
       s.phone, s.city, s.state, s.pincode,
       d.dept_id, d.dept_code, d.dept_name,
       s.batch_year, s.cgpa, s.tenth_percent, s.twelfth_percent, s.diploma_percent,
       s.active_backlogs, s.resume_url, s.linkedin_url,
       s.placement_status,
       COALESCE(sk.skills, '')          AS skills,
       COALESCE(ap.total_apps, 0)       AS total_applications,
       COALESCE(ap.offers, 0)           AS offers_received,
       ap.best_ctc,
       u.created_at
  FROM students s
  JOIN users u        ON u.user_id = s.student_id
  JOIN departments d  ON d.dept_id = s.dept_id
  LEFT JOIN LATERAL (
        SELECT string_agg(k.skill_name, ', ' ORDER BY k.skill_name) AS skills
          FROM student_skills ss JOIN skills k ON k.skill_id = ss.skill_id
         WHERE ss.student_id = s.student_id) sk ON TRUE
  LEFT JOIN LATERAL (
        SELECT count(DISTINCT a.application_id)                         AS total_apps,
               count(o.offer_id) FILTER (WHERE o.status <> 'REVOKED')   AS offers,
               max(o.ctc_lpa)   FILTER (WHERE o.status = 'ACCEPTED')    AS best_ctc
          FROM applications a LEFT JOIN offers o ON o.application_id = a.application_id
         WHERE a.student_id = s.student_id) ap ON TRUE;

-- ---------------------------------------------------------------------
-- v_dept_placement_stats : department-wise report (GROUP BY + aggregates)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_dept_placement_stats AS
SELECT d.dept_code,
       d.dept_name,
       s.batch_year,
       count(*)                                                       AS total_students,
       count(*) FILTER (WHERE s.placement_status = 'PLACED')          AS placed,
       count(*) FILTER (WHERE s.placement_status = 'UNPLACED')        AS unplaced,
       round(100.0 * count(*) FILTER (WHERE s.placement_status = 'PLACED')
             / NULLIF(count(*) FILTER (WHERE s.placement_status <> 'OPTED_OUT'), 0), 2) AS placement_pct,
       round(avg(o.ctc_lpa), 2)                                       AS avg_ctc,
       max(o.ctc_lpa)                                                 AS max_ctc,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY o.ctc_lpa)::NUMERIC, 2) AS median_ctc
  FROM students s
  JOIN departments d ON d.dept_id = s.dept_id
  LEFT JOIN LATERAL (
        SELECT max(o.ctc_lpa) AS ctc_lpa
          FROM offers o JOIN applications a ON a.application_id = o.application_id
         WHERE a.student_id = s.student_id AND o.status = 'ACCEPTED') o ON TRUE
 GROUP BY d.dept_code, d.dept_name, s.batch_year;

-- ---------------------------------------------------------------------
-- v_company_stats : company-wise hiring (only companies that hired: HAVING)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_company_stats AS
SELECT c.company_id,
       c.company_name,
       c.industry,
       count(DISTINCT d.drive_id)                                        AS drives,
       count(a.application_id)                                           AS applications,
       count(*) FILTER (WHERE a.status = 'SELECTED')                     AS selected,
       count(o.offer_id) FILTER (WHERE o.status = 'ACCEPTED')            AS joined,
       max(d.ctc_lpa)                                                    AS highest_ctc
  FROM companies c
  JOIN placement_drives d   ON d.company_id = c.company_id
  LEFT JOIN applications a  ON a.drive_id = d.drive_id
  LEFT JOIN offers o        ON o.application_id = a.application_id
 GROUP BY c.company_id, c.company_name, c.industry
HAVING count(a.application_id) > 0;

-- ---------------------------------------------------------------------
-- v_drive_summary : pipeline counts per drive (conditional aggregation)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_drive_summary AS
SELECT d.drive_id, c.company_id, c.company_name, c.website AS company_website, d.job_title, d.job_type, d.location,
       d.ctc_lpa, d.stipend_monthly, d.min_cgpa, d.max_backlogs, d.eligible_batch, d.openings,
       d.apply_deadline, d.drive_date, d.status, d.created_at,
       (SELECT string_agg(dp.dept_code, ', ' ORDER BY dp.dept_code)
          FROM drive_eligible_departments e JOIN departments dp ON dp.dept_id = e.dept_id
         WHERE e.drive_id = d.drive_id)                               AS eligible_depts,
       (SELECT count(*) FROM drive_rounds r WHERE r.drive_id = d.drive_id) AS total_rounds,
       count(a.application_id)                                        AS applicants,
       count(*) FILTER (WHERE a.status = 'SHORTLISTED')               AS shortlisted,
       count(*) FILTER (WHERE a.status = 'IN_PROCESS')                AS in_process,
       count(*) FILTER (WHERE a.status = 'SELECTED')                  AS selected,
       count(*) FILTER (WHERE a.status = 'REJECTED')                  AS rejected
  FROM placement_drives d
  JOIN companies c ON c.company_id = d.company_id
  LEFT JOIN applications a ON a.drive_id = d.drive_id
 GROUP BY d.drive_id, c.company_id, c.company_name;

-- ---------------------------------------------------------------------
-- v_student_rankings : window functions (RANK, DENSE_RANK, NTILE, PERCENT_RANK)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_student_rankings AS
SELECT s.student_id, s.roll_no,
       fn_full_name(s.first_name, s.middle_name, s.last_name) AS full_name,
       d.dept_code, s.batch_year, s.cgpa,
       RANK()       OVER (PARTITION BY s.dept_id, s.batch_year ORDER BY s.cgpa DESC) AS dept_rank,
       DENSE_RANK() OVER (ORDER BY s.cgpa DESC)                                       AS overall_dense_rank,
       NTILE(4)     OVER (PARTITION BY s.batch_year ORDER BY s.cgpa DESC)             AS quartile,
       round(PERCENT_RANK() OVER (PARTITION BY s.batch_year ORDER BY s.cgpa)::NUMERIC * 100, 1) AS percentile
  FROM students s JOIN departments d ON d.dept_id = s.dept_id;

-- ---------------------------------------------------------------------
-- UPDATABLE VIEWS (single base table, no aggregates/DISTINCT/GROUP BY)
-- PostgreSQL rewrites UPDATE/INSERT/DELETE on them to the base table.
-- WITH CHECK OPTION rejects any change that would make the row vanish
-- from the view:
--   UPDATE v_pending_accounts SET email = 'x@y.com' WHERE user_id = 5;  ✔
--   UPDATE v_pending_accounts SET status = 'ACTIVE' WHERE user_id = 5;  ✘
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_pending_accounts AS
SELECT user_id, email, role, status, created_at
  FROM users
 WHERE status = 'PENDING'
WITH LOCAL CHECK OPTION;

CREATE OR REPLACE VIEW v_open_drives AS
SELECT drive_id, company_id, job_title, ctc_lpa, min_cgpa, apply_deadline, status
  FROM placement_drives
 WHERE status = 'OPEN'
WITH CHECK OPTION;          -- UPDATE v_open_drives SET ctc_lpa = 20 WHERE drive_id = 1;  ✔
                            -- UPDATE v_open_drives SET status = 'CLOSED' ...            ✘ (check option)

-- ---------------------------------------------------------------------
-- v_alumni_directory
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_alumni_directory AS
SELECT a.alumni_id, a.full_name, u.email, d.dept_code, d.dept_name, a.passout_year,
       a.current_company, a.designation, a.experience_years, a.city, a.linkedin_url,
       a.bio, a.open_to_mentor, u.status AS account_status
  FROM alumni a
  JOIN users u       ON u.user_id = a.alumni_id
  JOIN departments d ON d.dept_id = a.dept_id;

-- ---------------------------------------------------------------------
-- MATERIALIZED VIEW: batch-level summary (stored result, refreshed on demand)
--     REFRESH MATERIALIZED VIEW CONCURRENTLY mv_batch_summary;
-- ---------------------------------------------------------------------
CREATE MATERIALIZED VIEW mv_batch_summary AS
SELECT s.batch_year,
       count(*)                                                   AS students,
       count(*) FILTER (WHERE s.placement_status = 'PLACED')      AS placed,
       round(100.0 * count(*) FILTER (WHERE s.placement_status = 'PLACED') / count(*), 2) AS placement_pct,
       (SELECT count(*) FROM offers o JOIN applications a USING (application_id)
          JOIN students s2 ON s2.student_id = a.student_id
         WHERE s2.batch_year = s.batch_year AND o.status <> 'REVOKED') AS total_offers,
       (SELECT max(o.ctc_lpa) FROM offers o JOIN applications a USING (application_id)
          JOIN students s2 ON s2.student_id = a.student_id
         WHERE s2.batch_year = s.batch_year AND o.status <> 'REVOKED') AS highest_ctc,
       (SELECT round(avg(o.ctc_lpa), 2) FROM offers o JOIN applications a USING (application_id)
          JOIN students s2 ON s2.student_id = a.student_id
         WHERE s2.batch_year = s.batch_year AND o.status = 'ACCEPTED') AS avg_ctc,
       now() AS refreshed_at
  FROM students s
 GROUP BY s.batch_year
WITH DATA;

CREATE UNIQUE INDEX ux_mv_batch_summary ON mv_batch_summary (batch_year);   -- needed for CONCURRENTLY
