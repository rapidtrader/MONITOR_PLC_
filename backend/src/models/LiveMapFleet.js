const { getDatabase } = require('../mongodb');
const GpsLocation = require('./GpsLocation');

const FRESH_MS = 15 * 60 * 1000;
const STALE_MS = 60 * 60 * 1000;
const OVERSPEED_KMH = Number(process.env.LIVE_MAP_OVERSPEED_KMH) || 40;

const classifyStatus = (speed, ageMs, machineInactive) => {
  if (machineInactive) return 'INACTIVE';
  if (ageMs == null) return 'NEW';
  if (ageMs > STALE_MS) return 'UNREACHABLE';
  if (ageMs > FRESH_MS) return 'IDLE';
  if (Number(speed) > OVERSPEED_KMH) return 'OVERSPEED';
  if (Number(speed) > 3) return 'RUNNING';
  return 'STOPPED';
};

const round1 = (n) => Math.round(Number(n) * 10) / 10;

const signalPct = (sats, ageMs) => {
  if (sats != null && Number.isFinite(Number(sats))) {
    return Math.min(99, Math.max(10, Math.round((Number(sats) / 12) * 100)));
  }
  return ageMs != null && ageMs < FRESH_MS ? 75 : 33;
};

const HMI_ONLINE_MS = 5 * 60 * 1000;

/** Identity from machineinfos (+ live HMI state), keyed by GPS deviceId / machineId. */
const resolveMachineEnrich = (deviceId, { sweep, info, hmi } = {}) => {
  const state = hmi?.state && typeof hmi.state === 'object' ? hmi.state : {};
  const clientName = String(info?.clientName || state.clientName || sweep?.machineName || '').trim();
  const location = String(info?.location || state.location || sweep?.assignedProjectName || '').trim();
  const vehiclePlateNo = String(info?.vehiclePlateNo || state.vehiclePlateNo || sweep?.vehicleNumber || '').trim();
  const hmiUpdatedAt = hmi?.updated_at || null;
  const hmiOnline = hmiUpdatedAt
    ? Date.now() - new Date(hmiUpdatedAt).getTime() < HMI_ONLINE_MS
    : false;

  return {
    machineId: deviceId,
    clientName,
    location,
    vehiclePlateNo,
    machineName: clientName || sweep?.machineName || deviceId,
    projectName: sweep?.assignedProjectName || location,
    vehicleType: sweep ? 'Sweeper' : 'PLC Unit',
    status: sweep?.status,
    hmiOnline,
    hmiLastEvent: hmi?.lastEvent ? String(hmi.lastEvent) : '',
    hmiUpdatedAt,
    machineInfoRegistered: Boolean(info),
  };
};

class LiveMapFleet {
  /** Latest valid non-(0,0) GPS point per deviceId (shows last known fix if live stops). */
  static async latestGpsMap() {
    const { getPool } = require('../db/mysqlPool');
    const pool = getPool();
    const map = new Map();
    try {
      const [rows] = await pool.execute(
        `SELECT g.*
         FROM gps_locations g
         INNER JOIN (
           SELECT device_id, MAX(CONCAT(DATE_FORMAT(recorded_at, '%Y-%m-%d %H:%i:%s.%f'), '|', LPAD(id, 16, '0'))) AS max_key
           FROM gps_locations
           WHERE (ABS(latitude) > 0.0001 OR ABS(longitude) > 0.0001)
           GROUP BY device_id
         ) latest
           ON g.device_id = latest.device_id
          AND CONCAT(DATE_FORMAT(g.recorded_at, '%Y-%m-%d %H:%i:%s.%f'), '|', LPAD(g.id, 16, '0')) = latest.max_key`
      );
      for (const row of rows) {
        if (!row.device_id) continue;
        map.set(String(row.device_id), GpsLocation.serialize({
          _id: row.id,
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
        }));
      }
      return map;
    } catch {
      const rows = await getDatabase()
        .collection('gps_locations')
        .aggregate([
          { $sort: { recorded_at: -1, created_at: -1 } },
          { $group: { _id: '$deviceId', doc: { $first: '$$ROOT' } } },
        ])
        .toArray();
      for (const r of rows) {
        if (r._id && (Math.abs(Number(r.doc?.latitude) || 0) > 0.0001 || Math.abs(Number(r.doc?.longitude) || 0) > 0.0001)) {
          map.set(String(r._id), GpsLocation.serialize(r.doc));
        }
      }
      return map;
    }
  }

  static vehicleFromGps(gps, enrich = {}) {
    const lat = Number(gps?.latitude);
    const lng = Number(gps?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    const speed = round1(gps?.speed ?? 0);
    const lastUpdate = gps?.recorded_at || null;
    const ageMs = lastUpdate ? Date.now() - new Date(lastUpdate).getTime() : null;
    const machineInactive = enrich.status === 'Inactive';
    const status = classifyStatus(speed, ageMs, machineInactive);
    const sats = gps?.satellites;

    return {
      machineId: enrich.machineId || gps.deviceId,
      deviceId: gps.deviceId,
      clientName: enrich.clientName || '',
      location: enrich.location || '',
      machineName: enrich.machineName || enrich.clientName || gps.deviceId,
      vehiclePlateNo: enrich.vehiclePlateNo || '',
      projectName: enrich.projectName || '',
      vehicleType: enrich.vehicleType || 'PLC Unit',
      hmiOnline: Boolean(enrich.hmiOnline),
      hmiLastEvent: enrich.hmiLastEvent || '',
      hmiUpdatedAt: enrich.hmiUpdatedAt || null,
      machineInfoRegistered: Boolean(enrich.machineInfoRegistered),
      latitude: lat,
      longitude: lng,
      speedKmh: speed,
      altitude: gps?.altitude ?? 0,
      distanceKm: 0,
      lastUpdate,
      status,
      signalPct: signalPct(sats, ageMs),
      satellites: sats ?? null,
      fixValid: gps?.fixValid !== false,
      source: gps?.source || 'pi',
      gpsId: gps?.id,
      machineInactive,
    };
  }

  static async getFleet() {
    const db = getDatabase();
    const [gpsMap, sweepMachines, machineInfos, hmiRows] = await Promise.all([
      LiveMapFleet.latestGpsMap(),
      db
        .collection('sweeping_machines')
        .find({})
        .project({
          machineId: 1,
          machineName: 1,
          vehicleNumber: 1,
          status: 1,
          assignedProjectName: 1,
        })
        .toArray(),
      db
        .collection('machineinfos')
        .find({})
        .project({ machineId: 1, clientName: 1, vehiclePlateNo: 1, location: 1 })
        .toArray(),
      db
        .collection('hmi32_latest')
        .find({})
        .project({ machineId: 1, state: 1, updated_at: 1, lastEvent: 1 })
        .toArray(),
    ]);

    const sweepById = new Map(sweepMachines.map((r) => [r.machineId, r]));
    const infoById = new Map(machineInfos.map((r) => [r.machineId, r]));
    const hmiById = new Map(hmiRows.map((r) => [r.machineId, r]));

    const vehicles = [];
    const stats = {
      all: 0,
      running: 0,
      stopped: 0,
      overspeed: 0,
      idle: 0,
      unreachable: 0,
      new: 0,
      inactive: 0,
    };

    const ids = [...gpsMap.keys()].filter(Boolean).sort();

    for (const deviceId of ids) {
      const gps = gpsMap.get(deviceId);
      if (!gps) continue;

      const sweep = sweepById.get(deviceId);
      const info = infoById.get(deviceId);
      const hmi = hmiById.get(deviceId);
      const enrich = resolveMachineEnrich(deviceId, { sweep, info, hmi });

      const row = LiveMapFleet.vehicleFromGps(gps, enrich);
      if (!row) continue;

      vehicles.push(row);
      stats.all += 1;
      const key = row.status.toLowerCase();
      if (stats[key] != null) stats[key] += 1;
    }

    return {
      updatedAt: new Date().toISOString(),
      overspeedLimitKmh: OVERSPEED_KMH,
      stats,
      vehicles,
    };
  }
}

module.exports = LiveMapFleet;