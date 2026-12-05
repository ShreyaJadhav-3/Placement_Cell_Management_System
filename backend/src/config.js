require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/pcms',
  databaseSsl: process.env.DATABASE_SSL === 'true',
  mongoUrl: process.env.MONGO_URL || '',
  mongoDb: process.env.MONGO_DB || 'pcms',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  isProd: process.env.NODE_ENV === 'production',
};

if (!config.jwtSecret) {
  if (config.isProd) throw new Error('JWT_SECRET must be set in production');
  config.jwtSecret = 'dev-only-secret-change-me';
  console.warn('[config] JWT_SECRET not set, using an insecure development secret');
}

module.exports = config;
