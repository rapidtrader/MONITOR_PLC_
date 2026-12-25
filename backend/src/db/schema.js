const mysql = require('mysql2/promise');
const { getPool, mysqlConfig } = require('./mysqlPool');
const { TABLES_WITH_NUMERIC_ID, seedAllSequences } = require('./sequentialId');

const ensureDatabase = async () => {
  const { host, user, password, database } = mysqlConfig;
  const conn = await mysql.createConnection({ host, user, password });
  await conn.execute(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();
};

const statements = [
  `CREATE TABLE IF NOT EXISTS superadmin (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    username VARCHAR(128) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    last_login DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS admin (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    username VARCHAR(128) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    allowed_modules JSON NULL,
    allowed_machine_ids JSON NULL,
    created_by VARCHAR(128) NULL,
    email VARCHAR(255) NULL,
    phone VARCHAR(32) NULL,
    last_login DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    username VARCHAR(128) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    allowed_modules JSON NULL,
    allowed_machine_ids JSON NULL,
    created_by VARCHAR(128) NULL,
    email VARCHAR(255) NULL,
    phone VARCHAR(32) NULL,
    last_login DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS hmi32_latest (
    machine_id VARCHAR(128) NOT NULL PRIMARY KEY,
    updated_at DATETIME(3) NULL,
    doc JSON NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS id_sequences (
    table_name VARCHAR(64) NOT NULL PRIMARY KEY,
    last_id BIGINT UNSIGNED NOT NULL DEFAULT 0
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS saved_images (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    machine_id VARCHAR(128) NOT NULL,
    source VARCHAR(16) NOT NULL DEFAULT 'ahd',
    camera_channel VARCHAR(32) NOT NULL,
    camera_name VARCHAR(128) NOT NULL DEFAULT '',
    filename VARCHAR(255) NOT NULL,
    rel_path VARCHAR(512) NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    captured_at DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    KEY idx_saved_images_machine_time (machine_id, captured_at DESC),
    KEY idx_saved_images_time (captured_at DESC)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS machine_logs (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    machine_id VARCHAR(128) NOT NULL,
    state JSON NULL,
    adc JSON NULL,
    distance JSON NULL,
    runtime JSON NULL,
    plc JSON NULL,
    gps JSON NULL,
    source VARCHAR(64) NULL,
    updated_at DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    KEY idx_machine_logs_machine_updated (machine_id, updated_at DESC),
    KEY idx_machine_logs_updated (updated_at DESC)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS machineinfos (
    machine_id VARCHAR(128) NOT NULL PRIMARY KEY,
    client_name VARCHAR(255) NOT NULL DEFAULT '',
    location VARCHAR(255) NOT NULL DEFAULT '',
    vehicle_plate_no VARCHAR(128) NOT NULL DEFAULT '',
    password VARCHAR(255) NOT NULL DEFAULT '',
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS suction_log (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    machine_id VARCHAR(128) NOT NULL,
    run_date VARCHAR(32) NULL,
    start_time VARCHAR(32) NULL,
    stop_time VARCHAR(32) NULL,
    total_running_time INT NOT NULL DEFAULT 0,
    total_running_time_formatted VARCHAR(32) NOT NULL DEFAULT '00:00:00',
    synced TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL,
    KEY idx_suction_machine_created (machine_id, created_at DESC),
    KEY idx_suction_date (run_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS runtime_data (
    machine_id VARCHAR(128) NOT NULL PRIMARY KEY,
    suction_total_seconds DOUBLE NOT NULL DEFAULT 0,
    suction_total_hours DOUBLE NOT NULL DEFAULT 0,
    daily_seconds JSON NULL,
    updated_at DATETIME(3) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS gps_locations (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    device_id VARCHAR(128) NOT NULL,
    latitude DOUBLE NOT NULL,
    longitude DOUBLE NOT NULL,
    speed DOUBLE NOT NULL DEFAULT 0,
    altitude DOUBLE NOT NULL DEFAULT 0,
    satellites INT NULL,
    fix_valid TINYINT(1) NOT NULL DEFAULT 1,
    recorded_at DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'pi',
    payload JSON NULL,
    KEY idx_gps_device_recorded (device_id, recorded_at DESC, created_at DESC),
    KEY idx_gps_recorded (recorded_at DESC)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS camera_videos (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    machine_id VARCHAR(128) NOT NULL,
    title VARCHAR(255) NOT NULL DEFAULT '',
    camera_channel VARCHAR(32) NULL,
    filename VARCHAR(255) NOT NULL DEFAULT '',
    mime_type VARCHAR(128) NOT NULL DEFAULT 'video/mp4',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    duration_sec DOUBLE NULL,
    grid_fs_id VARCHAR(32) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    UNIQUE KEY uniq_cam_channel (machine_id, camera_channel),
    KEY idx_cam_machine_created (machine_id, created_at DESC),
    UNIQUE KEY uniq_grid_fs (grid_fs_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS camera_video_pending (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    machine_id VARCHAR(128) NOT NULL,
    camera_channel VARCHAR(32) NOT NULL,
    grid_fs_id VARCHAR(32) NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    duration_sec DOUBLE NULL,
    mime_type VARCHAR(128) NOT NULL DEFAULT 'video/mp4',
    created_at DATETIME(3) NOT NULL,
    KEY idx_pending_machine (machine_id, camera_channel, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS saved_videos (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    machine_id VARCHAR(128) NOT NULL,
    title VARCHAR(255) NOT NULL DEFAULT '',
    camera_channel VARCHAR(32) NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'ahd',
    filename VARCHAR(255) NOT NULL DEFAULT '',
    mime_type VARCHAR(128) NOT NULL DEFAULT 'video/mp4',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    duration_sec DOUBLE NULL,
    grid_fs_id VARCHAR(32) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    UNIQUE KEY uniq_saved_grid (grid_fs_id),
    KEY idx_saved_machine (machine_id, created_at DESC),
    KEY idx_saved_created (created_at DESC)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS sweeping_projects (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    project_id VARCHAR(64) NOT NULL UNIQUE,
    project_name VARCHAR(255) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    speed_limit_kmh DOUBLE NOT NULL DEFAULT 0,
    completion_pct DOUBLE NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS sweeping_machines (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    machine_id VARCHAR(128) NOT NULL UNIQUE,
    machine_name VARCHAR(255) NOT NULL,
    vehicle_number VARCHAR(128) NOT NULL DEFAULT '',
    assigned_project_id VARCHAR(64) NOT NULL DEFAULT '',
    assigned_project_name VARCHAR(255) NOT NULL DEFAULT '',
    sweeping_km_per_day DOUBLE NOT NULL DEFAULT 0,
    work_start_time VARCHAR(8) NOT NULL DEFAULT '08:00',
    work_end_time VARCHAR(8) NOT NULL DEFAULT '18:00',
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    KEY idx_sweep_mach_project (assigned_project_id, created_at DESC)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS sweeping_roads (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    road_id VARCHAR(128) NOT NULL UNIQUE,
    road_name VARCHAR(255) NOT NULL,
    assigned_project_id VARCHAR(64) NOT NULL DEFAULT '',
    assigned_project_name VARCHAR(255) NOT NULL DEFAULT '',
    area_name VARCHAR(255) NOT NULL DEFAULT '',
    colony_name VARCHAR(255) NOT NULL DEFAULT '',
    length_km DOUBLE NULL,
    frequency VARCHAR(32) NOT NULL DEFAULT 'Daily',
    assigned_machine_id VARCHAR(128) NOT NULL DEFAULT '',
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    gps_points JSON NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    KEY idx_roads_project (assigned_project_id, created_at DESC)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS sweeping_daily_plans (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    assigned_project_id VARCHAR(64) NOT NULL,
    assigned_project_name VARCHAR(255) NOT NULL DEFAULT '',
    plan_date VARCHAR(16) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Planned',
    stats JSON NULL,
    machines JSON NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    UNIQUE KEY uniq_plan_project_date (assigned_project_id, plan_date),
    KEY idx_plan_date (plan_date DESC)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS sweeping_plan_vs_actual (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    assigned_project_id VARCHAR(64) NOT NULL,
    assigned_project_name VARCHAR(255) NOT NULL DEFAULT '',
    plan_date VARCHAR(16) NOT NULL,
    has_plan TINYINT(1) NOT NULL DEFAULT 1,
    summary JSON NULL,
    machines JSON NULL,
    computed_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    UNIQUE KEY uniq_pva_project_date (assigned_project_id, plan_date),
    KEY idx_pva_plan_date (plan_date DESC),
    KEY idx_pva_project (assigned_project_id, plan_date DESC)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS media_files (
    id VARCHAR(32) NOT NULL PRIMARY KEY,
    bucket_name VARCHAR(128) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    content_type VARCHAR(128) NOT NULL DEFAULT '',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    storage_path VARCHAR(512) NOT NULL,
    KEY idx_media_bucket (bucket_name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

const tableExists = async (pool, db, name) => {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS c FROM information_schema.tables
     WHERE table_schema = ? AND table_name = ?`,
    [db, name]
  );
  return Number(rows[0]?.c) > 0;
};

const mergeLegacyIntoNew = async (pool, from, to) => {
  const [rows] = await pool.execute(`SELECT COUNT(*) AS c FROM \`${from}\``);
  const count = Number(rows[0]?.c) || 0;
  if (count === 0) {
    await pool.execute(`DROP TABLE \`${from}\``);
    return;
  }
  const cols = 'id, username, password_hash, is_active, last_login, created_at, updated_at';
  await pool.execute(`INSERT IGNORE INTO \`${to}\` (${cols}) SELECT ${cols} FROM \`${from}\``);
  await pool.execute(`DROP TABLE \`${from}\``);
  console.log(`[db] Merged ${count} row(s) from ${from} → ${to}`);
};

const migrateLegacyTableNames = async (pool) => {
  const db = mysqlConfig.database;
  const copySuctionLog = async (p, from, to) => {
    const [rows] = await p.execute(`SELECT COUNT(*) AS c FROM \`${from}\``);
    const count = Number(rows[0]?.c) || 0;
    if (count === 0) {
      await p.execute(`DROP TABLE \`${from}\``);
      return;
    }
    await p.execute(
      `INSERT IGNORE INTO \`${to}\`
        (id, machine_id, run_date, start_time, stop_time, total_running_time, total_running_time_formatted, synced, created_at)
       SELECT id, machine_id, run_date, start_time, stop_time, total_running_time, total_running_time_formatted, synced, created_at
       FROM \`${from}\``
    );
    await p.execute(`DROP TABLE \`${from}\``);
    console.log(`[db] Merged ${count} row(s) from ${from} → ${to}`);
  };

  const renames = [
    ['hmi32_users', 'superadmin', mergeLegacyIntoNew],
    ['productionrunlogs', 'suction_log', copySuctionLog],
    ['hmi32_history', 'machine_logs', async (p, from, to) => {
      const [rows] = await p.execute(`SELECT COUNT(*) AS c FROM \`${from}\``);
      const count = Number(rows[0]?.c) || 0;
      if (count === 0) {
        await p.execute(`DROP TABLE \`${from}\``);
        return;
      }
      await p.execute(
        `INSERT INTO \`${to}\`
          (id, machine_id, state, adc, distance, runtime, plc, gps, source, updated_at, created_at)
         SELECT id, machine_id, state, adc, distance, runtime, plc, JSON_OBJECT(), source, updated_at, created_at
         FROM \`${from}\``
      );
      await p.execute(`DROP TABLE \`${from}\``);
      console.log(`[db] Merged ${count} row(s) from ${from} → ${to}`);
    }],
  ];
  for (const [from, to, mergeFn] of renames) {
    const hasFrom = await tableExists(pool, db, from);
    const hasTo = await tableExists(pool, db, to);
    if (hasFrom && !hasTo) {
      await pool.execute(`RENAME TABLE \`${from}\` TO \`${to}\``);
      console.log(`[db] Renamed table ${from} → ${to}`);
    } else if (hasFrom && hasTo && mergeFn) {
      await mergeFn(pool, from, to);
    }
  }
  if (await tableExists(pool, db, 'machine_logs')) {
    try {
      await pool.execute('ALTER TABLE machine_logs ADD COLUMN gps JSON NULL AFTER plc');
    } catch {
      /* column exists */
    }
  }
};

const migrateIdColumnWidths = async (pool) => {
  for (const table of TABLES_WITH_NUMERIC_ID) {
    try {
      await pool.execute(`ALTER TABLE \`${table}\` MODIFY COLUMN id VARCHAR(32) NOT NULL`);
    } catch {
      /* table or column missing */
    }
  }
  for (const table of ['camera_videos', 'camera_video_pending', 'saved_videos']) {
    try {
      await pool.execute(
        `ALTER TABLE \`${table}\` MODIFY COLUMN grid_fs_id VARCHAR(32) NOT NULL`
      );
    } catch {
      /* */
    }
  }
};

const dropRemovedTables = async (pool) => {
  try {
    await pool.execute('DROP TABLE IF EXISTS `pi_data`');
    console.log('[db] Dropped removed table pi_data (if existed)');
  } catch (e) {
    console.warn('[db] drop pi_data:', e.message);
  }
};

const initializeSchema = async () => {
  await ensureDatabase();
  const pool = getPool();
  await migrateLegacyTableNames(pool);
  for (const sql of statements) {
    await pool.execute(sql);
  }
  await migrateLegacyTableNames(pool);
  await dropRemovedTables(pool);
  await migrateIdColumnWidths(pool);
  await migrateAuthAllowedModules(pool);
  await migratePerformanceIndexes(pool);
  await seedAllSequences(pool);
};

const migratePerformanceIndexes = async (pool) => {
  try {
    const [rows] = await pool.execute(
      `SHOW INDEX FROM \`machine_logs\` WHERE Key_name = 'idx_machine_logs_updated'`
    );
    if (!rows || rows.length === 0) {
      await pool.execute(
        'ALTER TABLE `machine_logs` ADD INDEX `idx_machine_logs_updated` (`updated_at` DESC)'
      );
      console.log('[db] Added index idx_machine_logs_updated on machine_logs');
    }
  } catch (e) {
    console.warn('[db] idx_machine_logs_updated skipped:', e.message);
  }
};

const migrateAuthAllowedModules = async (pool) => {
  for (const table of ['admin', 'users']) {
    try {
      await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN allowed_modules JSON NULL`);
    } catch {
      /* exists */
    }
    try {
      await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN allowed_machine_ids JSON NULL`);
    } catch {
      /* exists */
    }
    try {
      await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN allowed_cameras JSON NULL`);
    } catch {
      /* exists */
    }
    try {
      await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN created_by VARCHAR(128) NULL`);
    } catch {
      /* exists */
    }
  }
  for (const table of ['admin', 'users']) {
    for (const col of [
      ['email', 'VARCHAR(255) NULL'],
      ['phone', 'VARCHAR(32) NULL'],
    ]) {
      try {
        await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${col[0]}\` ${col[1]}`);
      } catch {
        /* exists */
      }
    }
  }
};

module.exports = { initializeSchema };