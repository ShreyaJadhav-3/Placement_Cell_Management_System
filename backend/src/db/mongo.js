// MongoDB (document store) — used where a flexible, nested schema fits
// better than relational tables:
//   messages               chat between students and alumni
//   interview_experiences  nested rounds -> questions, tags, upvotes
//   activity_logs          high-volume event stream with a TTL index
// PostgreSQL stays the system of record for placement data (ACID);
// MongoDB holds semi-structured, high-write data (BASE / eventual).
// If MONGO_URL is not set, the API still runs and these features return 503.
const { MongoClient } = require('mongodb');
const config = require('../config');

let client = null;
let db = null;

async function connectMongo() {
  if (!config.mongoUrl) {
    console.warn('[mongo] MONGO_URL not set — chat, experiences and activity feed are disabled');
    return null;
  }
  try {
    client = new MongoClient(config.mongoUrl, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db(config.mongoDb);
    await ensureIndexes(db);
    console.log('[mongo] connected to', config.mongoDb);
    return db;
  } catch (err) {
    console.error('[mongo] connection failed:', err.message);
    db = null;
    return null;
  }
}

async function ensureIndexes(database) {
  await database.collection('messages').createIndexes([
    { key: { conversationId: 1, createdAt: 1 }, name: 'conv_time' },
    { key: { 'to.userId': 1, readAt: 1 }, name: 'unread_by_receiver' },
  ]);
  await database.collection('interview_experiences').createIndexes([
    { key: { company: 1, year: -1 }, name: 'company_year' },
    { key: { tags: 1 }, name: 'tags_multikey' },                       // multikey index on an array
    { key: { title: 'text', 'rounds.questions': 'text', tips: 'text' }, name: 'full_text' },
  ]);
  await database.collection('activity_logs').createIndexes([
    { key: { at: 1 }, name: 'ttl_90_days', expireAfterSeconds: 60 * 60 * 24 * 90 }, // TTL index
    { key: { 'actor.id': 1, at: -1 }, name: 'actor_time' },
  ]);
}

const getDb = () => db;
const isMongoReady = () => db !== null;
const closeMongo = () => client && client.close();

module.exports = { connectMongo, getDb, isMongoReady, closeMongo, ensureIndexes };
