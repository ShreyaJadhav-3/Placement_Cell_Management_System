-- =====================================================================
--  03_triggers.sql  —  Triggers = active database rules
--  Syllabus: enterprise constraints, referential/semantic integrity that
--  plain CHECK constraints cannot express, log-based audit trail.
--
--  Trigger chain used by the placement workflow:
--   INSERT round_results ──► trg_round_results_after
--        └─ UPDATE applications.status = 'SELECTED' ──► trg_application_status
--              └─ INSERT offers ──► trg_offer_status
--                    └─ UPDATE students.placement_status (on ACCEPTED)
-- =====================================================================
SET search_path = public;

-- ---------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------
CREATE TRIGGER trg_users_updated        BEFORE UPDATE ON users            FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_drives_updated       BEFORE UPDATE ON placement_drives FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_applications_updated BEFORE UPDATE ON applications     FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

-- ---------------------------------------------------------------------
-- (1) EER disjointness constraint: a row in a subclass table must point
--     to a user of the matching role.  TG_ARGV[0] = expected role.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_check_subclass_role()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    pk_val INT := (to_jsonb(NEW) ->> TG_ARGV[1])::INT;
    r      user_role;
BEGIN
    SELECT role INTO r FROM users WHERE user_id = pk_val;
    IF r IS DISTINCT FROM TG_ARGV[0]::user_role THEN
        RAISE EXCEPTION 'User % has role %, cannot be stored in %', pk_val, r, TG_TABLE_NAME
              USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_admin_role   BEFORE INSERT OR UPDATE ON admins   FOR EACH ROW EXECUTE FUNCTION fn_check_subclass_role('ADMIN',   'admin_id');
CREATE TRIGGER trg_student_role BEFORE INSERT OR UPDATE ON students FOR EACH ROW EXECUTE FUNCTION fn_check_subclass_role('STUDENT', 'student_id');
CREATE TRIGGER trg_alumni_role  BEFORE INSERT OR UPDATE ON alumni   FOR EACH ROW EXECUTE FUNCTION fn_check_subclass_role('ALUMNI',  'alumni_id');

-- ---------------------------------------------------------------------
-- (2) Eligibility is checked inside the database, so no client (web,
--     mobile, psql) can bypass it.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_validate_application()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    why TEXT;
BEGIN
    why := fn_check_eligibility(NEW.student_id, NEW.drive_id);
    IF why IS NOT NULL THEN
        RAISE EXCEPTION 'Not eligible: %', why USING ERRCODE = 'check_violation';
    END IF;
    NEW.status := 'APPLIED';
    NEW.current_round := 0;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_application_validate
BEFORE INSERT ON applications
FOR EACH ROW EXECUTE FUNCTION fn_validate_application();

-- ---------------------------------------------------------------------
-- (3) Round results: validate (BEFORE) then advance the pipeline (AFTER)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_validate_round_result()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    app RECORD;
BEGIN
    SELECT a.*, d.status AS drive_status INTO app
      FROM applications a JOIN placement_drives d ON d.drive_id = a.drive_id
     WHERE a.application_id = NEW.application_id;

    -- referential rule spanning two tables: round must belong to the same drive
    IF NOT EXISTS (SELECT 1 FROM drive_rounds
                    WHERE drive_id = app.drive_id AND round_no = NEW.round_no) THEN
        RAISE EXCEPTION 'Round % is not defined for drive %', NEW.round_no, app.drive_id
              USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF app.status IN ('REJECTED', 'WITHDRAWN', 'SELECTED') AND TG_OP = 'INSERT' THEN
        RAISE EXCEPTION 'Application % is already %', NEW.application_id, app.status
              USING ERRCODE = 'check_violation';
    END IF;

    -- a candidate must clear round n-1 before being evaluated in round n
    IF NEW.round_no > 1 AND NOT EXISTS (
         SELECT 1 FROM round_results
          WHERE application_id = NEW.application_id
            AND round_no = NEW.round_no - 1 AND result = 'PASSED') THEN
        RAISE EXCEPTION 'Candidate has not cleared round %', NEW.round_no - 1
              USING ERRCODE = 'check_violation';
    END IF;

    NEW.evaluated_at := now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_apply_round_result()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    last_round SMALLINT;
    new_status app_status_t;
BEGIN
    SELECT max(r.round_no) INTO last_round
      FROM drive_rounds r JOIN applications a ON a.drive_id = r.drive_id
     WHERE a.application_id = NEW.application_id;

    new_status := CASE
        WHEN NEW.result IN ('FAILED', 'ABSENT')                    THEN 'REJECTED'
        WHEN NEW.result = 'PASSED' AND NEW.round_no = last_round   THEN 'SELECTED'
        ELSE 'IN_PROCESS'
    END;

    UPDATE applications
       SET status = new_status::app_status_t,
           current_round = NEW.round_no
     WHERE application_id = NEW.application_id
       AND status IS DISTINCT FROM new_status::app_status_t;
    RETURN NULL;   -- AFTER trigger: return value ignored
END;
$$;

CREATE TRIGGER trg_round_results_before
BEFORE INSERT OR UPDATE ON round_results
FOR EACH ROW EXECUTE FUNCTION fn_validate_round_result();

CREATE TRIGGER trg_round_results_after
AFTER INSERT OR UPDATE OF result ON round_results
FOR EACH ROW EXECUTE FUNCTION fn_apply_round_result();

-- ---------------------------------------------------------------------
-- (4) SELECTED application  ->  offer is generated automatically
--     SELECTED -> anything else  ->  pending offer is revoked
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_on_application_status()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status = 'SELECTED' AND OLD.status IS DISTINCT FROM 'SELECTED' THEN
        INSERT INTO offers (application_id, ctc_lpa, joining_date)
        SELECT NEW.application_id, d.ctc_lpa, GREATEST(d.drive_date, CURRENT_DATE) + 90
          FROM placement_drives d WHERE d.drive_id = NEW.drive_id
        ON CONFLICT (application_id) DO UPDATE SET status = 'PENDING';
    ELSIF OLD.status = 'SELECTED' AND NEW.status <> 'SELECTED' THEN
        UPDATE offers SET status = 'REVOKED'
         WHERE application_id = NEW.application_id AND status = 'PENDING';
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_application_status
AFTER UPDATE OF status ON applications
FOR EACH ROW EXECUTE FUNCTION fn_on_application_status();

-- ---------------------------------------------------------------------
-- (5) Offer accepted / declined  ->  keep students.placement_status in sync
--     (controlled redundancy: a stored derived value kept consistent
--      by the DBMS instead of by application code)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_sync_placement_status()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    sid INT;
BEGIN
    SELECT student_id INTO sid FROM applications
     WHERE application_id = COALESCE(NEW.application_id, OLD.application_id);

    UPDATE students s
       SET placement_status = CASE
               WHEN EXISTS (SELECT 1 FROM offers o JOIN applications a ON a.application_id = o.application_id
                             WHERE a.student_id = sid AND o.status = 'ACCEPTED') THEN 'PLACED'
               ELSE 'UNPLACED' END::placement_status_t
     WHERE s.student_id = sid AND s.placement_status <> 'OPTED_OUT';
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_offer_status
AFTER INSERT OR UPDATE OF status OR DELETE ON offers
FOR EACH ROW EXECUTE FUNCTION fn_sync_placement_status();

-- ---------------------------------------------------------------------
-- (6) Training: capacity limit + attendance rule + auto certification.
--     The capacity check takes a ROW LOCK on the training (FOR UPDATE),
--     so two concurrent enrollments cannot both see "1 seat left".
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_training_enrollment_rules()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    t       training_programs%ROWTYPE;
    taken   INT;
BEGIN
    SELECT * INTO t FROM training_programs WHERE training_id = NEW.training_id FOR UPDATE;

    IF TG_OP = 'INSERT' THEN
        SELECT count(*) INTO taken FROM training_enrollments WHERE training_id = NEW.training_id;
        IF taken >= t.capacity THEN
            RAISE EXCEPTION 'Training "%" is full (% seats)', t.title, t.capacity
                  USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF NEW.sessions_attended > t.total_sessions THEN
        RAISE EXCEPTION 'Attendance % exceeds total sessions %', NEW.sessions_attended, t.total_sessions
              USING ERRCODE = 'check_violation';
    END IF;

    NEW.certified := (NEW.sessions_attended::NUMERIC / t.total_sessions >= 0.75)
                     AND COALESCE(NEW.final_score, 0) >= 60;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_training_enrollment
BEFORE INSERT OR UPDATE ON training_enrollments
FOR EACH ROW EXECUTE FUNCTION fn_training_enrollment_rules();

-- ---------------------------------------------------------------------
-- (7) Generic AUDIT trigger (log-based history, JSONB before/after image)
--     The app sets  SET LOCAL app.user_id = <id>  in every transaction.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_audit()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    o JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'password_hash' END;
    n JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'password_hash' END;
BEGIN
    -- skip no-op updates and pure bookkeeping changes (e.g. last_login_at on every login)
    IF TG_OP = 'UPDATE' AND (o - 'updated_at' - 'last_login_at') = (n - 'updated_at' - 'last_login_at') THEN
        RETURN NULL;
    END IF;
    INSERT INTO audit_log (table_name, operation, row_pk, old_data, new_data, changed_by)
    VALUES (TG_TABLE_NAME, TG_OP,
            COALESCE(n, o) ->> TG_ARGV[0],
            o, n,
            NULLIF(current_setting('app.user_id', true), '')::INT);
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_audit_users        AFTER INSERT OR UPDATE OR DELETE ON users            FOR EACH ROW EXECUTE FUNCTION fn_audit('user_id');
CREATE TRIGGER trg_audit_students     AFTER INSERT OR UPDATE OR DELETE ON students         FOR EACH ROW EXECUTE FUNCTION fn_audit('student_id');
CREATE TRIGGER trg_audit_companies    AFTER INSERT OR UPDATE OR DELETE ON companies        FOR EACH ROW EXECUTE FUNCTION fn_audit('company_id');
CREATE TRIGGER trg_audit_drives       AFTER INSERT OR UPDATE OR DELETE ON placement_drives FOR EACH ROW EXECUTE FUNCTION fn_audit('drive_id');
CREATE TRIGGER trg_audit_applications AFTER INSERT OR UPDATE OR DELETE ON applications     FOR EACH ROW EXECUTE FUNCTION fn_audit('application_id');
CREATE TRIGGER trg_audit_offers       AFTER INSERT OR UPDATE OR DELETE ON offers           FOR EACH ROW EXECUTE FUNCTION fn_audit('offer_id');
