// Seeds MongoDB: interview experiences, a few chat threads, activity logs.
// Needs PostgreSQL seeded first (user ids are looked up there).
const { MongoClient } = require('mongodb');
const { Client } = require('pg');
const config = require('../src/config');
const { ensureIndexes } = require('../src/db/mongo');

if (!config.mongoUrl) { console.error('Set MONGO_URL in backend/.env first'); process.exit(1); }

const days = (n) => new Date(Date.now() - n * 86400000);

(async () => {
  const pg = new Client({ connectionString: config.databaseUrl, ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined });
  await pg.connect();
  const one = async (sql, p) => (await pg.query(sql, p)).rows[0];
  const alumni = (await pg.query(`SELECT alumni_id AS id, full_name AS name, dept_code AS dept, current_company FROM v_alumni_directory WHERE account_status = 'ACTIVE' ORDER BY alumni_id`)).rows;
  const demo = await one(`SELECT student_id AS id, full_name AS name, dept_code AS dept FROM v_student_details WHERE email = 'student@college.edu'`);
  const placed = (await pg.query(`SELECT v.student_id AS id, v.full_name AS name, v.dept_code AS dept, c.company_name, d.job_title, d.eligible_batch
                                     FROM v_student_details v JOIN applications a ON a.student_id = v.student_id
                                     JOIN offers o ON o.application_id = a.application_id AND o.status = 'ACCEPTED'
                                     JOIN placement_drives d ON d.drive_id = a.drive_id JOIN companies c ON c.company_id = d.company_id
                                    WHERE c.company_name IN ('Barclays','Accenture','Amazon','Mastercard') LIMIT 6`)).rows;
  await pg.end();

  const mongo = new MongoClient(config.mongoUrl);
  await mongo.connect();
  const db = mongo.db(config.mongoDb);
  for (const c of ['interview_experiences', 'messages', 'activity_logs']) await db.collection(c).deleteMany({});
  await ensureIndexes(db);

  const byName = (n) => alumni.find((a) => a.current_company === n) || alumni[0];
  const author = (a, role = 'ALUMNI') => ({ userId: a.id, name: a.name, role, dept: a.dept });

  const experiences = [
    { company: 'Microsoft', role: 'Software Engineer', year: 2021, verdict: 'SELECTED', difficulty: 4,
      title: 'Microsoft on-campus: 1 OA + 3 interviews, heavy on DSA',
      rounds: [
        { name: 'Online Assessment', type: 'CODING', durationMins: 90, questions: ['Longest substring without repeating characters', 'Minimum cost to connect sticks (heap)'] },
        { name: 'Technical Interview 1', type: 'TECHNICAL', durationMins: 60, questions: ['Clone a linked list with random pointers', 'Explain your final-year project architecture'] },
        { name: 'Technical Interview 2', type: 'TECHNICAL', durationMins: 60, questions: ['Design an LRU cache', 'Difference between process and thread', 'What happens when you type a URL'] },
        { name: 'AA Round', type: 'HR', durationMins: 45, questions: ['Tell me about a conflict in a team', 'Why Microsoft?'] }],
      tips: 'Think aloud. They care about clean code and edge cases more than the fastest solution.', tags: ['dsa', 'linked-list', 'system-design', 'os'], author: author(byName('Microsoft')) },
    { company: 'Amazon', role: 'SDE Intern', year: 2022, verdict: 'SELECTED', difficulty: 4,
      title: 'Amazon SDE intern — leadership principles matter',
      rounds: [
        { name: 'Online Assessment', type: 'CODING', durationMins: 105, questions: ['Two coding questions on arrays and graphs', 'Work-style survey'] },
        { name: 'Interview 1', type: 'TECHNICAL', durationMins: 60, questions: ['Number of islands', 'Tell me about a time you took ownership'] },
        { name: 'Interview 2', type: 'TECHNICAL', durationMins: 60, questions: ['Top K frequent elements', 'Design a parking lot (LLD)'] }],
      tips: 'Prepare 2 STAR stories for each leadership principle. Every round has a behavioural part.', tags: ['dsa', 'graphs', 'lld', 'behavioural'], author: author(byName('Amazon')) },
    { company: 'Deutsche Bank', role: 'Graduate Analyst', year: 2023, verdict: 'SELECTED', difficulty: 3,
      title: 'Deutsche Bank Graduate Analyst — Java, SQL and puzzles',
      rounds: [
        { name: 'HackerRank Test', type: 'CODING', durationMins: 90, questions: ['String compression', 'SQL: second highest salary per department'] },
        { name: 'Technical Interview', type: 'TECHNICAL', durationMins: 50, questions: ['HashMap internals in Java', 'ACID properties with a banking example', 'Normalize a given table to 3NF'] },
        { name: 'HR Interview', type: 'HR', durationMins: 30, questions: ['Why banking technology?', 'Relocation to Pune?'] }],
      tips: 'DBMS questions were very direct: normalization, joins, transactions. Revise your DBMS notes!', tags: ['java', 'sql', 'dbms', 'normalization', 'transactions'], author: author(byName('Deutsche Bank')) },
    { company: 'Atlassian', role: 'Software Engineer', year: 2020, verdict: 'SELECTED', difficulty: 5,
      title: 'Atlassian: code design round is unique',
      rounds: [
        { name: 'Online Assessment', type: 'CODING', durationMins: 90, questions: ['3 problems: greedy, DP, simulation'] },
        { name: 'Code Design', type: 'TECHNICAL', durationMins: 75, questions: ['Build a rate limiter with extensible strategies', 'Write tests for it'] },
        { name: 'Values Interview', type: 'HR', durationMins: 45, questions: ['Open company, no BS — give an example'] }],
      tips: 'Write production-quality code with tests. Extensibility is judged.', tags: ['lld', 'testing', 'dp'], author: author(byName('Atlassian')) },
    { company: 'Mastercard', role: 'Data Scientist', year: 2023, verdict: 'SELECTED', difficulty: 3,
      title: 'Mastercard DS — SQL window functions + ML basics',
      rounds: [
        { name: 'Coding Test', type: 'CODING', durationMins: 60, questions: ['SQL: running total of transactions per card', 'Python: clean a CSV with pandas'] },
        { name: 'Technical Interview', type: 'TECHNICAL', durationMins: 60, questions: ['Bias vs variance', 'Precision vs recall for fraud detection', 'RANK vs DENSE_RANK'] },
        { name: 'Managerial + HR', type: 'HR', durationMins: 40, questions: ['Explain a model to a non-technical manager'] }],
      tips: 'Window functions came up twice. Practise LAG/LEAD and running totals.', tags: ['sql', 'window-functions', 'ml', 'python'], author: author(byName('Mastercard')) },
    { company: 'Razorpay', role: 'Software Engineer', year: 2022, verdict: 'SELECTED', difficulty: 4,
      title: 'Razorpay machine coding: build a mini payment ledger',
      rounds: [
        { name: 'Machine Coding', type: 'CODING', durationMins: 120, questions: ['Ledger with idempotent payments and refunds'] },
        { name: 'Problem Solving', type: 'TECHNICAL', durationMins: 60, questions: ['Design idempotency keys', 'Isolation levels and double spending'] },
        { name: 'Culture Fit', type: 'HR', durationMins: 30, questions: ['A bug you shipped and how you fixed it'] }],
      tips: 'Transactions and idempotency are core in payments. Know SERIALIZABLE vs REPEATABLE READ.', tags: ['lld', 'transactions', 'postgresql', 'concurrency'], author: author(byName('Razorpay')) },
    { company: 'Texas Instruments', role: 'Analog Design Engineer', year: 2021, verdict: 'SELECTED', difficulty: 5,
      title: 'TI analog: deep core electronics',
      rounds: [
        { name: 'Technical Test', type: 'APTITUDE', durationMins: 90, questions: ['Op-amp circuits', 'MOSFET small-signal model'] },
        { name: 'Interview 1', type: 'TECHNICAL', durationMins: 60, questions: ['Design a bandgap reference', 'Miller effect'] },
        { name: 'HR', type: 'HR', durationMins: 30, questions: ['Why core over software?'] }],
      tips: 'Razavi + Sedra Smith. They go very deep into one topic.', tags: ['analog', 'vlsi', 'core'], author: author(byName('Texas Instruments')) },
    { company: 'Tata Motors', role: 'Graduate Engineer Trainee', year: 2019, verdict: 'SELECTED', difficulty: 3,
      title: 'Tata Motors GET — mechanical fundamentals',
      rounds: [
        { name: 'Aptitude Test', type: 'APTITUDE', durationMins: 60, questions: ['Quant + mechanical MCQs'] },
        { name: 'Technical Interview', type: 'TECHNICAL', durationMins: 45, questions: ['IC engine cycles', 'Explain your project on chassis design'] },
        { name: 'HR Interview', type: 'HR', durationMins: 30, questions: ['Willing to work on shop floor?'] }],
      tips: 'Know your final-year project thoroughly.', tags: ['mechanical', 'core', 'aptitude'], author: author(byName('Tata Motors')) },
    { company: 'Persistent Systems', role: 'Software Engineer', year: 2024, verdict: 'SELECTED', difficulty: 2,
      title: 'Persistent — fresher-friendly, focus on basics',
      rounds: [
        { name: 'Coding Round', type: 'CODING', durationMins: 60, questions: ['Reverse words in a string', 'SQL join between employee and department'] },
        { name: 'Technical Interview', type: 'TECHNICAL', durationMins: 40, questions: ['OOP pillars', 'Primary key vs unique key', 'What is a view?'] },
        { name: 'HR Interview', type: 'HR', durationMins: 20, questions: ['Strengths and weaknesses'] }],
      tips: 'Basic DBMS + OOP is enough. Be confident about your project.', tags: ['oop', 'sql', 'dbms', 'fresher'], author: author(byName('Persistent Systems')) },
    { company: 'Accenture', role: 'Associate Software Engineer', year: 2026, verdict: 'REJECTED', difficulty: 2,
      title: 'Accenture: cleared cognitive, missed in communication round',
      rounds: [
        { name: 'Cognitive Assessment', type: 'APTITUDE', durationMins: 90, questions: ['Abstract reasoning', 'Common applications & MS Office'] },
        { name: 'Coding Assessment', type: 'CODING', durationMins: 45, questions: ['Count vowels in a string', 'Sum of array except min and max'] },
        { name: 'Communication + Interview', type: 'HR', durationMins: 30, questions: ['Read a paragraph aloud', 'Introduce yourself'] }],
      tips: 'Practise speaking clearly; the communication test is automated and strict.', tags: ['aptitude', 'communication', 'fresher'],
      author: placed[0] ? author(placed[0], 'STUDENT') : author(alumni[0]) },
  ];
  // spread createdAt and add upvotes
  const docs = experiences.map((e, i) => ({
    ...e, upvotes: alumni.slice(0, (i * 3) % alumni.length).map((a) => a.id), createdAt: days(200 - i * 17),
  }));
  await db.collection('interview_experiences').insertMany(docs);

  // chat threads between the demo student and two alumni
  const conv = (a, b) => [a, b].sort((x, y) => x - y).join('_');
  const msg = (from, to, text, d, read = true) => ({
    conversationId: conv(from.id, to.id), participants: [from.id, to.id],
    from: { userId: from.id, name: from.name, role: from.role }, to: { userId: to.id, name: to.name, role: to.role },
    text, createdAt: d, readAt: read ? d : null,
  });
  const s = { ...demo, role: 'STUDENT' };
  const a1 = { ...alumni[0], role: 'ALUMNI' };
  const a2 = { ...(alumni.find((a) => a.current_company === 'Deutsche Bank') || alumni[1]), role: 'ALUMNI' };
  const t = (dd, h) => new Date(days(dd).getTime() + h * 3600000);
  await db.collection('messages').insertMany([
    msg(s, a1, 'Hi sir, I am Shreya from CSE 2027. Could you guide me on preparing for product-company interviews?', t(6, 1)),
    msg(a1, s, 'Hi Shreya! Sure. Start with arrays, strings, trees and graphs. 2 problems a day is enough if you revise them.', t(6, 3)),
    msg(s, a1, 'Thank you! How important is system design for freshers?', t(5, 2)),
    msg(a1, s, 'Basic LLD is enough: classes, interfaces, an LRU cache, a parking lot. Also know DBMS well: indexing, transactions.', t(5, 4)),
    msg(a1, s, 'Share your resume link here and I will review it this weekend.', t(1, 2), false),
    msg(s, a2, 'Hello ma’am, I have the Mastercard offer pending. Is BFSI tech a good start?', t(3, 1)),
    msg(a2, s, 'Congratulations! Yes, the engineering culture is good and you get strong fundamentals in Java and SQL.', t(2, 5), false),
  ]);

  await db.collection('activity_logs').insertMany([
    { actor: { id: s.id, role: 'STUDENT', email: 'student@college.edu' }, action: 'LOGIN', entity: 'user', entityId: s.id, meta: {}, at: days(1) },
    { actor: { id: a1.id, role: 'ALUMNI', email: 'alumni@college.edu' }, action: 'EXPERIENCE_SHARED', entity: 'experience', entityId: null, meta: { company: 'Microsoft' }, at: days(2) },
  ]);

  console.log(`MongoDB seeded: ${docs.length} experiences, 7 messages, 2 activity logs`);
  await mongo.close();
})().catch((e) => { console.error(e); process.exit(1); });
