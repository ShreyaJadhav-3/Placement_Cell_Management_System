-- =====================================================================
--  07_syllabus_queries.sql — every DBMS syllabus topic as a query on
--  this project's database. Generated from backend/src/lab/catalog.js
--  (the same queries run on the "DBMS Lab" page). Read-only; safe to run.
-- =====================================================================


-- #####################################################################
-- Unit 1 · ER & EER Model
-- #####################################################################

-- ---------------------------------------------------------------------
-- Generalization / Specialization (EER): One superclass, three subclasses
--   users is the superclass; admins, students and alumni are disjoint, total specializations.
--   Each subclass PK is also an FK to users (shared primary key mapping). The LEFT JOINs show
--   every user appears in exactly one subclass.
-- ---------------------------------------------------------------------
SELECT u.role,
       count(*)                     AS users,
       count(a.admin_id)            AS in_admins,
       count(s.student_id)          AS in_students,
       count(al.alumni_id)          AS in_alumni
  FROM users u
  LEFT JOIN admins   a  ON a.admin_id   = u.user_id
  LEFT JOIN students s  ON s.student_id = u.user_id
  LEFT JOIN alumni   al ON al.alumni_id = u.user_id
 GROUP BY u.role;

-- ---------------------------------------------------------------------
-- Weak entity: company_contacts depends on companies
--   A contact person has no key of its own: it is identified by the owner key company_id plus
--   the partial key contact_no. ON DELETE CASCADE expresses existence dependency (identifying
--   relationship).
-- ---------------------------------------------------------------------
SELECT c.company_name, cc.contact_no AS partial_key, cc.contact_name, cc.designation, cc.email
  FROM companies c
  JOIN company_contacts cc ON cc.company_id = c.company_id
 ORDER BY c.company_name, cc.contact_no
 LIMIT 15;

-- ---------------------------------------------------------------------
-- Multivalued attribute: Skills of a student
--   A student has many skills, so skills cannot be a column (violates 1NF). ER→table rule: a
--   multivalued attribute becomes its own relation with PK (student_id, skill_id).
-- ---------------------------------------------------------------------
SELECT s.roll_no, s.first_name,
       string_agg(k.skill_name || ' (' || ss.proficiency || ')', ', ' ORDER BY ss.proficiency DESC) AS skills
  FROM students s
  JOIN student_skills ss ON ss.student_id = s.student_id
  JOIN skills k          ON k.skill_id   = ss.skill_id
 GROUP BY s.student_id
 ORDER BY s.roll_no
 LIMIT 10;

-- ---------------------------------------------------------------------
-- Composite & derived attributes: Name/address are composite, age is derived
--   name = (first, middle, last) and address = (city, state, pincode) are stored as separate
--   columns. Age is computed from dob when needed instead of being stored, which avoids update
--   anomalies.
-- ---------------------------------------------------------------------
SELECT roll_no,
       fn_full_name(first_name, middle_name, last_name) AS name,        -- composite
       concat_ws(', ', city, state, pincode)            AS address,     -- composite
       dob,
       fn_age(dob)                                      AS age          -- derived
  FROM students
 ORDER BY roll_no
 LIMIT 10;

-- ---------------------------------------------------------------------
-- M:N relationship with attributes: Student APPLIES-TO Drive
--   applications is the relationship set between students and placement_drives. It has its own
--   attributes (status, applied_at) and a candidate key (student_id, drive_id).
-- ---------------------------------------------------------------------
SELECT s.roll_no, c.company_name, d.job_title, a.status, a.applied_at::date
  FROM applications a
  JOIN students s         ON s.student_id = a.student_id
  JOIN placement_drives d ON d.drive_id   = a.drive_id
  JOIN companies c        ON c.company_id = d.company_id
 ORDER BY a.applied_at DESC
 LIMIT 10;

-- ---------------------------------------------------------------------
-- Cardinality & participation: Checking mapping cardinalities with data
--   Company–Drive is 1:N (a drive belongs to exactly one company: total participation).
--   Application–Offer is 1:1 (UNIQUE application_id in offers). This query verifies both from
--   the data.
-- ---------------------------------------------------------------------
SELECT 'drives per company'        AS relationship, min(n), max(n), round(avg(n), 2) AS avg
  FROM (SELECT count(d.drive_id) n FROM companies c LEFT JOIN placement_drives d USING (company_id) GROUP BY c.company_id) x
UNION ALL
SELECT 'offers per application', min(n), max(n), round(avg(n), 2)
  FROM (SELECT count(o.offer_id) n FROM applications a LEFT JOIN offers o USING (application_id) GROUP BY a.application_id) y;


-- #####################################################################
-- Unit 2 · SQL
-- #####################################################################

-- ---------------------------------------------------------------------
-- DDL: CREATE DOMAIN / TYPE / TABLE   [reference only]
--   Data Definition Language defines the schema. Shown for reference (from 01_schema.sql); the
--   Lab runs read-only.
-- ---------------------------------------------------------------------
/*
CREATE DOMAIN cgpa_t AS NUMERIC(4,2) CHECK (VALUE BETWEEN 0 AND 10);
CREATE TYPE app_status_t AS ENUM ('APPLIED','SHORTLISTED','IN_PROCESS','SELECTED','REJECTED','WITHDRAWN');

CREATE TABLE applications (
    application_id SERIAL PRIMARY KEY,
    student_id     INT NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
    drive_id       INT NOT NULL REFERENCES placement_drives(drive_id) ON DELETE CASCADE,
    status         app_status_t NOT NULL DEFAULT 'APPLIED',
    applied_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_one_application UNIQUE (student_id, drive_id)
);

ALTER TABLE students ADD COLUMN linkedin_url VARCHAR(255);     -- modify
ALTER TABLE students ALTER COLUMN cgpa TYPE cgpa_t;            -- change type
DROP TABLE IF EXISTS temp_upload;                              -- delete
*/

-- ---------------------------------------------------------------------
-- DML: INSERT / UPDATE / DELETE used by the app   [reference only]
--   Data Manipulation Language. These are the exact statements the API runs (with $1, $2
--   placeholders to prevent SQL injection).
-- ---------------------------------------------------------------------
/*
INSERT INTO applications (student_id, drive_id) VALUES ($1, $2) RETURNING *;

UPDATE applications SET status = 'SHORTLISTED'
 WHERE drive_id = $1 AND application_id = ANY($2::int[]) AND status = 'APPLIED';

UPDATE students SET cgpa = $2 WHERE student_id = $1;

DELETE FROM placement_drives WHERE drive_id = $1 AND status = 'DRAFT';

-- UPSERT
INSERT INTO round_results (application_id, round_no, result, score)
VALUES ($1, $2, $3, $4)
ON CONFLICT (application_id, round_no) DO UPDATE SET result = EXCLUDED.result, score = EXCLUDED.score;
*/

-- ---------------------------------------------------------------------
-- DCL & TCL: GRANT / REVOKE / COMMIT / ROLLBACK / SAVEPOINT   [reference only]
--   DCL controls who can do what (05_dcl.sql). TCL groups statements into transactions (see
--   the offer-acceptance code in routes/applications.js).
-- ---------------------------------------------------------------------
/*
-- DCL
CREATE ROLE pcms_report NOLOGIN;
GRANT SELECT ON v_dept_placement_stats, v_company_stats TO pcms_report;
GRANT UPDATE (status) ON users TO pcms_admin;          -- column-level
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;

-- TCL
BEGIN;
  SELECT * FROM students WHERE student_id = 7 FOR UPDATE;
  SAVEPOINT before_upgrade;
  UPDATE offers SET status = 'DECLINED' WHERE offer_id = 11;
  -- ROLLBACK TO SAVEPOINT before_upgrade;   (undo only part of the work)
  UPDATE offers SET status = 'ACCEPTED' WHERE offer_id = 42;
COMMIT;      -- or ROLLBACK;
*/

-- ---------------------------------------------------------------------
-- SELECT, operators & predicates: Comparison, BETWEEN, LIKE, IN, IS NULL
--   Basic SELECT with WHERE predicates: BETWEEN (range), ILIKE (pattern), IN (list), IS NULL
--   (missing value), AND/OR/NOT.
-- ---------------------------------------------------------------------
SELECT roll_no, first_name, last_name, cgpa, city, twelfth_percent
  FROM students
 WHERE cgpa BETWEEN 8.0 AND 9.5
   AND last_name ILIKE 'P%'
   AND (city IN ('Pune', 'Mumbai', 'Nashik')
        OR twelfth_percent IS NULL)      -- diploma students
 ORDER BY cgpa DESC
 LIMIT 15;

-- ---------------------------------------------------------------------
-- Data types & literals: Typed literals and casting
--   String, numeric, boolean, date, interval, array, JSON and enum literals, plus explicit
--   CAST and :: casts.
-- ---------------------------------------------------------------------
SELECT 'Placement'::TEXT              AS text_literal,
       42::SMALLINT                    AS smallint_literal,
       8.75::NUMERIC(4,2)              AS numeric_literal,
       TRUE                            AS boolean_literal,
       DATE '2027-01-15'               AS date_literal,
       now() + INTERVAL '7 days'       AS timestamp_plus_interval,
       ARRAY['CSE','IT']               AS array_literal,
       '{"ctc": 12.5}'::JSONB          AS json_literal,
       'SELECTED'::app_status_t        AS enum_literal,
       CAST('2026' AS INT) + 1         AS cast_example;

-- ---------------------------------------------------------------------
-- Aggregate functions + GROUP BY / HAVING: Department-wise statistics, only departments above 50 % placed
--   COUNT, AVG, MAX, MIN with GROUP BY; HAVING filters groups (WHERE filters rows before
--   grouping). FILTER is a conditional aggregate.
-- ---------------------------------------------------------------------
SELECT d.dept_code,
       count(*)                                              AS students,
       count(*) FILTER (WHERE s.placement_status = 'PLACED') AS placed,
       round(avg(s.cgpa), 2)                                 AS avg_cgpa,
       max(s.cgpa)                                           AS top_cgpa,
       min(s.cgpa)                                           AS lowest_cgpa
  FROM students s
  JOIN departments d ON d.dept_id = s.dept_id
 WHERE s.batch_year = 2026
 GROUP BY d.dept_code
HAVING count(*) FILTER (WHERE s.placement_status = 'PLACED') * 2 > count(*)
 ORDER BY placed DESC;

-- ---------------------------------------------------------------------
-- Joins · INNER: Who got offers from which company
--   An INNER JOIN keeps only matching rows from both sides. Five tables are joined along their
--   foreign keys.
-- ---------------------------------------------------------------------
SELECT s.roll_no, s.first_name, c.company_name, d.job_title, o.ctc_lpa, o.status
  FROM offers o
  INNER JOIN applications a      ON a.application_id = o.application_id
  INNER JOIN students s          ON s.student_id     = a.student_id
  INNER JOIN placement_drives d  ON d.drive_id       = a.drive_id
  INNER JOIN companies c         ON c.company_id     = d.company_id
 ORDER BY o.ctc_lpa DESC
 LIMIT 15;

-- ---------------------------------------------------------------------
-- Joins · LEFT / RIGHT / FULL OUTER: Every company, with or without drives
--   LEFT OUTER keeps all rows of the left table, filling NULLs where there is no match. A FULL
--   OUTER JOIN keeps unmatched rows of both sides.
-- ---------------------------------------------------------------------
SELECT c.company_name, d.job_title, d.status
  FROM companies c
  LEFT OUTER JOIN placement_drives d ON d.company_id = c.company_id
 ORDER BY c.company_name;

-- FULL OUTER: departments vs drives that target them
-- SELECT dp.dept_code, e.drive_id
--   FROM departments dp FULL OUTER JOIN drive_eligible_departments e ON e.dept_id = dp.dept_id;

-- ---------------------------------------------------------------------
-- Joins · SELF join & tuple variables: Pairs of classmates from the same city
--   A table joined with itself needs tuple variables (aliases s1, s2). s1.student_id <
--   s2.student_id avoids duplicate and mirror pairs.
-- ---------------------------------------------------------------------
SELECT s1.first_name || ' ' || s1.last_name AS student_1,
       s2.first_name || ' ' || s2.last_name AS student_2,
       s1.city, d.dept_code
  FROM students s1
  JOIN students s2   ON s1.city = s2.city
                    AND s1.dept_id = s2.dept_id
                    AND s1.batch_year = s2.batch_year
                    AND s1.student_id < s2.student_id
  JOIN departments d ON d.dept_id = s1.dept_id
 WHERE s1.batch_year = 2027
 LIMIT 12;

-- ---------------------------------------------------------------------
-- Joins · NATURAL, USING, CROSS: Join variants
--   USING joins on same-named columns and shows them once. NATURAL JOIN does that for all
--   same-named columns (risky if schemas change). CROSS JOIN is the Cartesian product.
-- ---------------------------------------------------------------------
SELECT dept_code, batch_year, count(*) AS students
  FROM students JOIN departments USING (dept_id)
 GROUP BY dept_code, batch_year
 ORDER BY dept_code, batch_year;

-- CROSS JOIN: every department x every round type (6 x 5 = 30 rows)
-- SELECT d.dept_code, t.rt FROM departments d CROSS JOIN unnest(enum_range(NULL::round_type_t)) AS t(rt);

-- ---------------------------------------------------------------------
-- Set operations · UNION: One mailing list of every person
--   UNION merges results and removes duplicates (UNION ALL keeps them). Both SELECTs must be
--   union-compatible: same number and types of columns.
-- ---------------------------------------------------------------------
SELECT email, 'Student' AS type FROM users WHERE role = 'STUDENT' AND status = 'ACTIVE'
UNION
SELECT email, 'Alumni'          FROM users WHERE role = 'ALUMNI'  AND status = 'ACTIVE'
UNION
SELECT email, 'Company HR'      FROM company_contacts WHERE email IS NOT NULL
ORDER BY type, email
LIMIT 20;

-- ---------------------------------------------------------------------
-- Set operations · INTERSECT: Applied to BOTH Accenture and Barclays
--   INTERSECT returns rows that appear in both result sets.
-- ---------------------------------------------------------------------
SELECT a.student_id FROM applications a JOIN placement_drives d USING (drive_id)
  JOIN companies c USING (company_id) WHERE c.company_name = 'Accenture'
INTERSECT
SELECT a.student_id FROM applications a JOIN placement_drives d USING (drive_id)
  JOIN companies c USING (company_id) WHERE c.company_name = 'Barclays';

-- ---------------------------------------------------------------------
-- Set operations · EXCEPT: Active 2027 students who never applied anywhere
--   EXCEPT (MINUS in Oracle) returns rows of the first query that are not in the second. TnP
--   uses this to find students who need follow-up.
-- ---------------------------------------------------------------------
SELECT s.student_id, s.roll_no, s.first_name FROM students s
  JOIN users u ON u.user_id = s.student_id
 WHERE s.batch_year = 2027 AND u.status = 'ACTIVE'
EXCEPT
SELECT s.student_id, s.roll_no, s.first_name FROM students s
  JOIN applications a ON a.student_id = s.student_id
ORDER BY roll_no;

-- ---------------------------------------------------------------------
-- Set membership · IN / NOT IN: Students placed in BFSI companies
--   IN tests membership in the result of a sub-query. NOT IN is the complement (careful: NOT
--   IN with a NULL in the list returns no rows; prefer NOT EXISTS).
-- ---------------------------------------------------------------------
SELECT roll_no, first_name, last_name
  FROM students
 WHERE student_id IN (SELECT a.student_id
                        FROM offers o
                        JOIN applications a USING (application_id)
                        JOIN placement_drives d USING (drive_id)
                        JOIN companies c USING (company_id)
                       WHERE c.company_type = 'BFSI' AND o.status = 'ACCEPTED')
 ORDER BY roll_no;

-- ---------------------------------------------------------------------
-- Set comparison · SOME / ANY / ALL: CGPA better than every MECH student
--   > ALL (sub-query) is true when the value beats every value returned. > SOME / ANY is true
--   if it beats at least one.
-- ---------------------------------------------------------------------
SELECT s.roll_no, s.first_name, d.dept_code, s.cgpa
  FROM students s JOIN departments d USING (dept_id)
 WHERE s.batch_year = 2027
   AND s.cgpa > ALL (SELECT cgpa FROM students
                      WHERE batch_year = 2027
                        AND dept_id = (SELECT dept_id FROM departments WHERE dept_code = 'MECH'))
 ORDER BY s.cgpa DESC;

-- > SOME: better than at least one CSE student
-- SELECT count(*) FROM students WHERE cgpa > SOME (SELECT cgpa FROM students WHERE dept_id = 1);

-- ---------------------------------------------------------------------
-- EXISTS / NOT EXISTS: Drives where nobody has been selected yet
--   EXISTS returns true as soon as the sub-query finds one row. NOT EXISTS is safe with NULLs,
--   unlike NOT IN.
-- ---------------------------------------------------------------------
SELECT d.drive_id, c.company_name, d.job_title, d.status
  FROM placement_drives d JOIN companies c USING (company_id)
 WHERE d.status <> 'DRAFT'
   AND NOT EXISTS (SELECT 1 FROM applications a
                    WHERE a.drive_id = d.drive_id AND a.status = 'SELECTED')
 ORDER BY d.drive_id;

-- ---------------------------------------------------------------------
-- Nested query · correlated sub-query: Students above their own department average
--   The inner query references the outer row (s.dept_id), so it is re-evaluated per student.
-- ---------------------------------------------------------------------
SELECT s.roll_no, s.first_name, d.dept_code, s.cgpa,
       (SELECT round(avg(x.cgpa), 2) FROM students x
         WHERE x.dept_id = s.dept_id AND x.batch_year = s.batch_year) AS dept_avg
  FROM students s JOIN departments d USING (dept_id)
 WHERE s.batch_year = 2027
   AND s.cgpa > (SELECT avg(x.cgpa) FROM students x
                  WHERE x.dept_id = s.dept_id AND x.batch_year = s.batch_year)
 ORDER BY d.dept_code, s.cgpa DESC
 LIMIT 20;

-- ---------------------------------------------------------------------
-- Nested query · sub-query in FROM: Highest package per company
--   A sub-query in FROM (derived table) is computed first and then joined like a table.
-- ---------------------------------------------------------------------
SELECT c.company_name, best.max_ctc, best.offers
  FROM companies c
  JOIN (SELECT d.company_id, max(o.ctc_lpa) AS max_ctc, count(*) AS offers
          FROM offers o JOIN applications a USING (application_id)
          JOIN placement_drives d USING (drive_id)
         WHERE o.status <> 'REVOKED'
         GROUP BY d.company_id) AS best
    ON best.company_id = c.company_id
 ORDER BY best.max_ctc DESC;

-- ---------------------------------------------------------------------
-- WITH (CTE) & recursive CTE: Second-highest CTC, and a placement calendar
--   A Common Table Expression names a sub-query. A RECURSIVE CTE repeats until no new rows
--   appear — here it builds the next 6 weeks and counts drives per week.
-- ---------------------------------------------------------------------
WITH ranked AS (
    SELECT DISTINCT ctc_lpa, DENSE_RANK() OVER (ORDER BY ctc_lpa DESC) AS r
      FROM offers WHERE status = 'ACCEPTED'
)
SELECT 'Second highest accepted CTC' AS label, ctc_lpa::text AS value FROM ranked WHERE r = 2
UNION ALL
SELECT 'Week of ' || to_char(w.wk, 'DD Mon'), count(d.drive_id)::text
  FROM (WITH RECURSIVE weeks(wk) AS (
            SELECT date_trunc('week', CURRENT_DATE)::date
            UNION ALL
            SELECT (wk + 7)::date FROM weeks WHERE wk < CURRENT_DATE + 35)
        SELECT wk FROM weeks) w
  LEFT JOIN placement_drives d ON d.drive_date >= w.wk AND d.drive_date < w.wk + 7
 GROUP BY w.wk;

-- ---------------------------------------------------------------------
-- Window functions: Rank students inside each department
--   Window functions compute over a partition without collapsing rows: RANK leaves gaps,
--   DENSE_RANK does not, ROW_NUMBER is unique, NTILE splits into buckets, LAG reads the
--   previous row.
-- ---------------------------------------------------------------------
SELECT roll_no, full_name, dept_code, cgpa, dept_rank, overall_dense_rank, quartile, percentile
  FROM v_student_rankings
 WHERE batch_year = 2027 AND dept_rank <= 3
 ORDER BY dept_code, dept_rank;

-- ---------------------------------------------------------------------
-- SQL functions: String, numeric, date and conditional functions
--   Built-in functions plus our own stored functions (fn_full_name, fn_age,
--   fn_check_eligibility).
-- ---------------------------------------------------------------------
SELECT upper(s.roll_no)                                AS upper_fn,
       initcap(s.first_name || ' ' || s.last_name)      AS initcap_fn,
       length(s.last_name)                              AS length_fn,
       substring(s.roll_no FROM 3 FOR 3)                AS branch_from_roll,
       round(s.cgpa * 9.5, 1)                           AS approx_percentage,
       extract(YEAR FROM s.dob)                         AS birth_year,
       age(CURRENT_DATE, s.dob)                         AS exact_age,
       COALESCE(s.twelfth_percent, s.diploma_percent)   AS coalesce_fn,
       CASE WHEN s.cgpa >= 9 THEN 'Distinction' WHEN s.cgpa >= 7.5 THEN 'First class' ELSE 'Pass' END AS case_expr,
       fn_check_eligibility(s.student_id, (SELECT max(drive_id) FROM placement_drives WHERE status = 'OPEN')) AS eligibility
  FROM students s
 WHERE s.batch_year = 2027
 LIMIT 10;

-- ---------------------------------------------------------------------
-- Ordering of tuples: ORDER BY with multiple keys and NULLS LAST
--   Sort by several columns; NULLS FIRST / LAST controls where missing values go; LIMIT /
--   OFFSET implements pagination.
-- ---------------------------------------------------------------------
SELECT roll_no, first_name, batch_year, cgpa, twelfth_percent
  FROM students
 ORDER BY batch_year DESC, cgpa DESC, twelfth_percent DESC NULLS LAST, roll_no
 LIMIT 10 OFFSET 10;          -- page 2 with page size 10;

-- ---------------------------------------------------------------------
-- Views: Querying a view
--   v_dept_placement_stats hides a 3-table join + aggregation behind a simple name. Views give
--   logical data independence and security (grant the view, not the table).
-- ---------------------------------------------------------------------
SELECT * FROM v_dept_placement_stats ORDER BY batch_year DESC, placement_pct DESC;

-- ---------------------------------------------------------------------
-- Updating through views: Updatable view WITH CHECK OPTION   [reference only]
--   A view on a single table without aggregates is updatable: PostgreSQL rewrites the UPDATE
--   onto the base table. WITH CHECK OPTION rejects changes that would make the row leave the
--   view.
-- ---------------------------------------------------------------------
/*
CREATE VIEW v_open_drives AS
SELECT drive_id, company_id, job_title, ctc_lpa, min_cgpa, apply_deadline, status
  FROM placement_drives WHERE status = 'OPEN'
WITH CHECK OPTION;

UPDATE v_open_drives SET ctc_lpa = 19 WHERE drive_id = 16;        -- OK, rewritten to base table
UPDATE v_open_drives SET status = 'CLOSED' WHERE drive_id = 16;   -- ERROR: violates check option

DROP VIEW IF EXISTS v_tmp;                                         -- dropping a view
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_batch_summary;           -- materialized view
*/

-- ---------------------------------------------------------------------
-- Materialized view: Stored batch summary
--   A materialized view stores its result physically; it is fast to read but must be
--   refreshed. Used for the public landing-page statistics.
-- ---------------------------------------------------------------------
SELECT * FROM mv_batch_summary ORDER BY batch_year DESC;

-- ---------------------------------------------------------------------
-- Indexes: Using an index (EXPLAIN)
--   EXPLAIN shows the plan the optimizer picked. idx_apps_drive_status is a composite B-tree
--   index; with it the planner can avoid scanning the whole applications table.
-- ---------------------------------------------------------------------
EXPLAIN (COSTS OFF)
SELECT application_id, status
  FROM applications
 WHERE drive_id = 12 AND status = 'SELECTED';

-- ---------------------------------------------------------------------
-- Indexes: Every index in the schema
--   B-tree (default), partial (WHERE status = OPEN), expression (lower(name)), composite and
--   GIN (on JSONB) indexes, read from the system catalog.
-- ---------------------------------------------------------------------
SELECT tablename, indexname, indexdef
  FROM pg_indexes
 WHERE schemaname = 'public' AND indexname LIKE 'idx_%'
 ORDER BY tablename, indexname;


-- #####################################################################
-- Unit 3 · Relational Database Design
-- #####################################################################

-- ---------------------------------------------------------------------
-- Codd's rules · Rule 4 (active online catalog): The schema is queryable with SQL itself
--   Rule 4: the database description is stored in tables and queried with the same language as
--   the data. information_schema is that catalog.
-- ---------------------------------------------------------------------
SELECT table_name, count(*) AS columns,
       sum(CASE WHEN is_nullable = 'NO' THEN 1 ELSE 0 END) AS not_null_columns
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND table_name NOT LIKE 'v\_%' AND table_name NOT LIKE 'lab\_%' AND table_name NOT LIKE 'mv\_%'
 GROUP BY table_name
 ORDER BY table_name;

-- ---------------------------------------------------------------------
-- Codd's rules · Rule 1 & 2 (information, guaranteed access): Any value = table + primary key + column
--   Rule 1: all information is in tables. Rule 2: every value is reachable by naming the
--   table, the primary key value and the column. No pointers, no record positions.
-- ---------------------------------------------------------------------
SELECT cgpa FROM students WHERE student_id = (SELECT user_id FROM users WHERE email = 'student@college.edu');

-- ---------------------------------------------------------------------
-- Codd's rules · Rule 3 (systematic NULLs): NULL means "unknown / not applicable"
--   Rule 3: NULL is handled the same way for every type. Diploma students have NULL 12th %.
--   Note NULL = NULL is not TRUE; use IS NULL / IS DISTINCT FROM.
-- ---------------------------------------------------------------------
SELECT count(*)                                          AS total,
       count(twelfth_percent)                            AS with_12th,       -- count(col) skips NULLs
       count(*) - count(twelfth_percent)                 AS diploma_students,
       (NULL = NULL)                                     AS null_equals_null,
       (NULL IS NOT DISTINCT FROM NULL)                  AS null_is_not_distinct
  FROM students;

-- ---------------------------------------------------------------------
-- Domains & domain integrity: User-defined domains
--   A domain is a data type plus constraints, reused by many columns. Inserting CGPA 11 into
--   any cgpa_t column fails at the database level.
-- ---------------------------------------------------------------------
SELECT domain_name, data_type, character_maximum_length, numeric_precision, numeric_scale,
       (SELECT string_agg(pg_get_constraintdef(c.oid), ' ; ')
          FROM pg_constraint c JOIN pg_type t ON t.oid = c.contypid
         WHERE t.typname = d.domain_name) AS rule
  FROM information_schema.domains d
 WHERE domain_schema = 'public'
 ORDER BY domain_name;

-- ---------------------------------------------------------------------
-- Entity, referential & domain integrity: Every constraint in the schema
--   p = PRIMARY KEY (entity integrity), f = FOREIGN KEY (referential integrity), u = UNIQUE
--   (candidate key), c = CHECK (domain / semantic integrity).
-- ---------------------------------------------------------------------
SELECT conrelid::regclass AS table_name,
       CASE contype WHEN 'p' THEN 'PRIMARY KEY' WHEN 'f' THEN 'FOREIGN KEY'
                    WHEN 'u' THEN 'UNIQUE' WHEN 'c' THEN 'CHECK' END AS kind,
       conname,
       pg_get_constraintdef(oid) AS definition
  FROM pg_constraint
 WHERE connamespace = 'public'::regnamespace AND conrelid <> 0
   AND conrelid::regclass::text NOT LIKE 'lab\_%'
 ORDER BY table_name, kind;

-- ---------------------------------------------------------------------
-- Referential actions: ON DELETE CASCADE / RESTRICT / SET NULL
--   CASCADE: delete children with the parent (weak entities). RESTRICT: refuse (cannot delete
--   a company that has drives). SET NULL: keep the row but forget the reference (who created
--   it).
-- ---------------------------------------------------------------------
SELECT conrelid::regclass AS child, confrelid::regclass AS parent, conname,
       CASE confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'r' THEN 'RESTRICT'
                        WHEN 'n' THEN 'SET NULL' WHEN 'a' THEN 'NO ACTION' END AS on_delete
  FROM pg_constraint
 WHERE contype = 'f' AND connamespace = 'public'::regnamespace
   AND conrelid::regclass::text NOT LIKE 'lab\_%'
 ORDER BY on_delete, child;

-- ---------------------------------------------------------------------
-- Enterprise constraints (triggers): Business rules enforced inside the DBMS
--   Rules that span tables cannot be CHECK constraints, so they are triggers: eligibility,
--   dream-company policy, round order, training capacity, subclass role, audit.
-- ---------------------------------------------------------------------
SELECT tgrelid::regclass AS table_name,
       tgname                AS trigger_name,
       CASE WHEN tgtype & 2 = 2 THEN 'BEFORE' ELSE 'AFTER' END AS timing,
       concat_ws(' | ', CASE WHEN tgtype & 4  = 4  THEN 'INSERT' END,
                        CASE WHEN tgtype & 16 = 16 THEN 'UPDATE' END,
                        CASE WHEN tgtype & 8  = 8  THEN 'DELETE' END) AS events,
       tgfoid::regproc       AS function_called
  FROM pg_trigger
 WHERE NOT tgisinternal AND tgrelid::regclass::text NOT LIKE 'pg_%'
 ORDER BY tgrelid::regclass::text, timing DESC;

-- ---------------------------------------------------------------------
-- Enterprise constraint in action: Why can (or cannot) each student apply?
--   fn_check_eligibility() is called by the BEFORE INSERT trigger on applications. Here we
--   call it directly for the first OPEN drive.
-- ---------------------------------------------------------------------
SELECT s.roll_no, s.first_name, s.cgpa, s.active_backlogs, s.placement_status,
       COALESCE(fn_check_eligibility(s.student_id, d.drive_id), 'ELIGIBLE') AS verdict
  FROM students s
 CROSS JOIN (SELECT drive_id FROM placement_drives WHERE status = 'OPEN' ORDER BY drive_id LIMIT 1) d
 WHERE s.batch_year = 2027
 ORDER BY verdict, s.cgpa DESC
 LIMIT 20;

-- ---------------------------------------------------------------------
-- Normalization · 1NF: Atomic domains
--   The old version stored skills as "Java, React, SQL" in one column (not atomic, violates
--   1NF). Splitting into student_skills makes each value atomic and queryable.
-- ---------------------------------------------------------------------
-- Easy in 1NF: who knows PostgreSQL?
SELECT s.roll_no, s.first_name, ss.proficiency
  FROM student_skills ss
  JOIN skills k   ON k.skill_id = ss.skill_id
  JOIN students s ON s.student_id = ss.student_id
 WHERE k.skill_name = 'PostgreSQL'
 ORDER BY ss.proficiency DESC
 LIMIT 10;
-- With a comma-separated column you would need LIKE '%PostgreSQL%' (no index, false matches).;

-- ---------------------------------------------------------------------
-- Functional dependencies: Verify FDs from data
--   roll_no → (name, dept, cgpa) and dept_id → dept_name must hold. If a determinant ever
--   mapped to 2 values the count would be > 1. Placing dept_name in students would add the
--   transitive dependency roll_no → dept_id → dept_name (3NF violation).
-- ---------------------------------------------------------------------
SELECT 'dept_id -> dept_name' AS fd, max(n) AS max_values_per_determinant
  FROM (SELECT dept_id, count(DISTINCT dept_name) n FROM departments GROUP BY dept_id) a
UNION ALL
SELECT 'roll_no -> student_id', max(n)
  FROM (SELECT roll_no, count(DISTINCT student_id) n FROM students GROUP BY roll_no) b
UNION ALL
SELECT 'application_id -> drive_id', max(n)
  FROM (SELECT application_id, count(DISTINCT drive_id) n FROM applications GROUP BY application_id) c;

-- ---------------------------------------------------------------------
-- Normalization · 2NF / 3NF / BCNF: Why round_results has no drive_id
--   Key of round_results = (application_id, round_no). drive_id depends only on application_id
--   (a part of the key) → partial dependency → 2NF violation. So it is derived by a join
--   instead, and "round belongs to the drive" is enforced by a trigger.
-- ---------------------------------------------------------------------
SELECT rr.application_id, rr.round_no, a.drive_id, r.round_name, rr.result, rr.score
  FROM round_results rr
  JOIN applications a ON a.application_id = rr.application_id      -- drive_id comes from here
  JOIN drive_rounds r ON r.drive_id = a.drive_id AND r.round_no = rr.round_no
 ORDER BY rr.application_id, rr.round_no
 LIMIT 12;


-- #####################################################################
-- Unit 4 · Transaction Management
-- #####################################################################

-- ---------------------------------------------------------------------
-- Isolation level: Current transaction settings
--   Every Lab query runs in a READ ONLY transaction. PostgreSQL default isolation is READ
--   COMMITTED; the API uses SERIALIZABLE / FOR UPDATE where needed.
-- ---------------------------------------------------------------------
SELECT current_setting('transaction_isolation')  AS isolation_level,
       current_setting('transaction_read_only')  AS read_only,
       txid_current_if_assigned()                AS txid,
       current_setting('default_transaction_isolation') AS default_level;

-- ---------------------------------------------------------------------
-- Log-based history: Audit trail written by triggers
--   Every INSERT/UPDATE/DELETE on key tables writes a before-image (old_data) and after-image
--   (new_data) with the transaction id — the same idea as an UNDO/REDO log record.
-- ---------------------------------------------------------------------
SELECT log_id, table_name, operation, row_pk, txid, changed_by,
       old_data ->> 'status' AS old_status, new_data ->> 'status' AS new_status, changed_at
  FROM audit_log
 ORDER BY log_id DESC
 LIMIT 20;

-- ---------------------------------------------------------------------
-- Locks: Locks held right now
--   pg_locks shows the lock manager state. Run a Transaction Lab demo in another tab to see
--   row-level and transaction-id locks appear.
-- ---------------------------------------------------------------------
SELECT l.locktype, l.relation::regclass AS relation, l.mode, l.granted, a.state, left(a.query, 60) AS query
  FROM pg_locks l LEFT JOIN pg_stat_activity a ON a.pid = l.pid
 WHERE l.pid <> pg_backend_pid() AND (l.relation IS NULL OR l.relation::regclass::text NOT LIKE 'pg_%')
 LIMIT 20;

-- ---------------------------------------------------------------------
-- Recovery · Write-Ahead Log: Where durability comes from
--   PostgreSQL writes every change to the WAL (redo log) before the data page is written. On a
--   crash it replays the WAL from the last checkpoint (log-based recovery). Shadow paging is
--   not used.
-- ---------------------------------------------------------------------
SELECT pg_current_wal_lsn()                       AS current_wal_position,
       current_setting('wal_level')               AS wal_level,
       current_setting('synchronous_commit')      AS synchronous_commit,
       current_setting('checkpoint_timeout')      AS checkpoint_timeout,
       current_setting('deadlock_timeout')        AS deadlock_timeout;

-- ---------------------------------------------------------------------
-- Concurrency control · MVCC: Row versions (xmin / xmax)
--   PostgreSQL uses multi-version concurrency control: an UPDATE creates a new row version.
--   xmin = id of the transaction that created this version; readers never block writers.
-- ---------------------------------------------------------------------
SELECT xmin, xmax, ctid, offer_id, status, ctc_lpa
  FROM offers
 ORDER BY offer_id DESC
 LIMIT 10;
