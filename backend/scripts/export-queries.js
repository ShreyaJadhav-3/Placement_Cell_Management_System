// Writes the Lab catalogue to database/postgres/07_syllabus_queries.sql
const fs = require('fs');
const path = require('path');
const { units, queries } = require('../src/lab/catalog');

let out = `-- =====================================================================
--  07_syllabus_queries.sql — every DBMS syllabus topic as a query on
--  this project's database. Generated from backend/src/lab/catalog.js
--  (the same queries run on the "DBMS Lab" page). Read-only; safe to run.
-- =====================================================================\n`;
for (const u of units) {
  const items = queries.filter((q) => q.unit === u.id);
  if (!items.length) continue;
  out += `\n\n-- #####################################################################\n-- ${u.title}\n-- #####################################################################\n`;
  for (const q of items) {
    const concept = q.concept.replace(/(.{1,90})(\s|$)/g, '--   $1\n');
    out += `\n-- ---------------------------------------------------------------------\n-- ${q.topic}: ${q.title}${q.runnable ? '' : '   [reference only]'}\n${concept}-- ---------------------------------------------------------------------\n`;
    out += q.runnable ? `${q.sql.replace(/;?\s*$/, ';')}\n` : `/*\n${q.sql}\n*/\n`;
  }
}
const file = path.resolve(__dirname, '../../database/postgres/07_syllabus_queries.sql');
fs.writeFileSync(file, out);
console.log('Wrote', file, `(${queries.length} queries)`);
