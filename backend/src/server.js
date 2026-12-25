const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const { Server: SocketIOServer } = require('socket.io');
require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });

const { testConnection, initializeDatabase } = require('./mongodb');
const Hmi32Latest = require('./models/Hmi32Latest');
const SuctionSession = require('./models/SuctionSession');
const RuntimeData = require('./models/RuntimeData');
const {
  registerUser,
  loginUser,
  verifyToken,
  isSignupAllowed,
  getAuthProfile,
} = require('./services/authService');
const cameraVideosRouter = require('./routes/cameraVideos');
const savedVideosRouter = require('./routes/savedVideos');
const savedImagesRouter = require('./routes/savedImages');
const gpsRouter = require('./routes/gps');
const sweepingProjectsRouter = require('./routes/sweepingProjects');
const SweepingProject = require('./models/SweepingProject');
const sweepingMachinesRouter = require('./routes/sweepingMachines');
const SweepingMachine = require('./models/SweepingMachine');
const sweepingRoadsRouter = require('./routes/sweepingRoads');
const SweepingRoad = require('./models/SweepingRoad');
const sweepingDailyPlansRouter = require('./routes/sweepingDailyPlans');
const SweepingDailyPlan = require('./models/SweepingDailyPlan');
const sweepingMachineTrackingRouter = require('./routes/sweepingMachineTracking');
const sweepingPlanVsActualRouter = require('./routes/sweepingPlanVsActual');
const accessSuperadminRouter = require('./routes/accessSuperadmin');
const accessAdminsRouter = require('./routes/accessAdmins');
const accessUsersRouter = require('./routes/accessUsers');
const SweepingPlanVsActual = require('./models/SweepingPlanVsActual');
const liveMapRouter = require('./routes/liveMap');
const sweeperMonitoringRouter = require('./routes/sweeperMonitoring');
const vehicleHistoryRouter = require('./routes/vehicleHistory');
const { optionalAuth } = require('./middleware/requireAuth');
const { enrichAuthModules } = require('./middleware/enrichAuthModules');
const { resolveMachineFilter, filterByMachineScope, assertMachineAllowed } = require('./constants/machineAccess');
const GpsLocation = require('./models/GpsLocation');
const CameraVideo = require('./models/CameraVideo');
const SavedVideo = require('./models/SavedVideo');
const { verifyFfmpegAtStartup } = require('./utils/videoConcat');
const app = express();
const httpServer = http.createServer(app);
const PORT = process.env.PORT || 4002;
const HOST = process.env.HOST || '0.0.0.0';

const corsOrigins = [
  // Production domain & VPS IP
  'https://monitor.dynacleanindustries.com',
  'http://monitor.dynacleanindustries.com',
  'https://72.61.237.99',
  'http://72.61.237.99',
  'http://72.61.237.99:4002',
  // Local dev
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://localhost:4002',
];

app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: '2mb' }));

/** TCP accepts immediately; API returns 503 until MySQL is up (avoids nginx 502 during boot). */
let apiReady = false;
/** Set when testConnection/initializeDatabase fails — surfaced on /api/health for production debug. */
let startupError = null;
app.use((req, res, next) => {
  if (apiReady) return next();
  if (req.path === '/api/health') return next();
  if (req.path.startsWith('/api/')) {
    const message = startupError
      ? `API unavailable: ${startupError}`
      : 'Server is starting — retry in a few seconds';
    return res.status(503).json({ success: false, message });
  }
  return next();
});

app.get('/api/camera-videos/config', optionalAuth, enrichAuthModules, (req, res) => {
  const requested = String(req.query.machineId || '').trim() || undefined;
  if (requested && req.auth) {
    try {
      assertMachineAllowed(req.auth, requested);
    } catch (err) {
      return res.status(err.status || 403).json({ success: false, message: err.message });
    }
  }
  const all = getCameraConfigs(requested);
  if (!req.auth) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }
  const filtered = {};
  for (const [mid, cfg] of Object.entries(all)) {
    if (filterByMachineScope(req.auth, [{ machineId: mid }]).length > 0) {
      filtered[mid] = cfg;
    }
  }
  return res.json({ success: true, data: filtered });
});

app.use('/api/camera-videos', cameraVideosRouter);
app.use('/api/saved-videos', savedVideosRouter);
app.use('/api/saved-images', savedImagesRouter);
app.use('/api/gps', gpsRouter);
app.use('/api/sweeping/projects', sweepingProjectsRouter);
app.use('/api/sweeping/machines', sweepingMachinesRouter);
app.use('/api/sweeping/roads', sweepingRoadsRouter);
app.use('/api/sweeping/daily-plans', sweepingDailyPlansRouter);
app.use('/api/sweeping/machine-tracking', sweepingMachineTrackingRouter);
app.use('/api/sweeping/plan-vs-actual', sweepingPlanVsActualRouter);
app.use('/api/sweeping/superadmin', accessSuperadminRouter);
app.use('/api/sweeping/admin', accessAdminsRouter);
app.use('/api/sweeping/users', accessUsersRouter);
app.use('/api/live-map', liveMapRouter);
app.use('/api/sweeper-monitoring', sweeperMonitoringRouter);
app.use('/api/vehicle-history', vehicleHistoryRouter);

const io = new SocketIOServer(httpServer, {
  cors: { origin: corsOrigins, credentials: true },
  transports: ['polling', 'websocket'],
});
const { setIo, emitCameraLiveFrame, emitCameraConfig, getCameraConfigs } = require('./realtime');
setIo(io);

const normalizeGps = (gps) => {
  if (!gps || typeof gps !== 'object') return gps;
  const lat = gps.lat ?? gps.latitude;
  const lng = gps.lng ?? gps.longitude;
  return {
    ...gps,
    ...(lat != null ? { lat, latitude: lat } : {}),
    ...(lng != null ? { lng, longitude: lng } : {}),
  };
};

/** Flatten legacy nested socket payloads for frontend/API consumers. */
const normalizeLatestRow = (row) => {
  if (!row) return row;
  const out = { ...row };
  const nested = row.state;
  if (nested && typeof nested === 'object' && nested.states && typeof nested.states === 'object') {
    out.state = nested.states;
    out.adc = row.adc || nested.adc || {};
    out.distance = row.distance || nested.distance || {};
    out.runtime = row.runtime || nested.runtime || {};
  }
  if (row.gps) {
    out.gps = normalizeGps(row.gps);
  }
  return out;
};

const flattenLatestState = (state) => {
  if (!state || typeof state !== 'object') return {};
  if (state.states && typeof state.states === 'object') return state.states;
  return state;
};

const pinStatesForHistory = (state) => {
  const flat = flattenLatestState(state);
  const out = {};
  for (const [k, v] of Object.entries(flat)) {
    if (k === 'buttonColors') continue;
    if (typeof v === 'boolean') out[k] = v;
    else if (v === 0 || v === 1) out[k] = Boolean(v);
  }
  return out;
};

const pinStatesChanged = (prevState, nextState) => {
  const a = pinStatesForHistory(prevState);
  const b = pinStatesForHistory(nextState);
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (a[k] !== b[k]) return true;
  }
  return false;
};

const insertHmi32History = async (db, record) => {
  const now = new Date();
  const doc = {
    machineId: record.machineId,
    state: record.state || {},
    adc: record.adc || {},
    distance: record.distance || {},
    runtime: record.runtime || {},
    plc: record.plc || {},
    gps: record.gps || {},
    updated_at: record.updated_at ? new Date(record.updated_at) : now,
    created_at: now,
    source: record.source || 'socket',
  };
  const result = await db.collection('machine_logs').insertOne(doc);
  return { doc, id: result.insertedId };
};

const machineInfoResponse = (doc) => {
  if (!doc) return null;
  return {
    machineId: doc.machineId,
    clientName: doc.clientName || '',
    location: doc.location || '',
    vehiclePlateNo: doc.vehiclePlateNo || '',
    password: doc.password || '',
    updated_at: doc.updated_at,
    created_at: doc.created_at,
  };
};

const handleMachineEvent = async (event, payload) => {
  if (!payload || typeof payload !== 'object') return;
  const machineId = String(payload.machineId || '').trim();
  if (!machineId) return;

  const baseUpdate = {
    lastEvent: event,
    lastPayload: payload,
    lastTsEpoch:
      Number.isFinite(payload.tsEpoch) && payload.tsEpoch > 0 ? payload.tsEpoch : Date.now(),
  };

  if (event === 'machine:state') {
    const nextState = payload.states || {};
    const existing = await Hmi32Latest.findByMachineId(machineId);
    const prevState = existing?.state;
    const shouldLogHistory =
      !existing || pinStatesChanged(prevState, nextState);

    await Hmi32Latest.upsertByMachineId(machineId, {
      ...baseUpdate,
      state: nextState,
      adc: payload.adc || {},
      distance: payload.distance || {},
      runtime: payload.runtime || {},
      plc: payload.plc || {},
    });

    if (shouldLogHistory) {
      const db = require('./mongodb').getDatabase();
      await insertHmi32History(db, {
        machineId,
        state: nextState,
        adc: payload.adc || {},
        distance: payload.distance || {},
        runtime: payload.runtime || {},
        plc: payload.plc || {},
        source: 'socket',
      }).catch((err) => {
        console.error('machine_logs insert (socket):', err.message);
      });
    }

    if (payload.runtime) {
      await RuntimeData.upsertByMachineId(machineId, payload.runtime).catch(() => {});
    }
    return;
  }

  if (event === 'machine:gps') {
    await Hmi32Latest.upsertByMachineId(machineId, {
      ...baseUpdate,
      gps: normalizeGps(payload),
    });
    return;
  }

  if (event === 'machine:a25') {
    await Hmi32Latest.upsertByMachineId(machineId, { ...baseUpdate, a25: payload });
    return;
  }

  if (event === 'machine:suction:start') {
    await SuctionSession.insert({
      machineId,
      date: payload.date || null,
      start: payload.start || null,
      stop: null,
      durationSec: 0,
      formatted: '00:00:00',
      synced: false,
    });
    return;
  }

  if (event === 'machine:suction:stop') {
    const db = require('./mongodb').getDatabase();
    const openSession = await db.collection('suction_log').findOne(
      { machine_id: machineId, stop_time: null },
      { sort: { created_at: -1 } }
    );
    if (openSession) {
      await db.collection('suction_log').updateOne(
        { _id: openSession._id },
        {
          $set: {
            stop_time: payload.stop || null,
            total_running_time: Math.round(Number(payload.durationSec) || 0),
            total_running_time_formatted: payload.formatted || '00:00:00',
            synced: true,
          },
        }
      );
    } else {
      await SuctionSession.insert({
        machineId,
        date: payload.date || null,
        start: payload.start || null,
        stop: payload.stop || null,
        durationSec: Number(payload.durationSec) || 0,
        formatted: payload.formatted || '00:00:00',
        synced: true,
      });
    }
    return;
  }

  if (event === 'machine:runtime') {
    await RuntimeData.upsertByMachineId(machineId, payload).catch(() => {});
  }
};

io.on('connection', (socket) => {
  socket.onAny((event, payload) => {
    if (typeof event !== 'string' || !event.startsWith('machine:')) return;
    if (event === 'machine:camera:frame') {
      if (payload && typeof payload.jpeg === 'string' && payload.jpeg.length > 100) {
        emitCameraLiveFrame(payload);
      }
      return;
    }
    if (event === 'machine:camera:config') {
      if (payload && payload.machineId) {
        emitCameraConfig(payload);
      }
      return;
    }
    handleMachineEvent(event, payload).catch(() => {});
  });

  // Authenticate browser socket for machine-scoped live camera events
  const authHeader = socket.handshake?.headers?.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = String(socket.handshake?.auth?.token || bearer || '').trim();
  if (token) {
    const payload = verifyToken(token);
    if (payload?.userId) {
      const fakeReq = {
        auth: {
          userId: payload.userId,
          username: payload.username,
          role: String(payload.role || 'user').trim().toLowerCase() || 'user',
          allowedModules: Array.isArray(payload.allowedModules) ? payload.allowedModules : [],
          allowedMachineIds: Array.isArray(payload.allowedMachineIds) ? payload.allowedMachineIds : [],
        },
      };
      enrichAuthModules(fakeReq, {}, (err) => {
        if (!err && fakeReq.auth) socket.data.auth = fakeReq.auth;
      });
    }
  }
});

app.get('/api/health', (_req, res) => {
  res.status(apiReady ? 200 : 503).json({
    success: apiReady,
    service: 'monitor-plc-backend',
    ready: apiReady,
    ...(startupError && !apiReady ? { error: startupError } : {}),
  });
});

app.get('/api/auth/signup-available', async (_req, res) => {
  try {
    const allowSignup = await isSignupAllowed();
    return res.json({ success: true, allowSignup });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to check signup availability',
      error: error.message,
    });
  }
});

app.post('/api/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    const result = await registerUser(username, password);
    return res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token: result.token,
      user: result.user,
    });
  } catch (error) {
    let status = 400;
    if (error.message === 'Username already exists') status = 409;
    if (error.message === 'Registration is closed') status = 403;
    return res.status(status).json({
      success: false,
      message: error.message,
    });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const result = await loginUser(username, password);
    return res.json({
      success: true,
      message: 'Login successful',
      token: result.token,
      user: result.user,
    });
  } catch (error) {
    const known = [
      'Invalid username or password',
      'Username and password are required',
      'Username is required',
      'Username must be at least 3 characters',
      'Password must be at least 6 characters',
    ];
    let status = 400;
    if (error.message === 'Invalid username or password') status = 401;
    else if (!known.includes(error.message)) {
      console.error('POST /api/login error:', error.message);
      status = 500;
    }
    return res.status(status).json({
      success: false,
      message: error.message,
    });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
  try {
    const user = await getAuthProfile(payload);
    return res.json({ success: true, user });
  } catch (error) {
    console.error('GET /api/auth/me:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

app.get('/api/hmi32/latest', optionalAuth, enrichAuthModules, async (req, res) => {
  try {
    const requested = String(req.query.machineId || '').trim();
    if (requested) {
      if (req.auth) assertMachineAllowed(req.auth, requested);
      const row = await Hmi32Latest.findByMachineId(requested);
      return res.json({ success: true, data: normalizeLatestRow(row) });
    }
    let rows = await Hmi32Latest.findAll();
    if (req.auth) rows = filterByMachineScope(req.auth, rows);
    return res.json({ success: true, data: rows.map(normalizeLatestRow) });
  } catch (error) {
    console.error('Error fetching Monitor PLC latest:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch Monitor PLC latest',
      error: error.message,
    });
  }
});

app.get('/api/hmi32/history', optionalAuth, enrichAuthModules, async (req, res) => {
  try {
    const db = require('./mongodb').getDatabase();
    const requested = String(req.query.machineId || '').trim() || undefined;
  let filter = {};
  if (req.auth) {
    filter = resolveMachineFilter(req.auth, requested);
  } else if (requested) {
    filter = { machineId: requested };
  }
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 100;
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const docs = await db.collection('machine_logs')
      .find({
        ...filter,
        updated_at: { $gte: twentyFourHoursAgo },
      })
      .sort({ updated_at: -1 })
      .limit(Math.min(limit, 1000))
      .toArray();

    return res.json({ success: true, data: docs });
  } catch (error) {
    console.error('Error fetching Monitor PLC history:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch Monitor PLC history',
      error: error.message,
    });
  }
});

app.post('/api/hmi32/history', async (req, res) => {
  try {
    const db = require('./mongodb').getDatabase();
    const { machineId, state, adc, distance, runtime, plc, gps, updated_at } = req.body;

    if (!machineId) {
      return res.status(400).json({ success: false, message: 'machineId is required' });
    }

    const { doc: historyRecord, id: insertedId } = await insertHmi32History(db, {
      machineId,
      state: state || {},
      adc: adc || {},
      distance: distance || {},
      runtime: runtime || {},
      plc: plc || {},
      gps: gps || {},
      updated_at,
      source: 'hmi32_app',
    });

    await Hmi32Latest.upsertByMachineId(machineId, {
      state,
      adc,
      distance,
      runtime,
      plc: plc || {},
      ...(gps ? { gps } : {}),
      source: 'hmi32_app',
      lastEvent: 'machine:state',
    });

    return res.json({
      success: true,
      message: 'State saved to history and latest',
      data: historyRecord,
      id: insertedId,
    });
  } catch (error) {
    console.error('Error saving Monitor PLC history:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to save Monitor PLC history',
      error: error.message,
    });
  }
});

app.get('/api/hmi32/machine-info', optionalAuth, enrichAuthModules, async (req, res) => {
  try {
    const db = require('./mongodb').getDatabase();
    const requested = String(req.query.machineId || '').trim() || undefined;
    let filter = {};
    if (req.auth) {
      filter = resolveMachineFilter(req.auth, requested);
    } else if (requested) {
      filter = { machineId: requested };
    }
    const docs = await db.collection('machineinfos').find(filter).sort({ updated_at: -1 }).toArray();
    const scoped = req.auth ? filterByMachineScope(req.auth, docs) : docs;
    return res.json({ success: true, data: scoped });
  } catch (error) {
    console.error('machine-info error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch machine info',
      error: error.message,
    });
  }
});

app.post('/api/machines', async (req, res) => {
  try {
    const db = require('./mongodb').getDatabase();
    const { machineId, clientName, location, vehiclePlateNo, password } = req.body || {};
    const mid = String(machineId || '').trim();
    if (!mid) {
      return res.status(400).json({ success: false, error: 'machineId is required' });
    }

    const existing = await db.collection('machineinfos').findOne({ machineId: mid });
    if (existing) {
      return res.status(400).json({
        success: false,
        error: 'Machine already exists',
        message: 'machineId already exists',
      });
    }

    const now = new Date();
    const doc = {
      machineId: mid,
      clientName: String(clientName || '').trim(),
      location: String(location || '').trim(),
      vehiclePlateNo: String(vehiclePlateNo || '').trim(),
      password: String(password || ''),
      created_at: now,
      updated_at: now,
    };
    await db.collection('machineinfos').insertOne(doc);
    return res.status(201).json({ success: true, data: machineInfoResponse(doc) });
  } catch (error) {
    console.error('POST /api/machines error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to register machine',
      error: error.message,
    });
  }
});

app.put('/api/machines/machine/:id', async (req, res) => {
  try {
    const db = require('./mongodb').getDatabase();
    const mid = String(req.params.id || '').trim();
    if (!mid) {
      return res.status(400).json({ success: false, error: 'machineId is required' });
    }

    const { clientName, location, vehiclePlateNo, password } = req.body || {};
    const update = {
      clientName: String(clientName || '').trim(),
      location: String(location || '').trim(),
      vehiclePlateNo: String(vehiclePlateNo || '').trim(),
      password: String(password || ''),
      updated_at: new Date(),
    };

    const result = await db.collection('machineinfos').findOneAndUpdate(
      { machineId: mid },
      { $set: update, $setOnInsert: { machineId: mid, created_at: new Date() } },
      { upsert: true, returnDocument: 'after' }
    );

    return res.json({ success: true, data: machineInfoResponse(result) });
  } catch (error) {
    console.error('PUT /api/machines/machine/:id error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to update machine',
      error: error.message,
    });
  }
});

const getMachineConfigHandler = async (req, res) => {
  try {
    const db = require('./mongodb').getDatabase();
    const mid = String(req.params.id || '').trim();
    if (!mid) {
      return res.status(400).json({ success: false, error: 'machineId is required' });
    }

    const doc = await db.collection('machineinfos').findOne({ machineId: mid });
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Machine not found' });
    }

    return res.json({ success: true, data: machineInfoResponse(doc) });
  } catch (error) {
    console.error('GET machine config error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch machine config',
      error: error.message,
    });
  }
};

app.get('/api/machines/machine/:id/config', getMachineConfigHandler);
app.get('/api/machines/machine/:id', getMachineConfigHandler);

app.post('/api/production-run-log', async (req, res) => {
  try {
    const {
      machine_id,
      date,
      start_time,
      stop_time,
      total_running_time,
      total_running_time_formatted,
    } = req.body || {};

    if (!machine_id || !date || !start_time || !stop_time) {
      return res.status(400).json({
        success: false,
        message: 'machine_id, date, start_time and stop_time are required',
      });
    }

    const db = require('./mongodb').getDatabase();
    await db.collection('suction_log').insertOne({
      machine_id: String(machine_id),
      date: String(date),
      start_time: String(start_time),
      stop_time: String(stop_time),
      total_running_time: Number(total_running_time) || 0,
      total_running_time_formatted: String(total_running_time_formatted || '00:00:00'),
      synced: true,
      created_at: new Date(),
    });

    return res.json({ success: true, message: 'Session saved' });
  } catch (error) {
    console.error('production-run-log error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to save session',
      error: error.message,
    });
  }
});

app.get('/api/hmi32/reports/sessions', optionalAuth, enrichAuthModules, async (req, res) => {
  try {
    const requested = String(req.query.machineId || '').trim() || undefined;
    const date = String(req.query.date || '').trim() || undefined;
    const limitRaw = req.query.limit ? parseInt(String(req.query.limit), 10) : undefined;
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : undefined;
    const queryOpts = { date, limit };
    if (req.auth) {
      const scope = resolveMachineFilter(req.auth, requested);
      if (scope.machineId && typeof scope.machineId === 'string') {
        queryOpts.machineId = scope.machineId;
      } else if (scope.machineId?.$in) {
        queryOpts.machineIdIn = scope.machineId.$in;
      }
    } else if (requested) {
      queryOpts.machineId = requested;
    }
    let sessions = await SuctionSession.findAll(queryOpts);
    if (req.auth) {
      sessions = filterByMachineScope(req.auth, sessions, (s) => s.machine_id);
    }
    return res.json({ success: true, data: sessions });
  } catch (error) {
    console.error('Error reading suction sessions:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load sessions',
      error: error.message,
    });
  }
});

app.get('/api/hmi32/reports/runtime', optionalAuth, enrichAuthModules, async (req, res) => {
  try {
    const requested = String(req.query.machineId || '').trim() || undefined;
    let rows;
    if (requested) {
      if (req.auth) assertMachineAllowed(req.auth, requested);
      const row = await RuntimeData.findByMachineId(requested);
      rows = row ? [row] : [];
    } else {
      rows = await RuntimeData.findAll();
      if (req.auth) rows = filterByMachineScope(req.auth, rows);
    }

    if (rows.length === 0) {
      return res.json({
        success: true,
        data: { suction_total_seconds: 0, daily_seconds: {}, machines: [] },
      });
    }

    let totalSec = 0;
    const mergedDaily = {};
    for (const row of rows) {
      totalSec += Number(row.suction_total_seconds) || 0;
      const daily = row.daily_seconds || {};
      for (const [d, secs] of Object.entries(daily)) {
        mergedDaily[d] = (mergedDaily[d] || 0) + (Number(secs) || 0);
      }
    }

    return res.json({
      success: true,
      data: {
        suction_total_seconds: totalSec,
        daily_seconds: mergedDaily,
        machines: rows.map((r) => ({
          machineId: r.machineId,
          suction_total_seconds: r.suction_total_seconds,
          updated_at: r.updated_at,
        })),
      },
    });
  } catch (error) {
    console.error('Error reading runtime:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to load runtime',
      error: error.message,
    });
  }
});

const FRONTEND_DIST = path.resolve(__dirname, '../../frontend/dist');

const installSpaFallback = () => {
  if (!fs.existsSync(FRONTEND_DIST)) {
    return;
  }
  app.use(
    express.static(FRONTEND_DIST, {
      index: false,
      maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
    })
  );
  app.get(/^(?!\/api\/)(?!\/socket\.io).*/, (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next();
    }
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'), (err) => {
      if (err) next(err);
    });
  });
  console.log(`[static] Serving SPA from ${FRONTEND_DIST}`);
};

installSpaFallback();

const startServer = async () => {
  httpServer.listen(PORT, HOST, () => {
    const dbName = process.env.DB_NAME || 'plc_data';
    const os = require('os');
    const lanIps = Object.values(os.networkInterfaces())
      .flat()
      .filter((n) => n && n.family === 'IPv4' && !n.internal)
      .map((n) => n.address);

    console.log(`Monitor PLC backend listening on http://${HOST}:${PORT} (LAN + localhost)`);
    if (lanIps.length) {
      console.log('[network] Pi/backend.json should use one of these URLs:');
      lanIps.forEach((ip) => console.log(`  http://${ip}:${PORT}`));
    }
    console.log(`[db] Target database: ${dbName}`);
  });

  try {
    await testConnection();
    await initializeDatabase();
    apiReady = true;
    startupError = null;
    console.log('[api] Ready — accepting /api requests');

    const warmIndexesAndTools = async () => {
      await SuctionSession.ensureIndexes().catch((e) => console.warn('SuctionSession index warn:', e.message));
      await RuntimeData.ensureIndexes().catch((e) => console.warn('RuntimeData index warn:', e.message));
      await CameraVideo.ensureIndexes().catch((e) => console.warn('CameraVideo index warn:', e.message));
      await SavedVideo.ensureIndexes().catch((e) => console.warn('SavedVideo index warn:', e.message));
      await GpsLocation.ensureIndexes().catch((e) => console.warn('GpsLocation index warn:', e.message));
      await SweepingProject.ensureIndexes().catch((e) => console.warn('SweepingProject index warn:', e.message));
      await SweepingMachine.ensureIndexes().catch((e) => console.warn('SweepingMachine index warn:', e.message));
      await SweepingRoad.ensureIndexes().catch((e) => console.warn('SweepingRoad index warn:', e.message));
      await SweepingDailyPlan.ensureIndexes().catch((e) => console.warn('SweepingDailyPlan index warn:', e.message));
      await SweepingPlanVsActual.ensureIndexes().catch((e) =>
        console.warn('SweepingPlanVsActual index warn:', e.message),
      );
      await GpsLocation.replaySpoolQueue().catch((e) => console.warn('Gps spool replay:', e.message));
      await verifyFfmpegAtStartup().catch(() => {});
      try {
        const { startVideoStorageQuotaMonitor } = require('./services/videoStorageQuota');
        startVideoStorageQuotaMonitor();
      } catch (e) {
        console.warn('[VideoQuota] monitor not started:', e.message);
      }
      console.log('[api] Background index warm-up finished');
    };
    warmIndexesAndTools().catch((e) => console.warn('[api] Background warm-up:', e.message));
  } catch (error) {
    startupError = error.message;
    console.error('Failed to initialize API (still listening on port for debug):', error.message);
    if (error.stack) console.error(error.stack.split('\n').slice(0, 5).join('\n'));
  }
};

startServer();
