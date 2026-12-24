/**
 * Replace Mongo-style hex primary keys with 001, 002, … per table.
 * Renames GridFS files under data/media when media_files ids change.
 *
 *   node scripts/renumber-mysql-ids.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });
const fs = require('fs');
const path = require('path');
const { getPool } = require('../src/db/mysqlPool');
const { testConnection, initializeDatabase } = require('../src/mongodb');
const { TABLES_WITH_NUMERIC_ID, formatSequentialId } = require('../src/db/sequentialId');

const GRID_FS_TABLES = ['camera_videos', 'camera_video_pending', 'saved_videos'];

const storageRoot = () =>
  process.env.MEDIA_STORAGE_DIR || path.join(__dirname, '../data/media');

function orderClause(table) {
  const candidates = {
    gps_locations: 'recorded_at ASC, created_at ASC, id ASC',
    machine_logs: 'created_at ASC, id ASC',
    suction_log: 'created_at ASC, id ASC',
    superadmin: 'created_at ASC, id ASC',
    admin: 'created_at ASC, id ASC',
    users: 'created_at ASC, id ASC',
    media_files: 'id ASC',
  };
  return candidates[table] || 'created_at ASC, id ASC';
}

async function widenIdColumns(pool) {
  for (const table of TABLES_WITH_NUMERIC_ID) {
    try {
      await pool.execute(`ALTER TABLE \`${table}\` MODIFY COLUMN id VARCHAR(32) NOT NULL`);
    } catch (e) {
      if (!/doesn't exist|Unknown table/i.test(e.message)) throw e;
    }
  }
  for (const table of GRID_FS_TABLES) {
    try {
      await pool.execute(
        `ALTER TABLE \`${table}\` MODIFY COLUMN grid_fs_id VARCHAR(32) NOT NULL`
      );
    } catch (e) {
      if (!/doesn't exist|Unknown table/i.test(e.message)) throw e;
    }
  }
}

async function renumberTable(pool, table, mediaIdMap) {
  const [exists] = await pool.execute(
    `SELECT COUNT(*) AS c FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = ?`,
    [table]
  );
  if (!Number(exists[0]?.c)) {
    console.log(`  skip ${table} (missing)`);
    return {};
  }

  const [rows] = await pool.execute(`SELECT id FROM \`${table}\` ORDER BY ${orderClause(table)}`);
  if (!rows.length) {
    console.log(`  ${table}: empty`);
    return {};
  }

  const orderedOldIds = [];
  const localMap = {};
  let n = 1;
  for (const row of rows) {
    const oldId = String(row.id);
    orderedOldIds.push(oldId);
    localMap[oldId] = formatSequentialId(n);
    n += 1;
  }

  const needsWork = Object.entries(localMap).some(([old, neu]) => old !== neu);
  if (!needsWork) {
    console.log(`  ${table}: already numeric (${rows.length} row(s))`);
    return localMap;
  }

  const batchSize = table === 'gps_locations' ? 500 : 200;
  for (let i = 0; i < orderedOldIds.length; i += batchSize) {
    const slice = orderedOldIds.slice(i, i + batchSize);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (let j = 0; j < slice.length; j += 1) {
        const oldId = slice[j];
        const temp = `T${i + j + 1}`;
        await conn.execute(`UPDATE \`${table}\` SET id = ? WHERE id = ?`, [temp, oldId]);
      }
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }
  for (let i = 0; i < orderedOldIds.length; i += batchSize) {
    const slice = orderedOldIds.slice(i, i + batchSize);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (let j = 0; j < slice.length; j += 1) {
        const temp = `T${i + j + 1}`;
        const oldId = slice[j];
        const newId = localMap[oldId];
        await conn.execute(`UPDATE \`${table}\` SET id = ? WHERE id = ?`, [newId, temp]);
      }
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }

  if (table === 'media_files') {
    const root = storageRoot();
    if (!fs.existsSync(root)) {
      console.log(`  ${table}: no media dir (${root}), skipped file renames`);
    }
    for (const [oldId, newId] of Object.entries(localMap)) {
      if (oldId === newId) continue;
      if (!fs.existsSync(root)) continue;
      const buckets = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
      for (const b of buckets) {
        const from = path.join(root, b.name, `${oldId}.bin`);
        const to = path.join(root, b.name, `${newId}.bin`);
        if (fs.existsSync(from)) {
          if (fs.existsSync(to)) fs.unlinkSync(to);
          fs.renameSync(from, to);
        }
      }
      await pool.execute(
        `UPDATE media_files SET storage_path = REPLACE(storage_path, ?, ?) WHERE id = ?`,
        [oldId, newId, newId]
      );
    }
  }

  if (GRID_FS_TABLES.includes(table) && mediaIdMap && Object.keys(mediaIdMap).length) {
    for (const [oldGfs, newGfs] of Object.entries(mediaIdMap)) {
      if (oldGfs === newGfs) continue;
      await pool.execute(`UPDATE \`${table}\` SET grid_fs_id = ? WHERE grid_fs_id = ?`, [
        newGfs,
        oldGfs,
      ]);
    }
  }

  console.log(`  ${table}: renumbered ${rows.length} row(s) → ${formatSequentialId(1)} …`);
  return localMap;
}

async function run() {
  await testConnection();
  await initializeDatabase();
  const pool = getPool();

  console.log('Widening id columns to VARCHAR(32)…');
  await widenIdColumns(pool);

  console.log('Renumbering ids (media_files first)…');
  const mediaIdMap = await renumberTable(pool, 'media_files', null);

  const rest = TABLES_WITH_NUMERIC_ID.filter((t) => t !== 'media_files');
  for (const table of rest) {
    await renumberTable(pool, table, mediaIdMap);
  }

  console.log('Done. Users must log in again if superadmin id changed.');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});