-- =====================================================================
--  06_seed.sql  —  Realistic demo data (deterministic: setseed)
--  All demo passwords = password123  (bcrypt via pgcrypto)
--
--  Demo logins
--     TnP Admin : admin@college.edu
--     Student   : student@college.edu
--     Alumni    : alumni@college.edu
--
--  The seed goes through the SAME triggers as the live app:
--  applications are validated, round results move candidates forward,
--  SELECTED candidates get offers automatically, accepted offers mark
--  students PLACED.
-- =====================================================================
SET search_path = public;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SELECT setseed(0.42);

-- ---------- master data -------------------------------------------------
INSERT INTO departments (dept_code, dept_name, hod_name, intake) VALUES
 ('CSE',   'Computer Science & Engineering',        'Dr. S. R. Kulkarni', 120),
 ('IT',    'Information Technology',                'Dr. A. P. Deshmukh',  60),
 ('ENTC',  'Electronics & Telecommunication',       'Dr. M. V. Joshi',     60),
 ('AIDS',  'Artificial Intelligence & Data Science','Dr. R. N. Patil',     60),
 ('MECH',  'Mechanical Engineering',                'Dr. V. K. Shinde',    60),
 ('CIVIL', 'Civil Engineering',                     'Dr. P. S. Gaikwad',   60);

INSERT INTO skills (skill_name, category) VALUES
 ('C++','LANGUAGE'),('Java','LANGUAGE'),('Python','LANGUAGE'),('JavaScript','LANGUAGE'),('TypeScript','LANGUAGE'),('Go','LANGUAGE'),
 ('React','FRAMEWORK'),('Node.js','FRAMEWORK'),('Spring Boot','FRAMEWORK'),('Django','FRAMEWORK'),('Flutter','FRAMEWORK'),
 ('PostgreSQL','DATABASE'),('MySQL','DATABASE'),('MongoDB','DATABASE'),('Redis','DATABASE'),
 ('AWS','CLOUD'),('Docker','CLOUD'),('Kubernetes','CLOUD'),
 ('Data Structures','CORE'),('Machine Learning','CORE'),('Embedded C','CORE'),('AutoCAD','CORE'),('SolidWorks','CORE'),('VLSI','CORE'),
 ('Communication','SOFT'),('Leadership','SOFT');

INSERT INTO placement_policy DEFAULT VALUES;

CREATE TEMP TABLE _pw AS SELECT crypt('password123', gen_salt('bf', 10)) AS h;

-- ---------- admins -------------------------------------------------------
WITH u AS (
  INSERT INTO users (email, password_hash, role, status)
  SELECT e, (SELECT h FROM _pw), 'ADMIN', 'ACTIVE'
    FROM unnest(ARRAY['admin@college.edu','tpo.coordinator@college.edu']) e
  RETURNING user_id, email)
INSERT INTO admins (admin_id, full_name, designation, phone)
SELECT user_id,
       CASE WHEN email LIKE 'admin%' THEN 'Prof. Nilesh Wagh' ELSE 'Prof. Snehal Bhosale' END,
       CASE WHEN email LIKE 'admin%' THEN 'Training & Placement Officer' ELSE 'Placement Coordinator' END,
       CASE WHEN email LIKE 'admin%' THEN '9822012345' ELSE '9822054321' END
  FROM u;

-- ---------- students ----------------------------------------------------
DO $$
DECLARE
    male_names   TEXT[] := ARRAY['Aarav','Vivaan','Aditya','Arjun','Sai','Reyansh','Krishna','Ishaan','Rohan','Pranav','Omkar','Yash','Atharva','Tanmay','Siddharth','Kunal','Mayuresh','Harshal','Sahil','Tejas','Nikhil','Rushikesh','Akshay','Varun','Soham'];
    female_names TEXT[] := ARRAY['Ananya','Diya','Saanvi','Aditi','Shreya','Madhura','Sneha','Siddhi','Khushi','Saloni','Maithili','Snehal','Samruddhi','Abhiruchi','Pooja','Rutuja','Vaishnavi','Gauri','Prachi','Neha','Tanvi','Isha','Riya','Mrunal','Sakshi'];
    last_names   TEXT[] := ARRAY['Patil','Deshmukh','Kulkarni','Joshi','Pawar','Shinde','Jadhav','Chavan','More','Gaikwad','Kale','Bhosale','Sawant','Pande','Deshpande','Rane','Mane','Thakur','Wagh','Kadam','Naik','Salunkhe','Mehta','Shah','Iyer'];
    cities       TEXT[] := ARRAY['Pune','Mumbai','Nashik','Nagpur','Kolhapur','Aurangabad','Satara','Solapur','Thane','Sangli'];
    pins         TEXT[] := ARRAY['411001','400001','422001','440001','416001','431001','415001','413001','400601','416416'];
    depts        INT[];
    dept_codes   TEXT[];
    per_dept     INT[] := ARRAY[22, 14, 12, 14, 10, 8];      -- per batch
    b            INT;
    di           INT;
    k            INT;
    seq          INT;
    uid          INT;
    g            gender_t;
    fn           TEXT;
    ln           TEXT;
    ci           INT;
    is_diploma   BOOLEAN;
    em           TEXT;
    cg           NUMERIC;
BEGIN
    SELECT array_agg(dept_id ORDER BY dept_id), array_agg(dept_code ORDER BY dept_id) INTO depts, dept_codes FROM departments;

    FOREACH b IN ARRAY ARRAY[2026, 2027] LOOP
        FOR di IN 1 .. array_length(depts, 1) LOOP
            FOR k IN 1 .. per_dept[di] LOOP
                seq := k;
                g   := CASE WHEN random() < 0.45 THEN 'FEMALE' ELSE 'MALE' END;
                fn  := CASE WHEN g = 'FEMALE' THEN female_names[1 + floor(random()*25)::INT]
                            ELSE male_names[1 + floor(random()*25)::INT] END;
                ln  := last_names[1 + floor(random()*25)::INT];
                ci  := 1 + floor(random()*10)::INT;
                is_diploma := random() < 0.12;
                -- CGPA skewed toward 7–8.5, clipped to [6, 9.8]
                cg  := round(LEAST(9.8, GREATEST(6.0, 7.6 + (random()+random()+random()-1.5) * 1.6))::NUMERIC, 2);

                em := lower(fn || '.' || ln || (b % 100) || dept_codes[di] || seq) || '@college.edu';
                IF b = 2027 AND di = 1 AND k = 1 THEN
                    em := 'student@college.edu'; fn := 'Shreya'; ln := 'Kulkarni'; g := 'FEMALE'; cg := 8.72; is_diploma := FALSE;
                END IF;

                INSERT INTO users (email, password_hash, role, status)
                VALUES (em, (SELECT h FROM _pw), 'STUDENT',
                        CASE WHEN b = 2027 AND k = per_dept[di] AND di <= 3 THEN 'PENDING' ELSE 'ACTIVE' END::account_status)
                RETURNING user_id INTO uid;

                INSERT INTO students (student_id, roll_no, first_name, middle_name, last_name, gender, dob, phone,
                                      city, state, pincode, dept_id, batch_year, cgpa, tenth_percent,
                                      twelfth_percent, diploma_percent, active_backlogs, resume_url, linkedin_url)
                VALUES (uid,
                        (b % 100) || dept_codes[di] || lpad(seq::TEXT, 3, '0'),
                        fn, NULL, ln, g,
                        make_date(b - 22, 1 + floor(random()*12)::INT, 1 + floor(random()*28)::INT),
                        (ARRAY['9','8','7'])[1 + floor(random()*3)::INT] || lpad(floor(random()*1e9)::TEXT, 9, '0'),
                        cities[ci], 'Maharashtra', pins[ci],
                        depts[di], b, cg,
                        round((70 + random()*28)::NUMERIC, 2),
                        CASE WHEN is_diploma THEN NULL ELSE round((62 + random()*34)::NUMERIC, 2) END,
                        CASE WHEN is_diploma THEN round((70 + random()*25)::NUMERIC, 2) END,
                        CASE WHEN random() < 0.08 THEN 1 + floor(random()*2)::INT ELSE 0 END,
                        'https://drive.google.com/resume/' || uid,
                        'https://linkedin.com/in/' || lower(fn || '-' || ln || '-' || uid));

                -- multivalued attribute: 3..6 skills, biased by branch
                INSERT INTO student_skills (student_id, skill_id, proficiency)
                SELECT uid, skill_id, 2 + floor(random()*4)::INT
                  FROM (SELECT skill_id FROM skills
                         WHERE CASE WHEN dept_codes[di] IN ('MECH','CIVIL') THEN category IN ('CORE','SOFT','LANGUAGE')
                                    WHEN dept_codes[di] = 'ENTC' THEN skill_name NOT IN ('AutoCAD','SolidWorks')
                                    ELSE skill_name NOT IN ('AutoCAD','SolidWorks','VLSI','Embedded C') END
                         ORDER BY random() LIMIT 3 + floor(random()*4)::INT) x;
            END LOOP;
        END LOOP;
    END LOOP;
END $$;

-- demo student: fixed skills & clean record
UPDATE students SET active_backlogs = 0, tenth_percent = 92.4, twelfth_percent = 88.2, city = 'Pune', pincode = '411001'
 WHERE student_id = (SELECT user_id FROM users WHERE email = 'student@college.edu');
DELETE FROM student_skills WHERE student_id = (SELECT user_id FROM users WHERE email = 'student@college.edu');
INSERT INTO student_skills (student_id, skill_id, proficiency)
SELECT (SELECT user_id FROM users WHERE email = 'student@college.edu'), skill_id, p
  FROM (VALUES ('Java',4),('React',4),('Node.js',4),('PostgreSQL',5),('MongoDB',3),('Data Structures',4)) v(n,p)
  JOIN skills ON skill_name = v.n;

-- ---------- alumni ------------------------------------------------------
WITH data(email, full_name, dept, yr, company, desig, exp, city, bio) AS (VALUES
 ('alumni@college.edu',          'Rahul Deshpande',   'CSE',  2021, 'Microsoft',          'Software Engineer II',     4.5, 'Hyderabad', 'Backend & distributed systems. Happy to help with DSA and system design prep.'),
 ('priya.kulkarni@alumni.edu',   'Priya Kulkarni',    'IT',   2022, 'Amazon',             'SDE II',                   3.5, 'Bengaluru', 'Worked on AWS Lambda. Ask me about Amazon leadership principles.'),
 ('omkar.patil@alumni.edu',      'Omkar Patil',       'CSE',  2020, 'Atlassian',          'Senior Engineer',          5.5, 'Bengaluru', 'Frontend platform. Mentor for React and interview prep.'),
 ('sneha.jadhav@alumni.edu',     'Sneha Jadhav',      'ENTC', 2021, 'Texas Instruments',  'Design Engineer',          4.0, 'Bengaluru', 'Analog/VLSI design. Core ENTC career guidance.'),
 ('aniket.more@alumni.edu',      'Aniket More',       'MECH', 2019, 'Tata Motors',        'Assistant Manager',        6.5, 'Pune',      'Vehicle dynamics and product engineering.'),
 ('rutuja.shinde@alumni.edu',    'Rutuja Shinde',     'AIDS', 2023, 'Mastercard',         'Data Scientist',           2.5, 'Pune',      'ML in fraud detection. Python, SQL, statistics.'),
 ('tejas.pawar@alumni.edu',      'Tejas Pawar',       'CSE',  2022, 'Razorpay',           'Software Engineer',        3.0, 'Bengaluru', 'Payments infra; Go and PostgreSQL.'),
 ('isha.mehta@alumni.edu',       'Isha Mehta',        'IT',   2023, 'Deutsche Bank',      'Technology Analyst',       2.5, 'Pune',      'Java + Spring in banking. Tips for BFSI interviews.'),
 ('kunal.chavan@alumni.edu',     'Kunal Chavan',      'CIVIL',2020, 'Larsen & Toubro',    'Project Engineer',         5.0, 'Mumbai',    'Infrastructure projects; site execution and planning.'),
 ('gauri.joshi@alumni.edu',      'Gauri Joshi',       'CSE',  2024, 'Persistent Systems', 'Software Engineer',        1.5, 'Pune',      'Full-stack MERN; fresher-friendly advice.'),
 ('soham.kale@alumni.edu',       'Soham Kale',        'ENTC', 2022, 'Bosch',              'Embedded Engineer',        3.5, 'Bengaluru', 'Automotive embedded C and AUTOSAR.'),
 ('vaishnavi.rane@alumni.edu',   'Vaishnavi Rane',    'AIDS', 2024, 'PhonePe',            'Data Analyst',             1.5, 'Bengaluru', 'SQL heavy analytics; dashboards.'))
, u AS (
  INSERT INTO users (email, password_hash, role, status)
  SELECT email, (SELECT h FROM _pw), 'ALUMNI', 'ACTIVE' FROM data
  RETURNING user_id, email)
INSERT INTO alumni (alumni_id, full_name, dept_id, passout_year, current_company, designation, experience_years, city, linkedin_url, bio)
SELECT u.user_id, d.full_name, dp.dept_id, d.yr, d.company, d.desig, d.exp, d.city,
       'https://linkedin.com/in/' || replace(lower(d.full_name), ' ', '-'), d.bio
  FROM data d JOIN u USING (email) JOIN departments dp ON dp.dept_code = d.dept;

-- one alumni waiting for TnP verification
WITH u AS (INSERT INTO users (email, password_hash, role, status)
           VALUES ('new.alumni@alumni.edu', (SELECT h FROM _pw), 'ALUMNI', 'PENDING') RETURNING user_id)
INSERT INTO alumni (alumni_id, full_name, dept_id, passout_year, current_company, designation, experience_years, city)
SELECT user_id, 'Harshal Wagh', (SELECT dept_id FROM departments WHERE dept_code = 'IT'), 2025, 'Zensar', 'Associate Engineer', 0.5, 'Pune' FROM u;

-- ---------- companies & contacts (weak entity) ---------------------------
INSERT INTO companies (company_name, industry, company_type, website, hq_city, description, created_by)
SELECT n, ind, t, w, c, dsc, (SELECT admin_id FROM admins ORDER BY admin_id LIMIT 1)
  FROM (VALUES
   ('Microsoft',          'Software',           'PRODUCT',    'https://www.microsoft.com', 'Hyderabad', 'Global software & cloud company.'),
   ('Amazon',             'E-commerce & Cloud', 'PRODUCT',    'https://www.amazon.com',           'Bengaluru', 'E-commerce, AWS and devices.'),
   ('Atlassian',          'Software',           'PRODUCT',    'https://www.atlassian.com', 'Bengaluru', 'Team collaboration software.'),
   ('Razorpay',           'Fintech',            'STARTUP',    'https://razorpay.com',     'Bengaluru', 'Payments platform for businesses.'),
   ('PhonePe',            'Fintech',            'PRODUCT',    'https://www.phonepe.com',   'Bengaluru', 'Digital payments and financial services.'),
   ('Mastercard',         'Payments',           'BFSI',       'https://www.mastercard.com','Pune',      'Global payments technology.'),
   ('Deutsche Bank',      'Banking',            'BFSI',       'https://www.db.com',        'Pune',      'Investment banking technology centre.'),
   ('Barclays',           'Banking',            'BFSI',       'https://www.barclays.com',  'Pune',      'Banking technology & operations.'),
   ('Persistent Systems', 'IT Services',        'SERVICE',    'https://www.persistent.com','Pune',      'Digital engineering services.'),
   ('TCS',                'IT Services',        'SERVICE',    'https://www.tcs.com',       'Mumbai',    'IT services and consulting.'),
   ('Infosys',            'IT Services',        'SERVICE',    'https://www.infosys.com',   'Bengaluru', 'IT services and consulting.'),
   ('Accenture',          'Consulting',         'CONSULTING', 'https://www.accenture.com', 'Mumbai',    'Professional services.'),
   ('Capgemini',          'IT Services',        'SERVICE',    'https://www.capgemini.com', 'Mumbai',    'Consulting & technology services.'),
   ('Zensar',             'IT Services',        'SERVICE',    'https://www.zensar.com',    'Pune',      'Digital solutions.'),
   ('Bosch',              'Automotive',         'CORE',       'https://www.bosch.in',      'Bengaluru', 'Automotive & embedded systems.'),
   ('Texas Instruments',  'Semiconductors',     'CORE',       'https://www.ti.com',        'Bengaluru', 'Analog & embedded processing.'),
   ('Tata Motors',        'Automobile',         'CORE',       'https://www.tatamotors.com','Pune',      'Passenger & commercial vehicles.'),
   ('Larsen & Toubro',    'Construction',       'CORE',       'https://www.larsentoubro.com','Mumbai',  'Engineering & construction.')
  ) v(n, ind, t, w, c, dsc);

INSERT INTO company_contacts (company_id, contact_no, contact_name, designation, email, phone)
SELECT c.company_id, x.n,
       (ARRAY['Neha Sharma','Rohit Verma','Kavya Nair','Amit Gupta','Pallavi Rao','Sandeep Singh'])[1 + (c.company_id + x.n) % 6],
       CASE x.n WHEN 1 THEN 'Campus Recruiter' ELSE 'HR Business Partner' END,
       'campus' || x.n || '@' || regexp_replace(lower(c.company_name), '[^a-z]', '', 'g') || '.com',
       '98' || lpad(((c.company_id * 7919 + x.n * 104729) % 100000000)::TEXT, 8, '0')
  FROM companies c CROSS JOIN generate_series(1, 2) x(n)
 WHERE x.n = 1 OR c.company_id % 2 = 0;

-- ---------- trainings --------------------------------------------------
INSERT INTO training_programs (title, training_type, trainer, description, start_date, end_date, total_sessions, capacity, created_by)
SELECT t, ty::training_type_t, tr, dsc, sd, ed, ses, cap, (SELECT min(admin_id) FROM admins)
  FROM (VALUES
   ('Aptitude Mastery Bootcamp',     'APTITUDE',       'Career Launcher',     'Quant, logical reasoning & verbal ability for TCS/Infosys/Accenture tests.', DATE '2026-07-01', DATE '2026-08-15', 20, 120),
   ('DSA in Java – 60 Days',         'TECHNICAL',      'Prof. Nilesh Wagh',   'Arrays to graphs and DP with weekly contests.',                               DATE '2026-06-15', DATE '2026-08-15', 30, 80),
   ('Full-Stack MERN Workshop',      'TECHNICAL',      'Rahul Deshpande (Alumni)', 'Build & deploy a project with React, Node and MongoDB.',              DATE '2026-12-10', DATE '2027-01-20', 12, 40),
   ('SQL & DBMS for Interviews',     'TECHNICAL',      'Prof. Snehal Bhosale','Joins, normalization, transactions, indexing, 100 interview queries.',     DATE '2026-12-15', DATE '2027-01-10', 10, 5),
   ('Group Discussion & Soft Skills','SOFT_SKILLS',    'Toastmasters Pune',   'GD practice, body language, email etiquette.',                              DATE '2026-08-01', DATE '2026-08-20',  8, 100),
   ('Mock Interview Week',           'MOCK_INTERVIEW', 'Alumni Panel',        'One technical + one HR mock interview with feedback.',                     DATE '2026-12-20', DATE '2026-12-27',  2, 60)
  ) v(t, ty, tr, dsc, sd, ed, ses, cap);

-- enroll current batch (2027) into past/ongoing trainings
INSERT INTO training_enrollments (student_id, training_id, sessions_attended, final_score)
SELECT s.student_id, t.training_id,
       CASE WHEN t.end_date < CURRENT_DATE THEN floor(t.total_sessions * (0.5 + random()*0.5))::INT ELSE 0 END,
       CASE WHEN t.end_date < CURRENT_DATE THEN round((45 + random()*50)::NUMERIC, 2) END
  FROM students s
  JOIN users u ON u.user_id = s.student_id AND u.status = 'ACTIVE'
  JOIN training_programs t ON t.title IN ('Aptitude Mastery Bootcamp', 'DSA in Java – 60 Days', 'Group Discussion & Soft Skills')
 WHERE s.batch_year = 2027 AND random() < 0.55
   AND (t.title <> 'DSA in Java – 60 Days' OR s.dept_id IN (SELECT dept_id FROM departments WHERE dept_code IN ('CSE','IT','AIDS','ENTC')))
 ORDER BY random();

-- SQL training has only 5 seats: fill 4 so the "last seat" race can be demoed
INSERT INTO training_enrollments (student_id, training_id)
SELECT s.student_id, (SELECT training_id FROM training_programs WHERE title LIKE 'SQL & DBMS%')
  FROM students s JOIN users u ON u.user_id = s.student_id
 WHERE s.batch_year = 2027 AND u.status = 'ACTIVE' AND u.email <> 'student@college.edu'
 ORDER BY s.cgpa DESC LIMIT 4;

-- ---------- placement drives: run the whole season through triggers --------
-- Each drive: (company, title, type, ctc, stipend, min_cgpa, backlogs, batch,
--              openings, deadline, drive_date, final_status, depts, rounds)
CREATE TEMP TABLE _drives (
    ord INT, company TEXT, title TEXT, jtype job_type_t, ctc NUMERIC, stipend INT, min_cgpa NUMERIC, backlogs INT,
    batch INT, openings INT, deadline TIMESTAMPTZ, ddate DATE, final drive_status_t, depts TEXT[], rounds TEXT[], loc TEXT,
    pass NUMERIC);

INSERT INTO _drives VALUES
 -- batch 2026 (last season, all COMPLETED)
 ( 1,'TCS',               'Assistant System Engineer','FULL_TIME',  3.6,NULL,6.0,1,2026,25,'2025-08-05','2025-08-12','COMPLETED',NULL,                        ARRAY['APTITUDE:Online Test','TECHNICAL:Technical Interview','HR:HR Interview'],'Pune',0.75),
 ( 2,'Infosys',           'Systems Engineer',         'FULL_TIME',  3.6,NULL,6.0,1,2026,20,'2025-08-20','2025-08-28','COMPLETED',NULL,                        ARRAY['APTITUDE:Online Assessment','HR:HR Interview'],'Pune',0.7),
 ( 3,'Persistent Systems','Software Engineer',        'FULL_TIME',  6.5,NULL,7.0,0,2026, 8,'2025-09-05','2025-09-12','COMPLETED',ARRAY['CSE','IT','AIDS','ENTC'], ARRAY['CODING:Coding Round','TECHNICAL:Technical Interview','HR:HR Interview'],'Pune',0.55),
 ( 4,'Deutsche Bank',     'Graduate Analyst',         'FULL_TIME', 13.0,NULL,7.5,0,2026, 4,'2025-09-25','2025-10-03','COMPLETED',ARRAY['CSE','IT','AIDS'],        ARRAY['CODING:HackerRank Test','TECHNICAL:Technical Interview 1','TECHNICAL:Technical Interview 2','HR:HR Interview'],'Pune',0.5),
 ( 5,'Microsoft',         'Software Engineer',        'FULL_TIME', 45.0,NULL,8.0,0,2026, 2,'2025-10-10','2025-10-18','COMPLETED',ARRAY['CSE','IT','AIDS'],        ARRAY['CODING:Online Coding Test','TECHNICAL:Interview 1','TECHNICAL:Interview 2','HR:AA Round'],'Hyderabad',0.4),
 ( 6,'Tata Motors',       'Graduate Engineer Trainee','FULL_TIME',  6.0,NULL,6.5,0,2026, 5,'2025-10-20','2025-10-28','COMPLETED',ARRAY['MECH','ENTC'],             ARRAY['APTITUDE:Aptitude Test','TECHNICAL:Technical Interview','HR:HR Interview'],'Pune',0.6),
 ( 7,'Larsen & Toubro',   'Graduate Engineer Trainee','FULL_TIME',  5.5,NULL,6.5,0,2026, 4,'2025-11-05','2025-11-12','COMPLETED',ARRAY['CIVIL','MECH'],            ARRAY['APTITUDE:Online Test','TECHNICAL:Technical Interview','HR:HR Interview'],'Mumbai',0.6),
 ( 8,'Capgemini',         'Analyst',                  'FULL_TIME',  4.25,NULL,6.0,1,2026,15,'2025-11-20','2025-11-27','COMPLETED',NULL,                        ARRAY['APTITUDE:Game-based Aptitude','TECHNICAL:Technical + HR'],'Mumbai',0.7),
 -- batch 2027 (current season 2026-27)
 ( 9,'Accenture',         'Associate Software Engineer','FULL_TIME',4.6,NULL,6.0,1,2027,20,'2026-08-10','2026-08-18','COMPLETED',NULL,                        ARRAY['APTITUDE:Cognitive Assessment','CODING:Coding Assessment','HR:Communication + Interview'],'Pune',0.72),
 (10,'Barclays',          'Graduate Developer',       'FULL_TIME', 12.5,NULL,7.0,0,2027, 5,'2026-08-25','2026-09-02','COMPLETED',ARRAY['CSE','IT','AIDS','ENTC'], ARRAY['CODING:Online Test','TECHNICAL:Technical Interview','HR:HR Interview'],'Pune',0.5),
 (11,'Bosch',             'Associate Engineer – Embedded','FULL_TIME',7.0,NULL,7.0,0,2027,4,'2026-09-08','2026-09-15','COMPLETED',ARRAY['ENTC','MECH'],            ARRAY['APTITUDE:Aptitude + Technical MCQ','TECHNICAL:Technical Interview','HR:HR Interview'],'Bengaluru',0.55),
 (12,'Amazon',            'SDE Intern (6 months + PPO)','INTERNSHIP_PPO',32.0,110000,7.5,0,2027,3,'2026-09-20','2026-09-30','COMPLETED',ARRAY['CSE','IT','AIDS'],    ARRAY['CODING:Online Assessment','TECHNICAL:Interview 1','TECHNICAL:Interview 2'],'Bengaluru',0.42),
 (13,'Mastercard',        'Software Engineer',        'FULL_TIME', 16.0,NULL,7.5,0,2027, 4,'2026-10-15','2026-10-25','COMPLETED',ARRAY['CSE','IT','AIDS'],        ARRAY['CODING:Coding Test','TECHNICAL:Technical Interview','HR:Managerial + HR'],'Pune',0.5),
 (14,'Texas Instruments', 'Analog Design Engineer',   'FULL_TIME', 22.0,NULL,8.0,0,2027, 2,'2026-11-05','2026-11-14','COMPLETED',ARRAY['ENTC'],                   ARRAY['APTITUDE:Technical Test','TECHNICAL:Interview 1','TECHNICAL:Interview 2','HR:HR'],'Bengaluru',0.45),
 (15,'Atlassian',         'Software Engineer – Graduate','FULL_TIME',38.0,NULL,8.0,0,2027,2,'2026-11-20','2026-12-02','CLOSED',ARRAY['CSE','IT','AIDS'],           ARRAY['CODING:Online Assessment','TECHNICAL:Code Design','TECHNICAL:System Design Lite','HR:Values Interview'],'Bengaluru',0.45),
 (16,'Razorpay',          'Software Development Engineer','FULL_TIME',18.0,NULL,7.5,0,2027,3,'2026-12-12','2026-12-20','OPEN',ARRAY['CSE','IT','AIDS'],             ARRAY['CODING:Machine Coding','TECHNICAL:Problem Solving','HR:Culture Fit'],'Bengaluru',0.5),
 (17,'PhonePe',           'Software Engineer',        'FULL_TIME', 24.0,NULL,8.0,0,2027, 3,'2026-12-18','2026-12-28','OPEN',ARRAY['CSE','IT'],                    ARRAY['CODING:Online Test','TECHNICAL:Interview 1','TECHNICAL:Interview 2','HR:HR'],'Bengaluru',0.5),
 (18,'Zensar',            'Graduate Engineer Trainee','FULL_TIME',  4.5,NULL,6.0,1,2027,12,'2026-12-22','2027-01-05','OPEN',NULL,                                  ARRAY['APTITUDE:Aptitude Test','HR:HR Interview'],'Pune',0.7),
 (19,'Larsen & Toubro',   'Graduate Engineer Trainee','FULL_TIME',  5.8,NULL,6.5,0,2027, 4,'2027-01-08','2027-01-15','OPEN',ARRAY['CIVIL','MECH'],                  ARRAY['APTITUDE:Online Test','TECHNICAL:Technical Interview','HR:HR Interview'],'Mumbai',0.6),
 (20,'Infosys',           'Specialist Programmer',    'FULL_TIME',  9.5,NULL,6.5,0,2027, 6,'2027-01-20','2027-01-28','DRAFT',NULL,                                 ARRAY['CODING:HackWithInfy Round','TECHNICAL:Technical Interview','HR:HR'],'Pune',0.5);

DO $$
DECLARE
    dr     RECORD;
    did    INT;
    st     RECORD;
    ap     RECORD;
    rn     INT;
    nrounds INT;
    demo_id INT := (SELECT user_id FROM users WHERE email = 'student@college.edu');
    adm    INT := (SELECT min(admin_id) FROM admins);
    res    round_result_t;
    rounds_to_eval INT;
BEGIN
    PERFORM set_config('app.user_id', adm::TEXT, true);

    FOR dr IN SELECT * FROM _drives ORDER BY ord LOOP
        -- 1) create the drive as OPEN with a future deadline so the
        --    application trigger accepts the inserts
        INSERT INTO placement_drives (company_id, job_title, job_type, job_description, location, ctc_lpa, stipend_monthly,
                                      min_cgpa, max_backlogs, min_tenth, min_twelfth, eligible_batch, openings,
                                      apply_deadline, drive_date, status, created_by, created_at)
        SELECT c.company_id, dr.title, dr.jtype,
               'Role: ' || dr.title || ' at ' || c.company_name || '. ' || c.description ||
               ' Strong fundamentals in DSA, OOP, DBMS and OS expected for software roles.',
               dr.loc, dr.ctc, dr.stipend, dr.min_cgpa, dr.backlogs, 60, 60, dr.batch, dr.openings,
               now() + interval '30 days', NULL, 'OPEN', adm, dr.deadline - interval '14 days'
          FROM companies c WHERE c.company_name = dr.company
        RETURNING drive_id INTO did;

        IF dr.depts IS NOT NULL THEN
            INSERT INTO drive_eligible_departments (drive_id, dept_id)
            SELECT did, dept_id FROM departments WHERE dept_code = ANY (dr.depts);
        END IF;

        nrounds := array_length(dr.rounds, 1);
        INSERT INTO drive_rounds (drive_id, round_no, round_type, round_name, scheduled_at, venue)
        SELECT did, i, split_part(dr.rounds[i], ':', 1)::round_type_t, split_part(dr.rounds[i], ':', 2),
               dr.ddate + (i - 1) + time '10:00', CASE WHEN i = 1 THEN 'Seminar Hall / Online' ELSE 'Placement Cell, Room ' || (200 + i) END
          FROM generate_series(1, nrounds) i;

        IF dr.final = 'DRAFT' THEN
            UPDATE placement_drives SET status = 'DRAFT', apply_deadline = dr.deadline, drive_date = dr.ddate WHERE drive_id = did;
            CONTINUE;
        END IF;

        -- 2) eligible students apply (probability depends on how attractive the CTC is)
        FOR st IN
            SELECT s.student_id FROM students s
             WHERE s.batch_year = dr.batch
               AND fn_check_eligibility(s.student_id, did) IS NULL
               AND (s.student_id = demo_id
                    OR random() < CASE WHEN dr.final = 'OPEN' THEN 0.35 ELSE 0.8 END)
             ORDER BY s.student_id
        LOOP
            -- demo student skips some drives so he still has things to apply to
            IF st.student_id = demo_id AND dr.ord IN (9, 16, 17, 18) THEN CONTINUE; END IF;
            INSERT INTO applications (student_id, drive_id) VALUES (st.student_id, did);
        END LOOP;

        IF dr.final = 'OPEN' THEN
            UPDATE placement_drives SET apply_deadline = dr.deadline, drive_date = dr.ddate WHERE drive_id = did;
            CONTINUE;
        END IF;

        -- 3) shortlisting (all applicants appear in round 1)
        UPDATE applications SET status = 'SHORTLISTED' WHERE drive_id = did;

        -- 4) evaluate rounds; CLOSED drive = only first two rounds done
        rounds_to_eval := CASE WHEN dr.final = 'CLOSED' THEN 2 ELSE nrounds END;
        FOR rn IN 1 .. rounds_to_eval LOOP
            FOR ap IN
                SELECT a.application_id, a.student_id, s.cgpa
                  FROM applications a JOIN students s ON s.student_id = a.student_id
                 WHERE a.drive_id = did AND a.status IN ('SHORTLISTED', 'IN_PROCESS')
                   AND (rn = 1 OR EXISTS (SELECT 1 FROM round_results r
                                           WHERE r.application_id = a.application_id AND r.round_no = rn - 1 AND r.result = 'PASSED'))
                 ORDER BY random()
            LOOP
                -- higher CGPA -> better odds; demo student is selected at Mastercard (ord 13)
                IF ap.student_id = demo_id THEN
                    res := CASE WHEN dr.ord IN (13, 15) THEN 'PASSED' WHEN dr.ord = 12 AND rn = 2 THEN 'FAILED' ELSE 'PASSED' END;
                    IF dr.ord = 10 AND rn = 2 THEN res := 'FAILED'; END IF;
                ELSE
                    res := CASE WHEN random() < 0.03 THEN 'ABSENT'
                                WHEN random() < GREATEST(dr.pass, CASE WHEN nrounds >= 3 THEN 0.68 ELSE 0 END) + (ap.cgpa - 7.5) * 0.12 THEN 'PASSED'
                                ELSE 'FAILED' END;
                END IF;
                INSERT INTO round_results (application_id, round_no, result, score, remarks, evaluated_by)
                VALUES (ap.application_id, rn, res,
                        CASE WHEN res = 'ABSENT' THEN NULL
                             WHEN res = 'PASSED' THEN round((60 + random()*38)::NUMERIC, 2)
                             ELSE round((20 + random()*38)::NUMERIC, 2) END,
                        CASE res WHEN 'PASSED' THEN 'Cleared' WHEN 'ABSENT' THEN 'Did not appear' ELSE 'Below cut-off' END,
                        adm);
            END LOOP;
        END LOOP;

        -- 5) offers created by trigger -> students respond (dream upgrades allowed)
        IF dr.final = 'COMPLETED' THEN
            UPDATE offers o
               SET status = CASE WHEN a.student_id = demo_id THEN 'PENDING'
                                 WHEN dr.ord >= 13 AND random() < 0.5 THEN 'PENDING'
                                 WHEN random() < 0.9 THEN 'ACCEPTED' ELSE 'DECLINED' END::offer_status_t,
                   offer_date = dr.ddate + 3,
                   respond_by = GREATEST(dr.ddate + 10, CURRENT_DATE + 5),
                   joining_date = make_date(dr.batch, 7, 1),
                   responded_at = dr.ddate + 5
              FROM applications a
             WHERE a.application_id = o.application_id AND a.drive_id = did;

            -- an upgrade: previously accepted lower offer becomes DECLINED
            UPDATE offers o SET status = 'DECLINED'
              FROM applications a
             WHERE a.application_id = o.application_id
               AND o.status = 'ACCEPTED'
               AND a.drive_id <> did
               AND a.student_id IN (SELECT a2.student_id FROM offers o2 JOIN applications a2 USING (application_id)
                                     WHERE a2.drive_id = did AND o2.status = 'ACCEPTED');
            UPDATE offers SET responded_at = NULL WHERE status = 'PENDING';
        END IF;

        -- 6) move the drive to its real dates & final status
        UPDATE placement_drives
           SET apply_deadline = dr.deadline, drive_date = dr.ddate, status = dr.final
         WHERE drive_id = did;
        IF dr.final = 'COMPLETED' THEN
            UPDATE applications SET status = 'REJECTED'
             WHERE drive_id = did AND status IN ('APPLIED', 'SHORTLISTED', 'IN_PROCESS');
        END IF;
    END LOOP;

    -- backdate application timestamps to the drive window
    UPDATE applications a
       SET applied_at = d.apply_deadline - (random() * interval '10 days')
      FROM placement_drives d WHERE d.drive_id = a.drive_id;
END $$;

-- ---------- notices ------------------------------------------------------
INSERT INTO notices (title, body, audience, dept_id, is_pinned, posted_by, posted_at, expires_at)
SELECT t, b, a::audience_t, (SELECT dept_id FROM departments WHERE dept_code = dc), pin, (SELECT min(admin_id) FROM admins), p, e
  FROM (VALUES
   ('Razorpay & PhonePe drives open',      'Eligible CSE/IT/AIDS students of batch 2027 should apply before the deadline. Pre-placement talk on 12 Dec, 4 PM, Seminar Hall.', 'STUDENT', NULL, TRUE,  now() - interval '2 days', now() + interval '20 days'),
   ('Update your resume before 15 Dec',    'All final-year students must upload an updated one-page resume (PDF link) in their profile. Drives will use the profile resume.', 'STUDENT', NULL, TRUE,  now() - interval '4 days', now() + interval '10 days'),
   ('SQL & DBMS training: last seat',      'Only one seat left in the SQL & DBMS for Interviews workshop. Enroll from the Trainings page.', 'STUDENT', 'CSE', FALSE, now() - interval '1 day', now() + interval '9 days'),
   ('Alumni Mock Interview Week',          'Alumni volunteers: please confirm your slots for 20–27 Dec mock interviews by replying in Messages.', 'ALUMNI', NULL, TRUE, now() - interval '3 days', now() + interval '15 days'),
   ('Placement statistics 2025-26 published','Batch 2026 statistics are now available in Reports. Thank you to all recruiters and alumni.', 'ALL', NULL, FALSE, now() - interval '30 days', NULL),
   ('L&T GET drive for Civil & Mech',      'L&T Graduate Engineer Trainee drive on 15 Jan. Carry two copies of resume and ID card.', 'STUDENT', 'CIVIL', FALSE, now() - interval '5 hours', now() + interval '40 days')
  ) v(t, b, a, dc, pin, p, e);

-- ---------- finish ------------------------------------------------------
TRUNCATE audit_log RESTART IDENTITY;           -- start the audit trail clean
INSERT INTO lab_accounts VALUES (101, 'Placement Cell Fund', 50000), (102, 'Student Welfare Fund', 10000);
INSERT INTO lab_seats    VALUES (1, 'Mock Interview Slot – 10 AM', 5);
REFRESH MATERIALIZED VIEW mv_batch_summary;
ANALYZE;
