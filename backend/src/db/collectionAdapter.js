const { getPool, toMysqlDate, parseJsonColumn } = require('./mysqlPool');
const { ObjectId } = require('./objectId');
const { allocateNextId, resyncSequence, TABLES_WITH_NUMERIC_ID } = require('./sequentialId');
const { makeAuthTableMapper, asObjectId } = require('./authTableMapper');

const COLLECTION_ALIASES = {
  hmi32_users: 'superadmin',
  hmi32_history: 'machine_logs',
  productionrunlogs: 'suction_log',
};

const gridIdField = (hex) => (hex ? new ObjectId(String(hex)) : null);

/** Mongo-shaped document helpers per logical collection */
const mappers = {
  superadmin: makeAuthTableMapper('superadmin'),
  admin: makeAuthTableMapper('admin', { withModules: true, withContact: true }),
  users: makeAuthTableMapper('users', { withModules: true, withContact: true }),

  hmi32_latest: {
    fromRow(row) {
      if (!row) return null;
      const doc = parseJsonColumn(row.doc) || {};
      return {
        machineId: row.machine_id,
        ...doc,
        updated_at: row.updated_at,
      };
    },
    async upsertMerge(machineId, $set) {
      const pool = getPool();
      const [rows] = await pool.execute('SELECT doc, updated_at FROM hmi32_latest WHERE machine_id = ?', [
        machineId,
      ]);
      const prev = rows[0] ? parseJsonColumn(rows[0].doc) || {} : {};
      const merged = { ...prev, ...$set };
      delete merged.machineId;
      const updatedAt = $set.updated_at || new Date();
      await pool.execute(
        `INSERT INTO hmi32_latest (machine_id, updated_at, doc) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE updated_at = VALUES(updated_at), doc = VALUES(doc)`,
        [machineId, toMysqlDate(updatedAt), JSON.stringify(merged)]
      );
    },
  },

  machine_logs: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        machineId: row.machine_id,
        state: parseJsonColumn(row.state) || {},
        adc: parseJsonColumn(row.adc) || {},
        distance: parseJsonColumn(row.distance) || {},
        runtime: parseJsonColumn(row.runtime) || {},
        plc: parseJsonColumn(row.plc) || {},
        gps: parseJsonColumn(row.gps) || {},
        source: row.source,
        updated_at: row.updated_at,
        created_at: row.created_at,
      };
    },
    insertSql(doc, id) {
      return {
        sql: `INSERT INTO machine_logs
          (id, machine_id, state, adc, distance, runtime, plc, gps, source, updated_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.machineId,
          JSON.stringify(doc.state || {}),
          JSON.stringify(doc.adc || {}),
          JSON.stringify(doc.distance || {}),
          JSON.stringify(doc.runtime || {}),
          JSON.stringify(doc.plc || {}),
          JSON.stringify(doc.gps || {}),
          doc.source || null,
          toMysqlDate(doc.updated_at || new Date()),
          toMysqlDate(doc.created_at || new Date()),
        ],
      };
    },
  },

  machineinfos: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row._mongo_id || row.machine_id),
        machineId: row.machine_id,
        clientName: row.client_name,
        location: row.location,
        vehiclePlateNo: row.vehicle_plate_no,
        password: row.password,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    },
    insertSql(doc) {
      const now = doc.created_at || new Date();
      return {
        sql: `INSERT INTO machineinfos
          (machine_id, client_name, location, vehicle_plate_no, password, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [
          doc.machineId,
          doc.clientName || '',
          doc.location || '',
          doc.vehiclePlateNo || '',
          doc.password || '',
          toMysqlDate(now),
          toMysqlDate(doc.updated_at || now),
        ],
      };
    },
    updateSet($set) {
      const fields = [];
      const params = [];
      const map = {
        clientName: 'client_name',
        location: 'location',
        vehiclePlateNo: 'vehicle_plate_no',
        password: 'password',
        updated_at: 'updated_at',
        created_at: 'created_at',
      };
      for (const [k, col] of Object.entries(map)) {
        if ($set[k] !== undefined) {
          fields.push(`${col} = ?`);
          params.push(k.includes('_at') ? toMysqlDate($set[k]) : $set[k]);
        }
      }
      return { fields, params };
    },
  },

  suction_log: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        machine_id: row.machine_id,
        date: row.run_date,
        start_time: row.start_time,
        stop_time: row.stop_time,
        total_running_time: row.total_running_time,
        total_running_time_formatted: row.total_running_time_formatted,
        synced: Boolean(row.synced),
        created_at: row.created_at,
      };
    },
    insertSql(doc, id) {
      return {
        sql: `INSERT INTO suction_log
          (id, machine_id, run_date, start_time, stop_time, total_running_time, total_running_time_formatted, synced, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.machine_id,
          doc.date || null,
          doc.start_time || null,
          doc.stop_time || null,
          Number(doc.total_running_time) || 0,
          doc.total_running_time_formatted || '00:00:00',
          doc.synced ? 1 : 0,
          toMysqlDate(doc.created_at || new Date()),
        ],
      };
    },
    updateSet($set) {
      const map = {
        stop_time: 'stop_time',
        total_running_time: 'total_running_time',
        total_running_time_formatted: 'total_running_time_formatted',
        synced: 'synced',
        start_time: 'start_time',
        date: 'run_date',
      };
      const fields = [];
      const params = [];
      for (const [k, col] of Object.entries(map)) {
        if ($set[k] !== undefined) {
          fields.push(`${col} = ?`);
          params.push(k === 'synced' ? ($set[k] ? 1 : 0) : $set[k]);
        }
      }
      return { fields, params };
    },
  },

  runtime_data: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.machine_id),
        machineId: row.machine_id,
        suction_total_seconds: row.suction_total_seconds,
        suction_total_hours: row.suction_total_hours,
        daily_seconds: parseJsonColumn(row.daily_seconds) || {},
        updated_at: row.updated_at,
      };
    },
    async upsert(machineId, $set) {
      const pool = getPool();
      await pool.execute(
        `INSERT INTO runtime_data (machine_id, suction_total_seconds, suction_total_hours, daily_seconds, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           suction_total_seconds = VALUES(suction_total_seconds),
           suction_total_hours = VALUES(suction_total_hours),
           daily_seconds = VALUES(daily_seconds),
           updated_at = VALUES(updated_at)`,
        [
          machineId,
          Number($set.suction_total_seconds) || 0,
          Number($set.suction_total_hours) || 0,
          JSON.stringify($set.daily_seconds || {}),
          toMysqlDate($set.updated_at || new Date()),
        ]
      );
    },
  },

  gps_locations: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        deviceId: row.device_id,
        latitude: row.latitude,
        longitude: row.longitude,
        speed: row.speed,
        altitude: row.altitude,
        satellites: row.satellites,
        fixValid: Boolean(row.fix_valid),
        recorded_at: row.recorded_at,
        created_at: row.created_at,
        source: row.source,
        payload: parseJsonColumn(row.payload) || {},
        raw: parseJsonColumn(row.payload) || {},
      };
    },
    insertSql(doc, id) {
      return {
        sql: `INSERT INTO gps_locations
          (id, device_id, latitude, longitude, speed, altitude, satellites, fix_valid, recorded_at, created_at, source, payload)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.deviceId,
          doc.latitude,
          doc.longitude,
          doc.speed || 0,
          doc.altitude || 0,
          doc.satellites,
          doc.fixValid !== false ? 1 : 0,
          toMysqlDate(doc.recorded_at),
          toMysqlDate(doc.created_at || new Date()),
          doc.source || 'pi',
          JSON.stringify(doc.payload || doc.raw || {}),
        ],
      };
    },
  },

  camera_videos: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        machineId: row.machine_id,
        title: row.title,
        cameraChannel: row.camera_channel,
        filename: row.filename,
        mimeType: row.mime_type,
        sizeBytes: Number(row.size_bytes) || 0,
        durationSec: row.duration_sec,
        gridFsId: gridIdField(row.grid_fs_id),
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    },
    insertSql(doc, id) {
      const gfs = doc.gridFsId ? String(doc.gridFsId) : '';
      const now = doc.created_at || new Date();
      return {
        sql: `INSERT INTO camera_videos
          (id, machine_id, title, camera_channel, filename, mime_type, size_bytes, duration_sec, grid_fs_id, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.machineId,
          doc.title || '',
          doc.cameraChannel || null,
          doc.filename || '',
          doc.mimeType || 'video/mp4',
          Number(doc.sizeBytes) || 0,
          doc.durationSec,
          gfs,
          toMysqlDate(now),
          toMysqlDate(doc.updated_at || now),
        ],
      };
    },
    updateSet($set) {
      const map = {
        title: 'title',
        cameraChannel: 'camera_channel',
        filename: 'filename',
        mimeType: 'mime_type',
        sizeBytes: 'size_bytes',
        durationSec: 'duration_sec',
        gridFsId: 'grid_fs_id',
        updated_at: 'updated_at',
      };
      const fields = [];
      const params = [];
      for (const [k, col] of Object.entries(map)) {
        if ($set[k] !== undefined) {
          fields.push(`${col} = ?`);
          params.push(k === 'gridFsId' ? String($set[k]) : k.includes('_at') ? toMysqlDate($set[k]) : $set[k]);
        }
      }
      return { fields, params };
    },
  },

  camera_video_pending: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        machineId: row.machine_id,
        cameraChannel: row.camera_channel,
        gridFsId: gridIdField(row.grid_fs_id),
        sizeBytes: Number(row.size_bytes) || 0,
        durationSec: row.duration_sec,
        mimeType: row.mime_type,
        created_at: row.created_at,
      };
    },
    insertSql(doc, id) {
      return {
        sql: `INSERT INTO camera_video_pending
          (id, machine_id, camera_channel, grid_fs_id, size_bytes, duration_sec, mime_type, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.machineId,
          doc.cameraChannel,
          String(doc.gridFsId),
          Number(doc.sizeBytes) || 0,
          doc.durationSec,
          doc.mimeType || 'video/mp4',
          toMysqlDate(doc.created_at || new Date()),
        ],
      };
    },
  },

  saved_videos: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        machineId: row.machine_id,
        title: row.title,
        cameraChannel: row.camera_channel,
        source: row.source,
        filename: row.filename,
        mimeType: row.mime_type,
        sizeBytes: Number(row.size_bytes) || 0,
        durationSec: row.duration_sec,
        gridFsId: gridIdField(row.grid_fs_id),
        created_at: row.created_at,
      };
    },
    insertSql(doc, id) {
      return {
        sql: `INSERT INTO saved_videos
          (id, machine_id, title, camera_channel, source, filename, mime_type, size_bytes, duration_sec, grid_fs_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.machineId,
          doc.title || '',
          doc.cameraChannel || null,
          doc.source || 'ahd',
          doc.filename || '',
          doc.mimeType || 'video/mp4',
          Number(doc.sizeBytes) || 0,
          doc.durationSec,
          String(doc.gridFsId),
          toMysqlDate(doc.created_at || new Date()),
        ],
      };
    },
  },

  sweeping_projects: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        projectId: row.project_id,
        projectName: row.project_name,
        status: row.status,
        speedLimitKmh: row.speed_limit_kmh,
        completionPct: row.completion_pct,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    },
    insertSql(doc, id) {
      const now = doc.created_at || new Date();
      return {
        sql: `INSERT INTO sweeping_projects
          (id, project_id, project_name, status, speed_limit_kmh, completion_pct, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.projectId,
          doc.projectName,
          doc.status || 'Active',
          Number(doc.speedLimitKmh) || 0,
          Number(doc.completionPct) || 0,
          toMysqlDate(now),
          toMysqlDate(doc.updated_at || now),
        ],
      };
    },
    updateSet($set) {
      const map = {
        projectId: 'project_id',
        projectName: 'project_name',
        status: 'status',
        speedLimitKmh: 'speed_limit_kmh',
        completionPct: 'completion_pct',
        updated_at: 'updated_at',
      };
      const fields = [];
      const params = [];
      for (const [k, col] of Object.entries(map)) {
        if ($set[k] !== undefined) {
          fields.push(`${col} = ?`);
          params.push(k === 'updated_at' ? toMysqlDate($set[k]) : $set[k]);
        }
      }
      return { fields, params };
    },
  },

  sweeping_machines: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        machineId: row.machine_id,
        machineName: row.machine_name,
        vehicleNumber: row.vehicle_number,
        assignedProjectId: row.assigned_project_id,
        assignedProjectName: row.assigned_project_name,
        sweepingKmPerDay: row.sweeping_km_per_day,
        workStartTime: row.work_start_time,
        workEndTime: row.work_end_time,
        status: row.status,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    },
    insertSql(doc, id) {
      const now = doc.created_at || new Date();
      return {
        sql: `INSERT INTO sweeping_machines
          (id, machine_id, machine_name, vehicle_number, assigned_project_id, assigned_project_name,
           sweeping_km_per_day, work_start_time, work_end_time, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.machineId,
          doc.machineName,
          doc.vehicleNumber || '',
          doc.assignedProjectId || '',
          doc.assignedProjectName || '',
          Number(doc.sweepingKmPerDay) || 0,
          doc.workStartTime || '08:00',
          doc.workEndTime || '18:00',
          doc.status || 'Active',
          toMysqlDate(now),
          toMysqlDate(doc.updated_at || now),
        ],
      };
    },
    updateSet($set) {
      const map = {
        machineId: 'machine_id',
        machineName: 'machine_name',
        vehicleNumber: 'vehicle_number',
        assignedProjectId: 'assigned_project_id',
        assignedProjectName: 'assigned_project_name',
        sweepingKmPerDay: 'sweeping_km_per_day',
        workStartTime: 'work_start_time',
        workEndTime: 'work_end_time',
        status: 'status',
        updated_at: 'updated_at',
      };
      const fields = [];
      const params = [];
      for (const [k, col] of Object.entries(map)) {
        if ($set[k] !== undefined) {
          fields.push(`${col} = ?`);
          params.push(k === 'updated_at' ? toMysqlDate($set[k]) : $set[k]);
        }
      }
      return { fields, params };
    },
  },

  sweeping_roads: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        roadId: row.road_id,
        roadName: row.road_name,
        assignedProjectId: row.assigned_project_id,
        assignedProjectName: row.assigned_project_name,
        areaName: row.area_name,
        colonyName: row.colony_name,
        lengthKm: row.length_km,
        frequency: row.frequency,
        assignedMachineId: row.assigned_machine_id,
        status: row.status,
        gpsPoints: parseJsonColumn(row.gps_points) || [],
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    },
    insertSql(doc, id) {
      const now = doc.created_at || new Date();
      return {
        sql: `INSERT INTO sweeping_roads
          (id, road_id, road_name, assigned_project_id, assigned_project_name, area_name, colony_name,
           length_km, frequency, assigned_machine_id, status, gps_points, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.roadId,
          doc.roadName,
          doc.assignedProjectId || '',
          doc.assignedProjectName || '',
          doc.areaName || '',
          doc.colonyName || '',
          doc.lengthKm,
          doc.frequency || 'Daily',
          doc.assignedMachineId || '',
          doc.status || 'Active',
          JSON.stringify(doc.gpsPoints || []),
          toMysqlDate(now),
          toMysqlDate(doc.updated_at || now),
        ],
      };
    },
    updateSet($set) {
      const map = {
        roadId: 'road_id',
        roadName: 'road_name',
        assignedProjectId: 'assigned_project_id',
        assignedProjectName: 'assigned_project_name',
        areaName: 'area_name',
        colonyName: 'colony_name',
        lengthKm: 'length_km',
        frequency: 'frequency',
        assignedMachineId: 'assigned_machine_id',
        status: 'status',
        gpsPoints: 'gps_points',
        updated_at: 'updated_at',
      };
      const fields = [];
      const params = [];
      for (const [k, col] of Object.entries(map)) {
        if ($set[k] !== undefined) {
          fields.push(`${col} = ?`);
          if (k === 'gpsPoints') params.push(JSON.stringify($set[k] || []));
          else if (k === 'updated_at') params.push(toMysqlDate($set[k]));
          else params.push($set[k]);
        }
      }
      return { fields, params };
    },
  },

  sweeping_plan_vs_actual: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        assignedProjectId: row.assigned_project_id,
        assignedProjectName: row.assigned_project_name,
        planDate: row.plan_date,
        hasPlan: Boolean(row.has_plan),
        summary: parseJsonColumn(row.summary) || {},
        machines: parseJsonColumn(row.machines) || [],
        computed_at: row.computed_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    },
    insertSql(doc, id) {
      const now = doc.created_at || new Date();
      return {
        sql: `INSERT INTO sweeping_plan_vs_actual
          (id, assigned_project_id, assigned_project_name, plan_date, has_plan, summary, machines,
           computed_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.assignedProjectId,
          doc.assignedProjectName || '',
          doc.planDate,
          doc.hasPlan ? 1 : 0,
          JSON.stringify(doc.summary || {}),
          JSON.stringify(doc.machines || []),
          toMysqlDate(doc.computed_at || now),
          toMysqlDate(now),
          toMysqlDate(doc.updated_at || now),
        ],
      };
    },
    updateSet($set) {
      const map = {
        assignedProjectId: 'assigned_project_id',
        assignedProjectName: 'assigned_project_name',
        planDate: 'plan_date',
        hasPlan: 'has_plan',
        summary: 'summary',
        machines: 'machines',
        computed_at: 'computed_at',
        updated_at: 'updated_at',
      };
      const fields = [];
      const params = [];
      for (const [k, col] of Object.entries(map)) {
        if ($set[k] !== undefined) {
          fields.push(`\`${col}\` = ?`);
          if (k === 'summary' || k === 'machines') params.push(JSON.stringify($set[k] || (k === 'machines' ? [] : {})));
          else if (k === 'hasPlan') params.push($set[k] ? 1 : 0);
          else if (k === 'computed_at' || k === 'updated_at') params.push(toMysqlDate($set[k]));
          else params.push($set[k]);
        }
      }
      return { fields, params };
    },
  },

  sweeping_daily_plans: {
    fromRow(row) {
      if (!row) return null;
      return {
        _id: asObjectId(row.id),
        assignedProjectId: row.assigned_project_id,
        assignedProjectName: row.assigned_project_name,
        planDate: row.plan_date,
        status: row.status,
        stats: parseJsonColumn(row.stats) || {},
        machines: parseJsonColumn(row.machines) || [],
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    },
    insertSql(doc, id) {
      const now = doc.created_at || new Date();
      return {
        sql: `INSERT INTO sweeping_daily_plans
          (id, assigned_project_id, assigned_project_name, plan_date, status, stats, machines, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.assignedProjectId,
          doc.assignedProjectName || '',
          doc.planDate,
          doc.status || 'Planned',
          JSON.stringify(doc.stats || {}),
          JSON.stringify(doc.machines || []),
          toMysqlDate(now),
          toMysqlDate(doc.updated_at || now),
        ],
      };
    },
    updateSet($set) {
      const map = {
        assignedProjectId: 'assigned_project_id',
        assignedProjectName: 'assigned_project_name',
        planDate: 'plan_date',
        status: 'status',
        stats: 'stats',
        machines: 'machines',
        updated_at: 'updated_at',
      };
      const fields = [];
      const params = [];
      for (const [k, col] of Object.entries(map)) {
        if ($set[k] !== undefined) {
          fields.push(`${col} = ?`);
          if (k === 'stats' || k === 'machines') params.push(JSON.stringify($set[k] || (k === 'machines' ? [] : {})));
          else if (k === 'updated_at') params.push(toMysqlDate($set[k]));
          else params.push($set[k]);
        }
      }
      return { fields, params };
    },
  },
};

const tableFor = (name) => name;

const fieldToSql = {
  machineId: {
    hmi32_latest: 'machine_id',
    machine_logs: 'machine_id',
    machineinfos: 'machine_id',
    runtime_data: 'machine_id',
    camera_videos: 'machine_id',
    camera_video_pending: 'machine_id',
    saved_videos: 'machine_id',
    sweeping_machines: 'machine_id',
  },
  machine_id: { suction_log: 'machine_id' },
  deviceId: { gps_locations: 'device_id' },
  username: { superadmin: 'username', admin: 'username', users: 'username' },
  _id: { '*': 'id' },
  projectId: { sweeping_projects: 'project_id' },
  roadId: { sweeping_roads: 'road_id' },
  assignedProjectId: {
    sweeping_machines: 'assigned_project_id',
    sweeping_roads: 'assigned_project_id',
    sweeping_daily_plans: 'assigned_project_id',
    sweeping_plan_vs_actual: 'assigned_project_id',
  },
  cameraChannel: { camera_videos: 'camera_channel', camera_video_pending: 'camera_channel', saved_videos: 'camera_channel' },
  planDate: { sweeping_daily_plans: 'plan_date', sweeping_plan_vs_actual: 'plan_date' },
  status: {
    sweeping_projects: 'status',
    sweeping_machines: 'status',
    sweeping_roads: 'status',
    sweeping_daily_plans: 'status',
  },
  source: { saved_videos: 'source' },
  sizeBytes: { saved_videos: 'size_bytes' },
  stop_time: { suction_log: 'stop_time' },
  date: { suction_log: 'run_date' },
  updated_at: { machine_logs: 'updated_at', hmi32_latest: 'updated_at' },
  recorded_at: { gps_locations: 'recorded_at' },
  created_at: { '*': 'created_at' },
};

const resolveCol = (collection, field) => {
  const spec = fieldToSql[field];
  if (!spec) return field.replace(/([A-Z])/g, '_$1').toLowerCase();
  return spec[collection] || spec['*'] || field;
};

class FindCursor {
  constructor(collection, sql, params, sortSpec, skipN, limitN, projectSpec) {
    this.collection = collection;
    this.sql = sql;
    this.params = params;
    this.sortSpec = sortSpec || {};
    this.skipN = skipN || 0;
    this.limitN = limitN;
    this.projectSpec = projectSpec;
  }

  sort(spec) {
    this.sortSpec = spec;
    return this;
  }

  skip(n) {
    this.skipN = n;
    return this;
  }

  limit(n) {
    this.limitN = n;
    return this;
  }

  project(spec) {
    this.projectSpec = spec;
    return this;
  }

  buildSql() {
    let order = '';
    const keys = Object.keys(this.sortSpec);
    if (keys.length) {
      const parts = keys.map((k) => {
        const col = resolveCol(this.collection, k);
        const dir = this.sortSpec[k] === -1 || this.sortSpec[k] === 'desc' ? 'DESC' : 'ASC';
        return `\`${col}\` ${dir}`;
      });
      order = ` ORDER BY ${parts.join(', ')}`;
    }
    let lim = '';
    if (Number.isFinite(this.limitN)) {
      const sk = Math.max(0, Number(this.skipN) || 0);
      lim = ` LIMIT ${sk}, ${this.limitN}`;
    }
    return `${this.sql}${order}${lim}`;
  }

  applyProject(doc) {
    if (!this.projectSpec || !doc) return doc;
    const out = {};
    const includeId = this.projectSpec._id !== 0;
    if (includeId && doc._id != null) out._id = doc._id;
    for (const [k, v] of Object.entries(this.projectSpec)) {
      if (k === '_id' || v === 0) continue;
      if (doc[k] !== undefined) out[k] = doc[k];
    }
    return out;
  }

  async toArray() {
    const pool = getPool();
    const [rows] = await pool.execute(this.buildSql(), this.params);
    const map = mappers[this.collection];
    return rows.map((r) => this.applyProject(map.fromRow(r))).filter(Boolean);
  }
}

const buildWhere = (collection, filter = {}) => {
  const clauses = ['1=1'];
  const params = [];

  const addClause = (field, op, value) => {
    const col = resolveCol(collection, field);
    if (op === 'eq') {
      clauses.push(`\`${col}\` = ?`);
      params.push(value);
    } else if (op === 'ne') {
      clauses.push(`\`${col}\` <> ?`);
      params.push(value);
    } else if (op === 'gte') {
      clauses.push(`\`${col}\` >= ?`);
      params.push(value instanceof Date ? toMysqlDate(value) : value);
    } else if (op === 'lte') {
      clauses.push(`\`${col}\` <= ?`);
      params.push(value instanceof Date ? toMysqlDate(value) : value);
    } else if (op === 'gt') {
      clauses.push(`\`${col}\` > ?`);
      params.push(value instanceof Date ? toMysqlDate(value) : value);
    } else if (op === 'in') {
      if (!value.length) {
        clauses.push('0=1');
        return;
      }
      clauses.push(`\`${col}\` IN (${value.map(() => '?').join(',')})`);
      params.push(...value.map((v) => (v instanceof ObjectId ? String(v) : v)));
    } else if (op === 'regex') {
      const pattern = value instanceof RegExp ? value.source : String(value);
      clauses.push(`\`${col}\` LIKE ?`);
      params.push(`%${pattern.replace(/[%_]/g, '\\$&')}%`);
    } else if (op === 'null') {
      clauses.push(`\`${col}\` IS NULL`);
    } else if (op === 'exists_false') {
      clauses.push(`\`${col}\` IS NULL`);
    }
  };

  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.$or)) {
      const parts = [];
      const orParams = [];
      for (const branch of node.$or) {
        const saved = { clauses: [], params: [] };
        const innerWalk = (b) => {
          for (const [k, v] of Object.entries(b)) {
            if (k === '$or') continue;
            if (v instanceof RegExp) {
              saved.clauses.push(`\`${resolveCol(collection, k)}\` LIKE ?`);
              saved.params.push(`%${v.source}%`);
            } else {
              saved.clauses.push(`\`${resolveCol(collection, k)}\` LIKE ?`);
              saved.params.push(`%${String(v)}%`);
            }
          }
        };
        innerWalk(branch);
        if (saved.clauses.length) {
          parts.push(`(${saved.clauses.join(' OR ')})`);
          orParams.push(...saved.params);
        }
      }
      if (parts.length) {
        clauses.push(parts.join(' OR '));
        params.push(...orParams);
      }
      return;
    }

    for (const [key, val] of Object.entries(node)) {
      if (key === '$or') continue;
      if (key === '_id') {
        if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
          if (val.$in !== undefined) {
            const ids = (val.$in || []).map((x) => (x instanceof ObjectId ? String(x) : String(x)));
            if (collection === 'machineinfos') {
              if (!ids.length) clauses.push('0=1');
              else {
                clauses.push(`machine_id IN (${ids.map(() => '?').join(',')})`);
                params.push(...ids);
              }
            } else {
              addClause('_id', 'in', ids);
            }
            continue;
          }
          if (val.$ne !== undefined) {
            const ne = val.$ne instanceof ObjectId ? String(val.$ne) : val.$ne;
            if (collection === 'machineinfos') {
              clauses.push('machine_id <> ?');
              params.push(ne);
            } else {
              addClause('_id', 'ne', ne);
            }
            continue;
          }
        }
        const id = val instanceof ObjectId ? String(val) : String(val);
        if (collection === 'machineinfos') {
          clauses.push('machine_id = ?');
          params.push(id);
        } else {
          addClause('_id', 'eq', id);
        }
        continue;
      }
      if (val && typeof val === 'object' && !(val instanceof RegExp) && !(val instanceof Date) && !Array.isArray(val)) {
        if (val.$gte !== undefined) addClause(key, 'gte', val.$gte);
        if (val.$lte !== undefined) addClause(key, 'lte', val.$lte);
        if (val.$gt !== undefined) addClause(key, 'gt', val.$gt);
        if (val.$lt !== undefined) addClause(key, 'lt', val.$lt);
        if (val.$ne !== undefined) {
          const ne = val.$ne;
          if (ne instanceof ObjectId) addClause(key, 'ne', String(ne));
          else addClause(key, 'ne', ne);
        }
        if (val.$in !== undefined) addClause(key, 'in', val.$in);
        if (val.$regex !== undefined) {
          const rx = val.$regex instanceof RegExp ? val.$regex : new RegExp(String(val.$regex), val.$options || 'i');
          addClause(key, 'regex', rx);
        }
        if (val.$exists === false) addClause(key, 'exists_false', null);
        if (val.$type === 'string' && key === 'cameraChannel') {
          clauses.push(`\`${resolveCol(collection, key)}\` IS NOT NULL AND \`${resolveCol(collection, key)}\` <> ''`);
        }
        continue;
      }
      if (val === null) {
        addClause(key, 'null', null);
      } else if (val instanceof RegExp) {
        addClause(key, 'regex', val);
      } else {
        addClause(key, 'eq', val);
      }
    }
  };

  walk(filter);
  return { where: clauses.join(' AND '), params };
};

class Collection {
  constructor(name) {
    this.logicalName = name;
    this.name = COLLECTION_ALIASES[name] || name;
  }

  table() {
    return tableFor(this.name);
  }

  fromRow(row) {
    return mappers[this.name].fromRow(row);
  }

  async insertOne(doc) {
    const pool = getPool();
    const tbl = this.table();
    let id = doc._id != null ? String(doc._id) : null;
    if (!id && TABLES_WITH_NUMERIC_ID.includes(tbl)) {
      id = await allocateNextId(pool, tbl);
    }
    if (!id) {
      id = String(doc.machineId || '0');
    }
    if (this.name === 'hmi32_latest' && doc.machineId) {
      const machineId = doc.machineId;
      const { ...rest } = doc;
      await mappers.hmi32_latest.upsertMerge(machineId, rest);
      return { insertedId: new ObjectId(id), acknowledged: true };
    }
    if (this.name === 'runtime_data' && doc.machineId) {
      await mappers.runtime_data.upsert(doc.machineId, {
        suction_total_seconds: doc.suction_total_seconds,
        suction_total_hours: doc.suction_total_hours,
        daily_seconds: doc.daily_seconds,
        updated_at: doc.updated_at || new Date(),
      });
      return { insertedId: new ObjectId(id), acknowledged: true };
    }
    const mapper = mappers[this.name];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      let useId = id;
      if (!doc._id && TABLES_WITH_NUMERIC_ID.includes(tbl) && attempt > 0) {
        useId = await allocateNextId(pool, tbl);
      }
      const built = mapper.insertSql(doc, useId);
      try {
        await pool.execute(built.sql, built.params);
        return { insertedId: new ObjectId(useId), acknowledged: true };
      } catch (e) {
        if (e && e.code === 'ER_DUP_ENTRY' && !doc._id && attempt < 5) {
          await resyncSequence(pool, tbl).catch(() => {});
          continue;
        }
        if (e && e.code === 'ER_LOCK_DEADLOCK' && attempt < 5) {
          continue;
        }
        throw e;
      }
    }
    throw new Error(`insertOne failed for ${this.name}`);
  }

  async insertMany(docs) {
    for (const d of docs) {
      await this.insertOne(d);
    }
    return { insertedCount: docs.length };
  }

  async findOne(filter, options = {}) {
    if (this.name === 'hmi32_latest' && filter.machineId) {
      const pool = getPool();
      const [rows] = await pool.execute('SELECT * FROM hmi32_latest WHERE machine_id = ?', [
        filter.machineId,
      ]);
      return mappers.hmi32_latest.fromRow(rows[0]);
    }
    if (this.name === 'runtime_data' && filter.machineId) {
      const pool = getPool();
      const [rows] = await pool.execute('SELECT * FROM runtime_data WHERE machine_id = ?', [
        filter.machineId,
      ]);
      return mappers.runtime_data.fromRow(rows[0]);
    }
    if (this.name === 'machineinfos' && filter.machineId) {
      const pool = getPool();
      const [rows] = await pool.execute('SELECT * FROM machineinfos WHERE machine_id = ?', [
        filter.machineId,
      ]);
      return mappers.machineinfos.fromRow(rows[0]);
    }
    const { where, params } = buildWhere(this.name, filter);
    let sql = `SELECT * FROM \`${this.table()}\` WHERE ${where}`;
    if (options.sort) {
      const keys = Object.keys(options.sort);
      const order = keys
        .map((k) => `${resolveCol(this.name, k)} ${options.sort[k] === -1 ? 'DESC' : 'ASC'}`)
        .join(', ');
      sql += ` ORDER BY ${order}`;
    }
    sql += ' LIMIT 1';
    const pool = getPool();
    const [rows] = await pool.execute(sql, params);
    return this.fromRow(rows[0]);
  }

  find(filter = {}) {
    const { where, params } = buildWhere(this.name, filter);
    const sql = `SELECT * FROM \`${this.table()}\` WHERE ${where}`;
    return new FindCursor(this.name, sql, params);
  }

  async countDocuments(filter = {}) {
    const { where, params } = buildWhere(this.name, filter);
    const pool = getPool();
    const [rows] = await pool.execute(
      `SELECT COUNT(*) AS c FROM \`${this.table()}\` WHERE ${where}`,
      params
    );
    return Number(rows[0].c) || 0;
  }

  async distinct(field) {
    const pool = getPool();
    let col = resolveCol(this.name, field);
    if (this.name === 'hmi32_latest' && field === 'machineId') col = 'machine_id';
    const [rows] = await pool.execute(
      `SELECT DISTINCT \`${col}\` AS v FROM \`${this.table()}\` WHERE \`${col}\` IS NOT NULL AND \`${col}\` <> '' ORDER BY v`
    );
    return rows.map((r) => r.v);
  }

  async updateOne(filter, update, options = {}) {
    const pool = getPool();
    const $set = update.$set || update;
    const $setOnInsert = update.$setOnInsert || {};

    if (this.name === 'hmi32_latest' && filter.machineId) {
      await mappers.hmi32_latest.upsertMerge(filter.machineId, $set);
      return { matchedCount: 1, modifiedCount: 1, upsertedCount: options.upsert ? 1 : 0 };
    }

    if (this.name === 'runtime_data' && filter.machineId) {
      await mappers.runtime_data.upsert(filter.machineId, $set);
      return { matchedCount: 1, modifiedCount: 1 };
    }

    const mapper = mappers[this.name];
    if (!mapper.updateSet) {
      throw new Error(`updateOne not implemented for ${this.name}`);
    }
    const { fields, params } = mapper.updateSet($set);
    if (!fields.length && !options.upsert) return { matchedCount: 0, modifiedCount: 0 };

    const { where, params: wParams } = buildWhere(this.name, filter);
    let matchedCount = 0;
    let modifiedCount = 0;
    if (fields.length) {
      const sql = `UPDATE \`${this.table()}\` SET ${fields.join(', ')} WHERE ${where}`;
      const [result] = await pool.execute(sql, [...params, ...wParams]);
      matchedCount = result.affectedRows;
      modifiedCount = result.changedRows || result.affectedRows;
    }

    if (matchedCount === 0 && options.upsert && mapper.insertSql) {
      const doc = { ...filter, ...$setOnInsert, ...$set };
      delete doc._id;
      await this.insertOne(doc);
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
    }

    return {
      matchedCount,
      modifiedCount,
      upsertedCount: 0,
    };
  }

  async deleteOne(filter) {
    const pool = getPool();
    const { where, params } = buildWhere(this.name, filter);
    const [result] = await pool.execute(`DELETE FROM \`${this.table()}\` WHERE ${where}`, params);
    return { deletedCount: result.affectedRows };
  }

  async findOneAndUpdate(filter, update, options = {}) {
    const $set = update.$set || {};
    const $setOnInsert = update.$setOnInsert || {};
    if (this.name === 'machineinfos' && filter.machineId) {
      const pool = getPool();
      const existing = await this.findOne({ machineId: filter.machineId });
      if (!existing && options.upsert) {
        const now = new Date();
        const doc = {
          machineId: filter.machineId,
          clientName: $set.clientName || '',
          location: $set.location || '',
          vehiclePlateNo: $set.vehiclePlateNo || '',
          password: $set.password || '',
          created_at: $setOnInsert.created_at || now,
          updated_at: $set.updated_at || now,
        };
        const ins = mappers.machineinfos.insertSql(doc);
        await pool.execute(ins.sql, ins.params);
        return this.findOne({ machineId: filter.machineId });
      }
      await this.updateOne(filter, { $set }, {});
      return this.findOne({ machineId: filter.machineId });
    }
    await this.updateOne(filter, update, options);
    return this.findOne(filter);
  }

  async bulkWrite(ops) {
    for (const op of ops) {
      if (op.replaceOne) {
        const { filter, replacement, upsert } = op.replaceOne;
        const existing = await this.findOne(filter);
        if (this.name === 'hmi32_latest' && replacement.machineId) {
          await mappers.hmi32_latest.upsertMerge(replacement.machineId, {
            ...replacement,
            updated_at: replacement.updated_at || new Date(),
          });
          continue;
        }
        if (existing?._id) {
          await this.deleteOne({ _id: existing._id });
        } else if (!upsert) continue;
        await this.insertOne({ ...replacement, _id: replacement._id || existing?._id });
      }
    }
    return { ok: 1 };
  }

  async createIndex() {
    return true;
  }

  aggregate(pipeline) {
    const exec = async () => {
    const pool = getPool();
    if (this.name === 'gps_locations') {
      const match = pipeline.find((p) => p.$match);
      const deviceIn = match?.$match?.deviceId?.$in;
      const groupDoc = pipeline.find((p) => p.$group && p.$group.doc);
      if (groupDoc || pipeline.some((p) => p.$group)) {
        let sql = `SELECT * FROM (
        SELECT g.*, ROW_NUMBER() OVER (
          PARTITION BY g.device_id ORDER BY g.recorded_at DESC, g.created_at DESC
        ) AS rn
        FROM gps_locations g`;
        const params = [];
        if (deviceIn && deviceIn.length) {
          sql += ` WHERE g.device_id IN (${deviceIn.map(() => '?').join(',')})`;
          params.push(...deviceIn);
        }
        sql += ') t WHERE rn = 1';
        const [rows] = await pool.execute(sql, params);
        return rows.map((r) => ({
          _id: r.device_id,
          doc: mappers.gps_locations.fromRow(r),
        }));
      }
    }

    if (this.name === 'camera_videos') {
      const dup = pipeline.find((p) => p.$group && p.$group.n);
      if (dup) {
        const [rows] = await pool.execute(
          `SELECT machine_id, camera_channel, COUNT(*) AS n FROM camera_videos
           WHERE camera_channel IS NOT NULL AND camera_channel <> ''
           GROUP BY machine_id, camera_channel HAVING n > 1`
        );
        return rows.map((r) => ({
          _id: { machineId: r.machine_id, cameraChannel: r.camera_channel },
          n: Number(r.n),
        }));
      }
    }
    return [];
    };
    return { toArray: exec };
  }
}

class DatabaseAdapter {
  collection(name) {
    const resolved = COLLECTION_ALIASES[name] || name;
    if (!mappers[resolved]) {
      throw new Error(`Unknown collection: ${name}`);
    }
    return new Collection(name);
  }
}

module.exports = { DatabaseAdapter, Collection };