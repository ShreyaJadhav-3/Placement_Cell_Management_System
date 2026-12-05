// Run every Transaction Lab demo from the terminal:  npm run demo:transactions
const { demos } = require('../src/lab/demos');

const fmt = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

(async () => {
  for (const d of demos) {
    console.log(`\n=== ${d.title} — ${d.subtitle}\n    ${d.concept}\n`);
    const steps = await d.run();
    for (const s of steps) {
      console.log(`${String(s.ms).padStart(5)} ms  ${s.session.padEnd(4)} ${s.sql}`);
      if (s.result !== '') console.log(`${' '.repeat(16)}→ ${fmt(s.result)}`);
      if (s.note) console.log(`${' '.repeat(16)}# ${s.note}`);
    }
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
