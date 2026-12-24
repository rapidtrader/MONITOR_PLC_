/**
 * One-time copy: MongoDB (Atlas/local) → MySQL (plc_data).
 *
 *   set SOURCE_MONGODB_URI=mongodb+srv://...
 *   set SOURCE_MONGODB_DB_NAME=gpsDB
 *   node scripts/migrate-mongo-to-mysql.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });
const { MongoClient } = require('mongodb');
const { testConnection, initializeDatabase, getDatabase } = require('../src/mongodb');

const SOURCE_URI = process.env.SOURCE_MONGODB_URI || process.env.MONGODB_URI;
const SOURCE_DB = process.env.SOURCE_MONGODB_DB_NAME || process.env.MONGODB_DB_NAME || 'gpsDB';

/** Mongo collection name → MySQL logical collection */
const COLLECTIONS = [
  ['hmi32_latest', 'hmi32_latest'],
  ['hmi32_history', 'machine_logs'],
  ['machineinfos', 'machineinfos'],
  ['productionrunlogs', 'suction_log'],
  ['runtime_data', 'runtime_data'],
  ['gps_locations', 'gps_locations'],
  ['sweeping_projects', 'sweeping_projects'],
  ['sweeping_machines', 'sweeping_machines'],
  ['sweeping_roads', 'sweeping_roads'],
  ['sweeping_daily_plans', 'sweeping_daily_plans'],
];

async function copyToMysql(name, docs) {
  const col = getDatabase().collection(name);
  let n = 0;
  for (const doc of docs) {
    const plain = { ...doc };
    if (plain._id && typeof plain._id === 'object' && plain._id.toString) {
      plain._id = plain._id.toString();
    }
    if (name === 'machine_logs') {
      if (!plain.gps) plain.gps = {};
    }
    if (name === 'hmi32_latest' && plain.machineId) {
      const { machineId, ...rest } = plain;
      delete rest._id;
      await col.updateOne({ machineId }, { $set: { ...rest, machineId } }, { upsert: true });
    } else {
      await col.insertOne(plain);
    }
    n += 1;
  }
  return n;
}

async function run() {
  if (!SOURCE_URI) {
    console.error('Set SOURCE_MONGODB_URI (or MONGODB_URI) in .env');
    process.exit(1);
  }

  await testConnection();
  await initializeDatabase();

  const client = new MongoClient(SOURCE_URI);
  await client.connect();
  const sourceDb = client.db(SOURCE_DB);
  console.log(`Mongo source: ${SOURCE_DB}`);

  let total = 0;
  for (const [mongoName, mysqlName] of COLLECTIONS) {
    const docs = await sourceDb.collection(mongoName).find({}).toArray();
    if (!docs.length) {
      console.log(`  ${mysqlName}: 0`);
      continue;
    }
    const n = await copyToMysql(mysqlName, docs);
    console.log(`  ${mysqlName}: ${n} (from Mongo ${mongoName})`);
    total += n;
  }

  await client.close();
  console.log(`Done. ${total} document(s) into MySQL (${process.env.DB_NAME || 'plc_data'})`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});