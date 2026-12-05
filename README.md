# PlaceIQ — Placement Cell Management System

A full-stack Training & Placement (TnP) portal built as a **DBMS project**. It has three logins: **TnP Admin**, **Student** and **Alumni**. Most business rules are enforced **inside PostgreSQL** (domains, constraints, triggers, functions, procedures, views, roles), and **MongoDB** holds the semi-structured data.

![Architecture](docs/architecture.png)

## What each role can do

| TnP Admin | Student | Alumni |
|---|---|---|
| Dashboard: placement %, median/highest CTC, department & recruiter charts | Dashboard: next rounds, offers, profile strength | Department placement trends |
| Verify or block new student & alumni accounts | Register (pending until TnP verifies) | Register (pending until TnP verifies) |
| Companies + HR contacts (weak entity), **TnP only** | See open drives with an eligibility verdict and reason | Mentor students over chat (MongoDB) |
| Create drives: eligibility, branches, rounds; open, close, finalize | Apply or withdraw; round-by-round timeline | Share interview experiences (MongoDB) |
| Shortlist; enter round results atomically; CSV export | Accept or decline offers (transaction with savepoint) | Update career profile, toggle mentoring |
| Edit academic records (students cannot) | Edit contact info, resume link, skills | Notices for alumni |
| Trainings with capacity, attendance, auto-certification | Enroll in trainings (last seat protected by a row lock) | |
| Notices by audience / department | Interview experiences, alumni mentors, chat | |
| Reports from SQL views; placement policy settings | | |

## Tech stack

- **Frontend:** React 19, Vite, React Router 7, Recharts, lucide icons (custom CSS design system)
- **Backend:** Node.js 18+, Express 5, `pg` with raw parameterised SQL (no ORM, so all the SQL is visible), MongoDB driver, JWT, bcrypt, zod, helmet, rate limiting
- **Databases:** PostgreSQL 14+ (tested on 16) and MongoDB 6+

## DBMS syllabus → where it lives

| Unit | Concept | File / feature |
|---|---|---|
| 1 ER/EER | Generalization `users → admins/students/alumni`, weak entities `company_contacts` and `drive_rounds`, multivalued `student_skills`, composite name/address, derived age, M:N `applications` | `database/postgres/01_schema.sql`, `docs/er-diagram.png` |
| 2 SQL | DDL/DML/DCL/TCL, data types & literals, all joins, UNION/INTERSECT/EXCEPT, IN, SOME/ALL, EXISTS, correlated & nested queries, aggregates + HAVING, views, updatable view WITH CHECK OPTION, materialized view, indexes, window functions, CTE & recursive CTE | `04_views.sql`, `07_syllabus_queries.sql` |
| 3 Relational design | CREATE DOMAIN, entity, referential & domain integrity, ON DELETE CASCADE/RESTRICT/SET NULL, enterprise constraints (triggers), 1NF → BCNF, Codd's rules on the live catalog | `01_schema.sql`, `03_triggers.sql`, `07_syllabus_queries.sql` |
| 4 Transactions | ACID (offer acceptance), savepoints, row locks (`FOR UPDATE`), isolation levels, deadlock detection, SERIALIZABLE write-skew, retry on 40001/40P01, WAL, MVCC, audit log | `backend/src/routes/applications.js`, `backend/src/lab/demos.js`, `npm run demo:transactions` |
| 5 NoSQL | Document model, CRUD, aggregation pipeline, `$unwind`, MapReduce equivalent, multikey/text/TTL indexes, CAP/BASE (Postgres = CP/ACID, Mongo = flexible/BASE) | `backend/src/routes/messages.js`, `experiences.js`, `backend/src/db/mongo.js` |

## Run locally

```bash
# 1. databases (or use your own PostgreSQL + MongoDB)
docker compose up -d

# 2. backend
cd backend
cp .env.example .env              # set JWT_SECRET; adjust DATABASE_URL / MONGO_URL
npm install
npm run db:setup                  # creates schema, functions, triggers, views, roles, demo data
npm run db:seed-mongo             # interview experiences + sample chats (needs MONGO_URL)
npm run dev                       # http://localhost:5000

# 3. frontend (new terminal)
cd frontend
npm install
npm run dev                       # http://localhost:5173  (proxies /api to :5000)
```

**Demo logins** (password `password123`):

| Role | Email |
|---|---|
| TnP Admin | `admin@college.edu` |
| Student | `student@college.edu` |
| Alumni | `alumni@college.edu` |

Other useful commands:

- `npm run demo:transactions`: prints every transaction demo (atomicity, savepoint, race vs lock, deadlock, isolation, serializable) in the terminal.
- `npm run db:export-queries`: regenerates `07_syllabus_queries.sql` from `backend/src/lab/catalog.js`.
- `psql $DATABASE_URL -f database/postgres/07_syllabus_queries.sql`: runs every syllabus query.

If MongoDB is not configured, the app still runs. Chat, interview experiences and the activity feed show a clear "MongoDB not configured" message.

## Deploy (free tiers)

1. **PostgreSQL → Neon** (or Supabase). Create a database and copy its connection string.
2. **MongoDB → Atlas** M0 cluster. Copy the `mongodb+srv://` URL and allow access from anywhere (0.0.0.0/0) or from Render's IPs.
3. **API → Render**. Create a new Blueprint from this repo (it uses `render.yaml`), then set these environment variables:
   - `DATABASE_URL` (the Neon connection string)
   - `DATABASE_SSL=true`
   - `MONGO_URL` (the Atlas URL)
   - `CORS_ORIGIN=https://<your-vercel-app>.vercel.app`

   Once, from your machine: `DATABASE_URL=... DATABASE_SSL=true npm run db:setup`, then `npm run db:seed-mongo`.
4. **Frontend → Vercel**. Set root directory = `frontend` and env `VITE_API_URL=https://<your-render-api>.onrender.com/api`. `vercel.json` already rewrites routes, so refreshing `/app/...` works.

> If your host does not allow `CREATE ROLE`, `db:setup` skips `05_dcl.sql` and everything else still works.

## Project structure

```
database/postgres/   01_schema → 06_seed (run in order), 07_syllabus_queries (reference)
backend/src/         app.js, server.js, db/ (pg pool + tx helper, mongo), middleware/, routes/, lab/ (syllabus query catalogue + transaction demos for the CLI)
backend/scripts/     setup-db, seed-mongo, transactions-demo, export-queries
frontend/src/        pages/{public,admin,student,alumni,shared}, components/, lib/, context/
docs/                architecture, EER and relational-schema diagrams (+ .dot sources)
```

## Security notes

- Passwords are hashed with bcrypt and JWTs expire after 1 day.
- Role checks run on every route, and the account status is re-checked on each request, so blocking a user takes effect immediately.
- All SQL is parameterised. Dynamic `ORDER BY` / `SET` lists use whitelisted column names only.
- Nobody can register as an admin. Students cannot change their CGPA or placement status.
- `.env` files are git-ignored. Only `.env.example` is committed.

## Screenshots

| | |
|---|---|
| ![Landing](docs/screenshots/landing.png) | ![Admin dashboard](docs/screenshots/admin-dashboard.png) |
| ![Drive detail](docs/screenshots/drive-detail.png) | ![Companies](docs/screenshots/companies.png) |
| ![Student dashboard](docs/screenshots/student-dashboard.png) | ![Student applications](docs/screenshots/student-applications.png) |
