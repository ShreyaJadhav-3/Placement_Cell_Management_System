const config = require('./config');
const app = require('./app');
const { pool } = require('./db/pg');
const { connectMongo, closeMongo } = require('./db/mongo');

async function main() {
  await pool.query('SELECT 1');           // fail fast if PostgreSQL is unreachable
  console.log('[pg] connected');
  await connectMongo();
  const server = app.listen(config.port, () => console.log(`API listening on http://localhost:${config.port}`));

  const shutdown = async () => {
    server.close();
    await Promise.allSettled([pool.end(), closeMongo()]);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start:', err.message);
  process.exit(1);
});
