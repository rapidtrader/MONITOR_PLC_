/**
 * Fix existing MySQL data after schema/table renames.
 * - For 001-style ids run: npm run renumber:mysql
 * - Pull missing rows from Mongo (no duplicate machine_logs / productionrunlogs)
 *
 *   set SOURCE_MONGODB_URI=...
 *   node scripts/repair-mysql-data.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });
const { MongoClient } = require('mongodb');
const { testConnection, initializeDatabase, getDatabase } = require('../src/mongodb');
const { getPool, toMysqlDate } = require('../src/db/mysqlPool');

const SOURCE_URI = process.env.SOURCE_MONGODB_URI || process.env.MONGODB_URI;
const SOURCE_DB = process.env.SOURCE_MONGODB_DB_NAME || process.env.MONGODB_DB_NAME || 'gpsDB';

const ID_TABLES = [
  'superadmin',
  'admin',
  'users',
  'machine_logs',
  'suction_log',
  'gps_locations',
  'camera_videos',
  'camera_video_pending',
  'saved_videos',
  'sweeping_projects',
  'sweeping_machines',
  'sweeping_roads',
  'sweeping_daily_plans',
];

async function countTable(pool, table) {
  try {
    const [r] = await pool.execute(`SELECT COUNT(*) AS c FROM \`${table}\``);
    return Number(r[0].c) || 0;
  } catch {
    return -1;
  }
}

function plainDoc(doc) {
  const plain = { ...doc };
  if (plain._id && typeof plain._id === 'object' && plain._id.toString) {
    plain._id = plain._id.toString();
  }
  return plain;
}

async function upsertLatest(doc) {
  const col = getDatabase().collection('hmi32_latest');
  const { machineId, ...rest } = plainDoc(doc);
  if (!machineId) return false;
  delete rest._id;
  await col.updateOne({ machineId }, { $set: { ...rest, machineId } }, { upsert: true });
  return true;
}

async function upsertByKey(doc, collection, keyField) {
  const col = getDatabase().collection(collection);
  const plain = plainDoc(doc);
  const key = plain[keyField];
  if (!key) return false;
  const existing = await col.findOne({ [keyField]: key });
  if (existing) {
    await col.updateOne({ [keyField]: key }, { $set: plain });
    return false;
  }
  await col.insertOne(plain);
  return true;
}

async function insertIfNewId(doc, collection) {
  const col = getDatabase().collection(collection);
  const plain = plainDoc(doc);
  const id = String(plain._id || '');
  if (!id) return false;
  const existing = await col.findOne({ _id: id });
  if (existing) return false;
  if (collection === 'machine_logs' && !plain.gps) plain.gps = {};
  await col.insertOne(plain);
  return true;
}

const padId24 = (id) => {
  const s = String(id || '').replace(/[^a-f0-9]/gi, '').toLowerCase();
  if (s.length >= 24) return s.slice(0, 24);
  return s.padEnd(24, '0');
};

async function bulkInsertGps(pool, docs) {
  if (!docs.length) return 0;
  const placeholders = [];
  const params = [];
  for (const doc of docs) {
    const plain = plainDoc(doc);
    const id = padId24(plain._id);
    if (!id || !plain.deviceId) continue;
    placeholders.push('(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    params.push(
      id,
      String(plain.deviceId).trim(),
      Number(plain.latitude),
      Number(plain.longitude),
      Number(plain.speed) || 0,
      Number(plain.altitude) || 0,
      plain.satellites != null ? Number(plain.satellites) : null,
      plain.fixValid !== false ? 1 : 0,
      toMysqlDate(plain.recorded_at || plain.created_at || new Date()),
      toMysqlDate(plain.created_at || new Date()),
      plain.source || 'pi',
      JSON.stringify(plain.payload || plain.raw || {})
    );
  }
  if (!placeholders.length) return 0;
  const sql = `INSERT IGNORE INTO gps_locations
    (id, device_id, latitude, longitude, speed, altitude, satellites, fix_valid, recorded_at, created_at, source, payload)
    VALUES ${placeholders.join(', ')}`;
  const [res] = await pool.execute(sql, params);
  return res.affectedRows || 0;
}

async function importGpsFromMongo(sourceDb, pool) {
  const BATCH = 400;
  let batch = [];
  let inserted = 0;
  let seen = 0;
  const cursor = sourceDb.collection('gps_locations').find({});
  for await (const doc of cursor) {
    seen += 1;
    batch.push(doc);
    if (batch.length >= BATCH) {
      inserted += await bulkInsertGps(pool, batch);
      batch = [];
      if (seen % 2000 === 0) console.log(`    gps_locations… ${seen} read, ${inserted} inserted`);
    }
  }
  if (batch.length) inserted += await bulkInsertGps(pool, batch);
  console.log(`  gps_locations: ${seen} in Mongo → +${inserted} new rows`);
}

async function repairFromMongo(sourceDb) {
  const pool = getPool();

  const latest = await sourceDb.collection('hmi32_latest').find({}).toArray();
  for (const doc of latest) await upsertLatest(doc);
  console.log(`  hmi32_latest: ${latest.length} upserted`);

  const runtime = await sourceDb.collection('runtime_data').find({}).toArray();
  for (const doc of runtime) await upsertByKey(doc, 'runtime_data', 'machineId');
  console.log(`  runtime_data: ${runtime.length} upserted`);

  const infos = await sourceDb.collection('machineinfos').find({}).toArray();
  for (const doc of infos) await upsertByKey(doc, 'machineinfos', 'machineId');
  console.log(`  machineinfos: ${infos.length} upserted`);

  await importGpsFromMongo(sourceDb, pool);

  const smallCollections = [
    ['productionrunlogs', 'suction_log'],
    ['hmi32_history', 'machine_logs'],
    ['sweeping_projects', 'sweeping_projects'],
    ['sweeping_machines', 'sweeping_machines'],
    ['sweeping_roads', 'sweeping_roads'],
    ['sweeping_daily_plans', 'sweeping_daily_plans'],
  ];
  for (const [mongo, mysql] of smallCollections) {
    const docs = await sourceDb.collection(mongo).find({}).toArray();
    let added = 0;
    for (const doc of docs) {
      if (await insertIfNewId(doc, mysql)) added += 1;
    }
    console.log(`  ${mongo}: ${docs.length} in Mongo → +${added} new`);
  }
}

async function backfillLatestGpsOnLogs(pool) {
  const [latest] = await pool.execute('SELECT machine_id, doc FROM hmi32_latest');
  for (const row of latest) {
    const doc = typeof row.doc === 'string' ? JSON.parse(row.doc) : row.doc;
    const gps = doc?.gps;
    if (!gps || typeof gps !== 'object') continue;
    const [res] = await pool.execute(
      `UPDATE machine_logs SET gps = ? WHERE machine_id = ? AND (gps IS NULL OR JSON_LENGTH(gps) = 0)`,
      [JSON.stringify(gps), row.machine_id]
    );
    if (res.affectedRows) {
      console.log(`  machine_logs: GPS backfill ${res.affectedRows} row(s) for ${row.machine_id}`);
    }
  }
}

async function run() {
  await testConnection();
  await initializeDatabase();
  const pool = getPool();

  if (SOURCE_URI) {
    console.log('Syncing missing / newer data from Mongo…');
    const client = new MongoClient(SOURCE_URI);
    await client.connect();
    await repairFromMongo(client.db(SOURCE_DB));
    await client.close();
  } else {
    console.log('SOURCE_MONGODB_URI not set — skip Mongo sync');
  }

  console.log('Backfill GPS on machine_logs from hmi32_latest…');
  await backfillLatestGpsOnLogs(pool);

  console.log('Final counts:');
  for (const t of [
    'superadmin',
    'machine_logs',
    'hmi32_latest',
    'runtime_data',
    'gps_locations',
    'machineinfos',
    'suction_log',
  ]) {
    const c = await countTable(pool, t);
    if (c >= 0) console.log(`  ${t}: ${c}`);
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});