-- =====================================================================
--  02_functions.sql  —  Stored functions & procedures (PL/pgSQL + SQL)
--  Syllabus: SQL Functions, nested queries, enterprise constraints,
--            procedures with transaction control (TCL inside a procedure)
-- =====================================================================
SET search_path = public;

-- ---------------------------------------------------------------------
-- Scalar helper functions
-- ---------------------------------------------------------------------
-- Composite attribute "name" -> single display value
CREATE OR REPLACE FUNCTION fn_full_name(f TEXT, m TEXT, l TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
    SELECT NULLIF(concat_ws(' ', f, NULLIF(m, ''), l), '');   -- NULL when all parts are NULL
$$;

-- Derived attribute "age" (never stored -> no update anomaly)
CREATE OR REPLACE FUNCTION fn_age(d DATE)
RETURNS INT LANGUAGE sql STABLE AS $$
    SELECT date_part('year', age(CURRENT_DATE, d))::INT;
$$;

-- Generic "touch updated_at" trigger function
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- fn_check_eligibility(student, drive)
--   Returns NULL when the student may apply, otherwise the reason.
--   Uses: joins, EXISTS / NOT EXISTS (set membership), nested query,
--         COALESCE, CASE.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_check_eligibility(p_student INT, p_drive INT)
RETURNS TEXT LANGUAGE plpgsql STABLE AS $$
DECLARE
    s        RECORD;
    d        RECORD;
    pol      placement_policy%ROWTYPE;
    best_ctc NUMERIC;
    active   INT;
BEGIN
    SELECT st.*, u.status AS acc_status
      INTO s
      FROM students st JOIN users u ON u.user_id = st.student_id
     WHERE st.student_id = p_student;
    IF NOT FOUND THEN RETURN 'Student profile not found'; END IF;

    SELECT * INTO d FROM placement_drives WHERE drive_id = p_drive;
    IF NOT FOUND THEN RETURN 'Drive not found'; END IF;

    SELECT * INTO pol FROM placement_policy WHERE policy_id = 1;

    IF s.acc_status <> 'ACTIVE'          THEN RETURN 'Account not yet verified by TnP'; END IF;
    IF s.placement_status = 'OPTED_OUT'  THEN RETURN 'You have opted out of placements'; END IF;
    IF d.status <> 'OPEN'                THEN RETURN 'Drive is not open for applications'; END IF;
    IF d.apply_deadline < now()          THEN RETURN 'Application deadline has passed'; END IF;
    IF d.eligible_batch <> s.batch_year  THEN RETURN 'Only for batch ' || d.eligible_batch; END IF;

    -- Set membership: dept must be IN the eligible list (empty list = all branches)
    IF EXISTS (SELECT 1 FROM drive_eligible_departments WHERE drive_id = p_drive)
       AND s.dept_id NOT IN (SELECT dept_id FROM drive_eligible_departments WHERE drive_id = p_drive) THEN
        RETURN 'Your branch is not eligible';
    END IF;

    IF s.cgpa < d.min_cgpa                 THEN RETURN 'Minimum CGPA required: ' || d.min_cgpa; END IF;
    IF s.active_backlogs > d.max_backlogs  THEN RETURN 'Too many active backlogs (max ' || d.max_backlogs || ')'; END IF;
    IF s.tenth_percent < d.min_tenth       THEN RETURN '10th % below ' || d.min_tenth; END IF;
    IF COALESCE(s.twelfth_percent, s.diploma_percent) < d.min_twelfth THEN
        RETURN '12th/Diploma % below ' || d.min_twelfth;
    END IF;

    -- Enterprise constraint: placement policy (dream-company rule)
    SELECT max(o.ctc_lpa) INTO best_ctc
      FROM offers o JOIN applications a ON a.application_id = o.application_id
     WHERE a.student_id = p_student AND o.status = 'ACCEPTED';

    IF best_ctc IS NOT NULL THEN
        IF d.ctc_lpa < pol.dream_ctc_lpa THEN
            RETURN 'Already placed: only dream drives (>= ' || pol.dream_ctc_lpa || ' LPA) allowed';
        END IF;
        IF d.ctc_lpa < best_ctc * pol.upgrade_factor THEN
            RETURN 'Already placed: CTC must be at least ' || round(best_ctc * pol.upgrade_factor, 2) || ' LPA';
        END IF;
    END IF;

    SELECT count(*) INTO active FROM applications
     WHERE student_id = p_student AND status IN ('APPLIED', 'SHORTLISTED', 'IN_PROCESS');
    IF active >= pol.max_active_apps THEN
        RETURN 'Limit of ' || pol.max_active_apps || ' active applications reached';
    END IF;

    RETURN NULL;   -- eligible
END;
$$;

-- ---------------------------------------------------------------------
-- fn_eligible_drives(student) -> table-valued function used by the
-- student "Drives" page. Shows every OPEN drive + eligibility verdict.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_eligible_drives(p_student INT)
RETURNS TABLE (
    drive_id INT, company_name VARCHAR, company_website VARCHAR, job_title VARCHAR, job_type job_type_t,
    location VARCHAR, ctc_lpa NUMERIC, stipend_monthly INT, min_cgpa NUMERIC, apply_deadline TIMESTAMPTZ,
    drive_date DATE, already_applied BOOLEAN, application_status app_status_t,
    is_eligible BOOLEAN, reason TEXT
) LANGUAGE sql STABLE AS $$
    SELECT d.drive_id, c.company_name, c.website, d.job_title, d.job_type, d.location, d.ctc_lpa,
           d.stipend_monthly, d.min_cgpa, d.apply_deadline, d.drive_date,
           (a.application_id IS NOT NULL)                      AS already_applied,
           a.status                                             AS application_status,
           (fn_check_eligibility(p_student, d.drive_id) IS NULL) AS is_eligible,
           fn_check_eligibility(p_student, d.drive_id)          AS reason
      FROM placement_drives d
      JOIN companies c ON c.company_id = d.company_id
      LEFT JOIN applications a ON a.drive_id = d.drive_id AND a.student_id = p_student
     WHERE d.status = 'OPEN'
     ORDER BY d.apply_deadline;
$$;

-- ---------------------------------------------------------------------
-- fn_drive_funnel(drive) -> how many candidates cleared each round
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_drive_funnel(p_drive INT)
RETURNS TABLE (round_no SMALLINT, round_name VARCHAR, appeared BIGINT, passed BIGINT, failed BIGINT)
LANGUAGE sql STABLE AS $$
    SELECT r.round_no, r.round_name,
           count(rr.application_id)                                   AS appeared,
           count(*) FILTER (WHERE rr.result = 'PASSED')               AS passed,
           count(*) FILTER (WHERE rr.result IN ('FAILED', 'ABSENT'))  AS failed
      FROM drive_rounds r
      LEFT JOIN applications a  ON a.drive_id = r.drive_id
      LEFT JOIN round_results rr ON rr.application_id = a.application_id AND rr.round_no = r.round_no
     WHERE r.drive_id = p_drive
     GROUP BY r.round_no, r.round_name
     ORDER BY r.round_no;
$$;

-- ---------------------------------------------------------------------
-- PROCEDURE with transaction control (COMMIT inside a procedure).
-- Closes every OPEN drive whose deadline has passed. Run as:
--      CALL sp_close_expired_drives(NULL);
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_close_expired_drives(INOUT closed_count INT)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE placement_drives
       SET status = 'CLOSED'
     WHERE status = 'OPEN' AND apply_deadline < now();
    GET DIAGNOSTICS closed_count = ROW_COUNT;
    COMMIT;      -- TCL inside a procedure (allowed for CALL outside a txn block)
END;
$$;

-- ---------------------------------------------------------------------
-- PROCEDURE: bulk-reject every candidate still APPLIED after a drive
-- is COMPLETED. Demonstrates a cursor-free set-based UPDATE.
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_finalize_drive(p_drive INT, INOUT rejected INT)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE applications
       SET status = 'REJECTED'
     WHERE drive_id = p_drive
       AND status IN ('APPLIED', 'SHORTLISTED', 'IN_PROCESS');
    GET DIAGNOSTICS rejected = ROW_COUNT;

    UPDATE placement_drives SET status = 'COMPLETED' WHERE drive_id = p_drive;
END;
$$;
