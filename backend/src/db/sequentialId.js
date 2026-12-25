/**
 * Per-table numeric string ids: 001, 002, … (min 3 digits, then unpadded).
 */

const TABLES_WITH_NUMERIC_ID = [
  'superadmin',
  'admin',
  'users',
  'machine_logs',
  'suction_log',
  'gps_locations',
  'camera_videos',
  'camera_video_pending',
  'saved_videos',
  'saved_images',
  'sweeping_projects',
  'sweeping_machines',
  'sweeping_roads',
  'sweeping_daily_plans',
  'sweeping_plan_vs_actual',
  'media_files',
];

function formatSequentialId(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 1) {
    throw new Error(`Invalid sequential id number: ${n}`);
  }
  const s = String(Math.floor(num));
  return s.length >= 3 ? s : s.padStart(3, '0');
}

function isNumericId(s) {
  return typeof s === 'string' && /^\d+$/.test(s);
}

async function maxNumericId(pool, table) {
  const [rows] = await pool.execute(
    `SELECT COALESCE(MAX(CAST(id AS UNSIGNED)), 0) AS m FROM \`${table}\` WHERE id REGEXP '^[0-9]+$'`
  );
  return Number(rows[0]?.m) || 0;
}

const _seededTables = new Set();

async function ensureSequenceTable(conn) {
  await conn.execute(
    `CREATE TABLE IF NOT EXISTS \`id_sequences\` (
      \`table_name\` VARCHAR(64) NOT NULL PRIMARY KEY,
      \`last_id\` BIGINT UNSIGNED NOT NULL DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
  );
}

async function ensureSequenceRow(conn, table) {
  if (_seededTables.has(table)) return;
  const maxId = await maxNumericId(conn, table);
  await conn.execute(
    'INSERT IGNORE INTO `id_sequences` (`table_name`, `last_id`) VALUES (?, ?)',
    [table, maxId]
  );
  await conn.execute(
    'UPDATE `id_sequences` SET `last_id` = GREATEST(`last_id`, ?) WHERE `table_name` = ?',
    [maxId, table]
  );
  _seededTables.add(table);
}

async function seedAllSequences(pool) {
  const conn = await pool.getConnection();
  try {
    await ensureSequenceTable(conn);
    for (const table of TABLES_WITH_NUMERIC_ID) {
      try {
        await ensureSequenceRow(conn, table);
      } catch {
        /* table may not exist yet */
      }
    }
  } finally {
    conn.release();
  }
}

async function resyncSequence(pool, table) {
  if (!TABLES_WITH_NUMERIC_ID.includes(table)) return;
  const conn = await pool.getConnection();
  try {
    await ensureSequenceTable(conn);
    _seededTables.delete(table);
    await ensureSequenceRow(conn, table);
  } finally {
    conn.release();
  }
}

async function allocateNextId(pool, table) {
  if (!TABLES_WITH_NUMERIC_ID.includes(table)) {
    throw new Error(`allocateNextId: unsupported table ${table}`);
  }
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const conn = await pool.getConnection();
    try {
      if (!_seededTables.has(table)) {
        await ensureSequenceTable(conn);
        await ensureSequenceRow(conn, table);
      }
      await conn.execute(
        'UPDATE `id_sequences` SET `last_id` = LAST_INSERT_ID(`last_id` + 1) WHERE `table_name` = ?',
        [table]
      );
      const [rows] = await conn.execute('SELECT LAST_INSERT_ID() AS n');
      const next = Number(rows[0]?.n) || 0;
      if (next > 0) {
        return formatSequentialId(next);
      }
      _seededTables.delete(table);
    } catch (e) {
      if (e && e.code === 'ER_NO_SUCH_TABLE' && attempt < 3) {
        await ensureSequenceTable(conn);
        _seededTables.delete(table);
        continue;
      }
      if (e && e.code === 'ER_LOCK_DEADLOCK' && attempt < 3) {
        continue;
      }
      throw e;
    } finally {
      conn.release();
    }
  }
  throw new Error(`allocateNextId failed for ${table}`);
}

module.exports = {
  TABLES_WITH_NUMERIC_ID,
  formatSequentialId,
  isNumericId,
  maxNumericId,
  seedAllSequences,
  resyncSequence,
  allocateNextId,
};