-- =====================================================================
--  PLACEMENT CELL MANAGEMENT SYSTEM  —  01_schema.sql
--  PostgreSQL 14+   |   DDL (Data Definition Language)
--
--  Syllabus coverage in this file
--   Unit 1  ER/EER -> tables: strong & weak entities, generalization
--           (users -> admins / students / alumni), multivalued attributes
--           (student_skills), M:N relationships (applications,
--           drive_eligible_departments, training_enrollments), composite
--           attributes (name, address), derived attributes (age -> view).
--   Unit 2  SQL data types & literals, DDL (CREATE / ALTER), constraints.
--   Unit 3  Domains (CREATE DOMAIN), domain integrity (CHECK, NOT NULL,
--           ENUM types), entity integrity (PRIMARY KEY), referential
--           integrity (FOREIGN KEY ... ON DELETE CASCADE / RESTRICT /
--           SET NULL), keys (primary, candidate/UNIQUE, composite, foreign).
--   Every table below is in BCNF (see docs for the normalization proof).
-- =====================================================================

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
SET search_path = public;

-- ---------------------------------------------------------------------
-- 1. DOMAINS  (user-defined types with constraints = Domain Integrity)
-- ---------------------------------------------------------------------
CREATE DOMAIN email_t   AS VARCHAR(120)
    CHECK (VALUE ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$');
CREATE DOMAIN phone_t   AS CHAR(10)      CHECK (VALUE ~ '^[6-9][0-9]{9}$');
CREATE DOMAIN cgpa_t    AS NUMERIC(4,2)  CHECK (VALUE BETWEEN 0 AND 10);
CREATE DOMAIN percent_t AS NUMERIC(5,2)  CHECK (VALUE BETWEEN 0 AND 100);
CREATE DOMAIN lpa_t     AS NUMERIC(6,2)  CHECK (VALUE >= 0);          -- salary in Lakhs Per Annum
CREATE DOMAIN year_t    AS SMALLINT      CHECK (VALUE BETWEEN 2000 AND 2100);
CREATE DOMAIN pincode_t AS CHAR(6)       CHECK (VALUE ~ '^[1-9][0-9]{5}$');

-- ---------------------------------------------------------------------
-- 2. ENUMERATED TYPES (restrict an attribute to a fixed value set)
-- ---------------------------------------------------------------------
CREATE TYPE user_role          AS ENUM ('ADMIN', 'STUDENT', 'ALUMNI');
CREATE TYPE account_status     AS ENUM ('PENDING', 'ACTIVE', 'BLOCKED');
CREATE TYPE gender_t           AS ENUM ('MALE', 'FEMALE', 'OTHER');
CREATE TYPE placement_status_t AS ENUM ('UNPLACED', 'PLACED', 'OPTED_OUT');
CREATE TYPE job_type_t         AS ENUM ('FULL_TIME', 'INTERNSHIP', 'INTERNSHIP_PPO');
CREATE TYPE drive_status_t     AS ENUM ('DRAFT', 'OPEN', 'CLOSED', 'COMPLETED');
CREATE TYPE round_type_t       AS ENUM ('APTITUDE', 'CODING', 'GROUP_DISCUSSION', 'TECHNICAL', 'HR');
CREATE TYPE app_status_t       AS ENUM ('APPLIED', 'SHORTLISTED', 'IN_PROCESS', 'SELECTED', 'REJECTED', 'WITHDRAWN');
CREATE TYPE round_result_t     AS ENUM ('PENDING', 'PASSED', 'FAILED', 'ABSENT');
CREATE TYPE offer_status_t     AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED');
CREATE TYPE training_type_t    AS ENUM ('APTITUDE', 'TECHNICAL', 'SOFT_SKILLS', 'MOCK_INTERVIEW');
CREATE TYPE audience_t         AS ENUM ('ALL', 'STUDENT', 'ALUMNI');
CREATE TYPE skill_category_t   AS ENUM ('LANGUAGE', 'FRAMEWORK', 'DATABASE', 'CLOUD', 'CORE', 'SOFT');

-- ---------------------------------------------------------------------
-- 3. LOOKUP / MASTER TABLES
-- ---------------------------------------------------------------------
CREATE TABLE departments (
    dept_id     SMALLSERIAL  PRIMARY KEY,
    dept_code   VARCHAR(10)  NOT NULL UNIQUE,               -- candidate key
    dept_name   VARCHAR(80)  NOT NULL UNIQUE,               -- candidate key
    hod_name    VARCHAR(80),
    intake      SMALLINT     NOT NULL DEFAULT 60 CHECK (intake > 0)
);

CREATE TABLE skills (
    skill_id    SERIAL           PRIMARY KEY,
    skill_name  VARCHAR(40)      NOT NULL UNIQUE,
    category    skill_category_t NOT NULL
);

-- Single-row configuration table -> enterprise constraint parameters
CREATE TABLE placement_policy (
    policy_id            SMALLINT PRIMARY KEY DEFAULT 1 CHECK (policy_id = 1),
    dream_ctc_lpa        lpa_t    NOT NULL DEFAULT 12,      -- placed students may apply only to drives >= this
    upgrade_factor       NUMERIC(3,2) NOT NULL DEFAULT 1.50 CHECK (upgrade_factor >= 1),
    max_active_apps      SMALLINT NOT NULL DEFAULT 15 CHECK (max_active_apps > 0),
    academic_year        VARCHAR(9) NOT NULL DEFAULT '2026-27'
);

-- ---------------------------------------------------------------------
-- 4. GENERALIZATION / SPECIALIZATION (EER)
--    users (superclass)  --ISA-->  admins | students | alumni
--    Disjoint (a user has exactly one role) & total (every user has a role).
--    Mapping strategy: one table for superclass + one per subclass,
--    subclass PK = FK to superclass (shared primary key).
-- ---------------------------------------------------------------------
CREATE TABLE users (
    user_id       SERIAL          PRIMARY KEY,
    email         email_t         NOT NULL UNIQUE,
    password_hash VARCHAR(100)    NOT NULL,
    role          user_role       NOT NULL,
    status        account_status  NOT NULL DEFAULT 'PENDING',
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ     NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ     NOT NULL DEFAULT now()
);

CREATE TABLE admins (
    admin_id     INT          PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    full_name    VARCHAR(80)  NOT NULL,
    designation  VARCHAR(60)  NOT NULL DEFAULT 'Training & Placement Officer',
    phone        phone_t
);

CREATE TABLE students (
    student_id        INT                PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    roll_no           VARCHAR(15)        NOT NULL UNIQUE,     -- candidate key
    -- composite attribute "name"
    first_name        VARCHAR(40)        NOT NULL,
    middle_name       VARCHAR(40),
    last_name         VARCHAR(40)        NOT NULL,
    gender            gender_t           NOT NULL,
    dob               DATE               NOT NULL CHECK (dob < DATE '2010-01-01'),  -- age is DERIVED (see view)
    phone             phone_t,
    -- composite attribute "address"
    city              VARCHAR(40),
    state             VARCHAR(40),
    pincode           pincode_t,
    dept_id           SMALLINT           NOT NULL REFERENCES departments(dept_id) ON DELETE RESTRICT,
    batch_year        year_t             NOT NULL,            -- passing-out year
    cgpa              cgpa_t             NOT NULL,
    tenth_percent     percent_t          NOT NULL,
    twelfth_percent   percent_t,                              -- NULL for diploma lateral entry
    diploma_percent   percent_t,
    active_backlogs   SMALLINT           NOT NULL DEFAULT 0 CHECK (active_backlogs >= 0),
    resume_url        VARCHAR(255),
    linkedin_url      VARCHAR(255),
    placement_status  placement_status_t NOT NULL DEFAULT 'UNPLACED',  -- maintained by trigger
    CONSTRAINT chk_twelfth_or_diploma CHECK (twelfth_percent IS NOT NULL OR diploma_percent IS NOT NULL)
);

CREATE TABLE alumni (
    alumni_id        INT          PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    full_name        VARCHAR(80)  NOT NULL,
    dept_id          SMALLINT     NOT NULL REFERENCES departments(dept_id),
    passout_year     year_t       NOT NULL,
    current_company  VARCHAR(80)  NOT NULL,
    designation      VARCHAR(80)  NOT NULL,
    experience_years NUMERIC(3,1) NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
    city             VARCHAR(40),
    linkedin_url     VARCHAR(255),
    bio              TEXT,
    open_to_mentor   BOOLEAN      NOT NULL DEFAULT TRUE
);

-- Multivalued attribute "skills" of Student  ->  separate relation (1NF)
CREATE TABLE student_skills (
    student_id   INT      NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
    skill_id     INT      NOT NULL REFERENCES skills(skill_id)     ON DELETE CASCADE,
    proficiency  SMALLINT NOT NULL DEFAULT 3 CHECK (proficiency BETWEEN 1 AND 5),
    PRIMARY KEY (student_id, skill_id)                     -- composite key
);

-- ---------------------------------------------------------------------
-- 5. COMPANIES  (managed only by TnP admins)
-- ---------------------------------------------------------------------
CREATE TABLE companies (
    company_id    SERIAL        PRIMARY KEY,
    company_name  VARCHAR(80)   NOT NULL UNIQUE,
    industry      VARCHAR(50)   NOT NULL,
    company_type  VARCHAR(20)   NOT NULL DEFAULT 'PRODUCT'
                  CHECK (company_type IN ('PRODUCT', 'SERVICE', 'STARTUP', 'CORE', 'CONSULTING', 'BFSI')),
    website       VARCHAR(255),
    hq_city       VARCHAR(40),
    description   TEXT,
    created_by    INT           REFERENCES admins(admin_id) ON DELETE SET NULL,
    created_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- WEAK ENTITY: a contact person has no identity without its company.
-- Partial key = contact_no ; PK = (owner PK, partial key) ; CASCADE delete.
CREATE TABLE company_contacts (
    company_id    INT          NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
    contact_no    SMALLINT     NOT NULL CHECK (contact_no > 0),
    contact_name  VARCHAR(80)  NOT NULL,
    designation   VARCHAR(60),
    email         email_t,
    phone         phone_t,
    PRIMARY KEY (company_id, contact_no)
);

-- ---------------------------------------------------------------------
-- 6. PLACEMENT DRIVES (job openings)
-- ---------------------------------------------------------------------
CREATE TABLE placement_drives (
    drive_id          SERIAL          PRIMARY KEY,
    company_id        INT             NOT NULL REFERENCES companies(company_id) ON DELETE RESTRICT,
    job_title         VARCHAR(80)     NOT NULL,
    job_type          job_type_t      NOT NULL DEFAULT 'FULL_TIME',
    job_description   TEXT,
    location          VARCHAR(60)     NOT NULL,
    ctc_lpa           lpa_t           NOT NULL,
    stipend_monthly   INT             CHECK (stipend_monthly >= 0),
    -- eligibility criteria
    min_cgpa          cgpa_t          NOT NULL DEFAULT 0,
    max_backlogs      SMALLINT        NOT NULL DEFAULT 0 CHECK (max_backlogs >= 0),
    min_tenth         percent_t       NOT NULL DEFAULT 0,
    min_twelfth       percent_t       NOT NULL DEFAULT 0,
    eligible_batch    year_t          NOT NULL,
    openings          SMALLINT        NOT NULL DEFAULT 1 CHECK (openings > 0),
    -- schedule
    apply_deadline    TIMESTAMPTZ     NOT NULL,
    drive_date        DATE,
    status            drive_status_t  NOT NULL DEFAULT 'DRAFT',
    created_by        INT             REFERENCES admins(admin_id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ     NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ     NOT NULL DEFAULT now(),
    CONSTRAINT chk_internship_stipend CHECK (job_type = 'FULL_TIME' OR stipend_monthly IS NOT NULL),
    CONSTRAINT chk_drive_after_deadline CHECK (drive_date IS NULL OR drive_date >= apply_deadline::date)
);

-- M:N  drive <-> department (which branches may apply)
CREATE TABLE drive_eligible_departments (
    drive_id  INT      NOT NULL REFERENCES placement_drives(drive_id) ON DELETE CASCADE,
    dept_id   SMALLINT NOT NULL REFERENCES departments(dept_id)       ON DELETE CASCADE,
    PRIMARY KEY (drive_id, dept_id)
);

-- WEAK ENTITY: round n of a drive. PK = (drive_id, round_no)
CREATE TABLE drive_rounds (
    drive_id    INT           NOT NULL REFERENCES placement_drives(drive_id) ON DELETE CASCADE,
    round_no    SMALLINT      NOT NULL CHECK (round_no BETWEEN 1 AND 10),
    round_type  round_type_t  NOT NULL,
    round_name  VARCHAR(60)   NOT NULL,
    scheduled_at TIMESTAMPTZ,
    venue       VARCHAR(100),
    PRIMARY KEY (drive_id, round_no)
);

-- ---------------------------------------------------------------------
-- 7. APPLICATIONS (M:N  Student <-> Drive, relationship with attributes)
-- ---------------------------------------------------------------------
CREATE TABLE applications (
    application_id  SERIAL        PRIMARY KEY,
    student_id      INT           NOT NULL REFERENCES students(student_id)       ON DELETE CASCADE,
    drive_id        INT           NOT NULL REFERENCES placement_drives(drive_id) ON DELETE CASCADE,
    status          app_status_t  NOT NULL DEFAULT 'APPLIED',
    current_round   SMALLINT      NOT NULL DEFAULT 0,
    applied_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT uq_one_application UNIQUE (student_id, drive_id)   -- candidate key
);

-- Result of one application in one round.
-- NOTE (normalization): drive_id is NOT stored here because
-- application_id -> drive_id would be a PARTIAL dependency on the key
-- (application_id, round_no) and violate 2NF. The "round must exist for
-- that drive" rule is therefore enforced by a trigger (enterprise constraint).
CREATE TABLE round_results (
    application_id  INT             NOT NULL REFERENCES applications(application_id) ON DELETE CASCADE,
    round_no        SMALLINT        NOT NULL,
    result          round_result_t  NOT NULL DEFAULT 'PENDING',
    score           NUMERIC(5,2)    CHECK (score BETWEEN 0 AND 100),
    remarks         VARCHAR(200),
    evaluated_by    INT             REFERENCES admins(admin_id) ON DELETE SET NULL,
    evaluated_at    TIMESTAMPTZ     NOT NULL DEFAULT now(),
    PRIMARY KEY (application_id, round_no)
);

-- 1:1 with a SELECTED application (created automatically by trigger)
CREATE TABLE offers (
    offer_id        SERIAL          PRIMARY KEY,
    application_id  INT             NOT NULL UNIQUE REFERENCES applications(application_id) ON DELETE CASCADE,
    ctc_lpa         lpa_t           NOT NULL,
    offer_date      DATE            NOT NULL DEFAULT CURRENT_DATE,
    joining_date    DATE,
    respond_by      DATE            NOT NULL DEFAULT (CURRENT_DATE + 7),
    status          offer_status_t  NOT NULL DEFAULT 'PENDING',
    responded_at    TIMESTAMPTZ,
    CONSTRAINT chk_joining_after_offer CHECK (joining_date IS NULL OR joining_date >= offer_date)
);

-- ---------------------------------------------------------------------
-- 8. TRAINING
-- ---------------------------------------------------------------------
CREATE TABLE training_programs (
    training_id     SERIAL          PRIMARY KEY,
    title           VARCHAR(100)    NOT NULL,
    training_type   training_type_t NOT NULL,
    trainer         VARCHAR(80),
    description     TEXT,
    start_date      DATE            NOT NULL,
    end_date        DATE            NOT NULL,
    total_sessions  SMALLINT        NOT NULL CHECK (total_sessions > 0),
    capacity        SMALLINT        NOT NULL CHECK (capacity > 0),
    created_by      INT             REFERENCES admins(admin_id) ON DELETE SET NULL,
    CONSTRAINT chk_training_dates CHECK (end_date >= start_date)
);

CREATE TABLE training_enrollments (
    student_id         INT       NOT NULL REFERENCES students(student_id)            ON DELETE CASCADE,
    training_id        INT       NOT NULL REFERENCES training_programs(training_id)  ON DELETE CASCADE,
    sessions_attended  SMALLINT  NOT NULL DEFAULT 0 CHECK (sessions_attended >= 0),
    final_score        NUMERIC(5,2) CHECK (final_score BETWEEN 0 AND 100),
    certified          BOOLEAN   NOT NULL DEFAULT FALSE,
    enrolled_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, training_id)
);

-- ---------------------------------------------------------------------
-- 9. NOTICES & AUDIT
-- ---------------------------------------------------------------------
CREATE TABLE notices (
    notice_id    SERIAL       PRIMARY KEY,
    title        VARCHAR(120) NOT NULL,
    body         TEXT         NOT NULL,
    audience     audience_t   NOT NULL DEFAULT 'ALL',
    dept_id      SMALLINT     REFERENCES departments(dept_id) ON DELETE CASCADE,  -- NULL = all depts
    is_pinned    BOOLEAN      NOT NULL DEFAULT FALSE,
    posted_by    INT          REFERENCES admins(admin_id) ON DELETE SET NULL,
    posted_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ,
    CONSTRAINT chk_notice_expiry CHECK (expires_at IS NULL OR expires_at > posted_at)
);

-- Filled ONLY by triggers (log-based history of every change)
CREATE TABLE audit_log (
    log_id      BIGSERIAL    PRIMARY KEY,
    table_name  VARCHAR(40)  NOT NULL,
    operation   CHAR(6)      NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
    row_pk      TEXT         NOT NULL,
    old_data    JSONB,
    new_data    JSONB,
    changed_by  INT,                          -- app user id, read from session variable
    db_user     NAME         NOT NULL DEFAULT current_user,
    txid        BIGINT       NOT NULL DEFAULT txid_current(),
    changed_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 10. LAB TABLES (used only by the Transactions Lab demos)
-- ---------------------------------------------------------------------
CREATE TABLE lab_accounts (               -- bank-transfer demo (Atomicity / Consistency)
    account_no  INT          PRIMARY KEY,
    holder      VARCHAR(40)  NOT NULL,
    balance     NUMERIC(12,2) NOT NULL CHECK (balance >= 0)
);

CREATE TABLE lab_seats (                  -- race-condition / locking demo
    slot_id     INT          PRIMARY KEY,
    title       VARCHAR(40)  NOT NULL,
    capacity    INT          NOT NULL
);

CREATE TABLE lab_bookings (
    booking_id  SERIAL       PRIMARY KEY,
    slot_id     INT          NOT NULL REFERENCES lab_seats(slot_id) ON DELETE CASCADE,
    booked_by   VARCHAR(40)  NOT NULL,
    booked_at   TIMESTAMPTZ  NOT NULL DEFAULT clock_timestamp()
);

-- ---------------------------------------------------------------------
-- 11. INDEXES  (B-tree by default; justify each with EXPLAIN ANALYZE)
-- ---------------------------------------------------------------------
CREATE INDEX idx_students_dept_batch   ON students (dept_id, batch_year);          -- composite
CREATE INDEX idx_students_status       ON students (placement_status);
CREATE INDEX idx_students_lower_name   ON students (lower(first_name || ' ' || last_name)); -- expression index
CREATE INDEX idx_drives_company        ON placement_drives (company_id);
CREATE INDEX idx_drives_open           ON placement_drives (apply_deadline) WHERE status = 'OPEN'; -- partial
CREATE INDEX idx_apps_drive_status     ON applications (drive_id, status);
CREATE INDEX idx_apps_student          ON applications (student_id);
CREATE INDEX idx_offers_status         ON offers (status);
CREATE INDEX idx_audit_table_time      ON audit_log (table_name, changed_at DESC);
CREATE INDEX idx_audit_new_data        ON audit_log USING GIN (new_data);           -- GIN on JSONB
CREATE INDEX idx_notices_posted        ON notices (posted_at DESC);

-- Documentation stored inside the catalog (shows up in \d+)
COMMENT ON TABLE  users            IS 'Superclass of the EER generalization (ADMIN | STUDENT | ALUMNI)';
COMMENT ON TABLE  company_contacts IS 'Weak entity identified by (company_id, contact_no)';
COMMENT ON TABLE  drive_rounds     IS 'Weak entity identified by (drive_id, round_no)';
COMMENT ON COLUMN students.placement_status IS 'Maintained by trigger trg_offer_status -> fn_sync_placement_status';
