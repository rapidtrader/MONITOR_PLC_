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

async function allocateNextId(pool, table) {
  if (!TABLES_WITH_NUMERIC_ID.includes(table)) {
    throw new Error(`allocateNextId: unsupported table ${table}`);
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      `SELECT COALESCE(MAX(CAST(id AS UNSIGNED)), 0) + 1 AS n
       FROM \`${table}\` WHERE id REGEXP '^[0-9]+$' FOR UPDATE`
    );
    const next = Number(rows[0]?.n) || 1;
    const id = formatSequentialId(next);
    await conn.commit();
    return id;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

module.exports = {
  TABLES_WITH_NUMERIC_ID,
  formatSequentialId,
  isNumericId,
  maxNumericId,
  allocateNextId,
};