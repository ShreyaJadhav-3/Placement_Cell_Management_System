const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config');
const { requireAuth } = require('./middleware/auth');
const { errorHandler } = require('./utils/http');
const { query } = require('./db/pg');
const { isMongoReady } = require('./db/mongo');

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.corsOrigin, credentials: false }));
app.use(express.json({ limit: '200kb' }));
if (!config.isProd) app.use(morgan('dev'));

app.get('/api/health', async (_req, res) => {
  const pg = await query('SELECT 1').then(() => true).catch(() => false);
  res.json({ status: pg ? 'ok' : 'degraded', postgres: pg, mongo: isMongoReady(), time: new Date().toISOString() });
});

// public
app.use('/api/auth', require('./routes/auth'));
app.use('/api/public', require('./routes/public'));

// everything below needs a valid token
app.use('/api', requireAuth);
app.use('/api/admin', require('./routes/admin'));
app.use('/api/companies', require('./routes/companies'));
app.use('/api/drives', require('./routes/drives'));
app.use('/api/applications', require('./routes/applications'));
app.use('/api/students', require('./routes/students'));
app.use('/api/trainings', require('./routes/trainings'));
app.use('/api/notices', require('./routes/notices'));
app.use('/api/alumni', require('./routes/alumni'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/experiences', require('./routes/experiences'));
app.use('/api/reports', require('./routes/reports'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);

module.exports = app;
