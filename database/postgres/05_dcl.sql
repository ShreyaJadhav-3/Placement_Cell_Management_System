-- =====================================================================
--  05_dcl.sql  —  DCL (Data Control Language): roles, GRANT, REVOKE,
--                 Row-Level Security (RLS)
--
--  The web API connects as the database owner. These roles model how a
--  real college would hand out *direct* database access:
--     pcms_admin    – TnP office DBA-lite: full DML on business tables
--     pcms_report   – Principal / NAAC auditors: read-only on views only
--     pcms_student  – illustrative: may read only their own applications (RLS)
--  Run as a superuser / database owner. Safe to re-run.
-- =====================================================================
SET search_path = public;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pcms_admin')   THEN CREATE ROLE pcms_admin   NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pcms_report')  THEN CREATE ROLE pcms_report  NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pcms_student') THEN CREATE ROLE pcms_student NOLOGIN; END IF;
END $$;

-- Start from zero privileges (principle of least privilege)
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM PUBLIC, pcms_admin, pcms_report, pcms_student;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, pcms_admin, pcms_report, pcms_student;
GRANT USAGE ON SCHEMA public TO pcms_admin, pcms_report, pcms_student;

-- TnP office: read/write on business data, but NO DELETE on audit_log
GRANT SELECT, INSERT, UPDATE, DELETE ON
      departments, skills, companies, company_contacts, placement_drives,
      drive_eligible_departments, drive_rounds, applications, round_results,
      offers, training_programs, training_enrollments, notices, students, alumni
   TO pcms_admin;
GRANT SELECT ON audit_log, users TO pcms_admin;
GRANT UPDATE (status) ON users TO pcms_admin;                 -- column-level privilege
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pcms_admin;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO pcms_admin;

-- Report viewers: only the views, never the base tables
GRANT SELECT ON v_dept_placement_stats, v_company_stats, v_drive_summary,
                v_student_rankings, mv_batch_summary
   TO pcms_report;

-- Student role: read drives, read/insert own applications only (RLS below)
GRANT SELECT ON placement_drives, companies, drive_rounds TO pcms_student;
GRANT SELECT, INSERT ON applications TO pcms_student;
GRANT USAGE ON SEQUENCE applications_application_id_seq TO pcms_student;

-- Row-Level Security: a pcms_student session sees only its own rows.
-- (Table owner bypasses RLS, so the API is unaffected.)
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_student_own_apps ON applications;
CREATE POLICY p_student_own_apps ON applications
    FOR ALL TO pcms_student
    USING      (student_id = NULLIF(current_setting('app.user_id', true), '')::INT)
    WITH CHECK (student_id = NULLIF(current_setting('app.user_id', true), '')::INT);

-- ---------------------------------------------------------------------
-- pcms_lab_reader: read-only analyst role for running the syllabus queries
-- (07_syllabus_queries.sql) safely, e.g.  SET ROLE pcms_lab_reader;
-- Column-level privilege: it can read users, but NOT users.password_hash.
-- ---------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pcms_lab_reader') THEN CREATE ROLE pcms_lab_reader NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO pcms_lab_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO pcms_lab_reader;           -- tables, views, mat. views
REVOKE SELECT ON users FROM pcms_lab_reader;
GRANT SELECT (user_id, email, role, status, last_login_at, created_at, updated_at) ON users TO pcms_lab_reader;
GRANT pcms_lab_reader TO CURRENT_USER;                                     -- lets the owner "SET ROLE" to it
-- RLS is on for applications: give the read-only lab role a SELECT-all policy
DROP POLICY IF EXISTS p_lab_read_all ON applications;
CREATE POLICY p_lab_read_all ON applications FOR SELECT TO pcms_lab_reader USING (true);

-- Example of taking a privilege back:
REVOKE INSERT ON applications FROM pcms_report;   -- (no-op here, shows REVOKE syntax)

-- Try it in psql:
--   BEGIN;
--   SET LOCAL ROLE pcms_student;
--   SET LOCAL app.user_id = '7';
--   SELECT * FROM applications;          -- only student 7's rows
--   DELETE FROM applications;            -- ERROR: permission denied
--   ROLLBACK;
