const fs = require('fs');
const path = require('path');
const { isMachineAllowed, isCameraAllowed } = require('./constants/machineAccess');

/** Socket.IO broadcasts — set once from server.js after io is created. */
let io = null;

function emitToMachineAuthorized(event, machineId, payload, cameraMeta = null) {
  if (!io || !machineId) return;
  for (const socket of io.sockets.sockets.values()) {
    const auth = socket.data?.auth;
    if (!auth) continue;
    if (cameraMeta) {
      if (isCameraAllowed(auth, machineId, cameraMeta.source, cameraMeta.channel)) {
        socket.emit(event, payload);
      } 
    } else if (isMachineAllowed(auth, machineId)) {
      socket.emit(event, payload);
    }
  }
}

const CAMERA_CONFIG_FILE = path.join(__dirname, '../data/camera_configs.json');
const cameraConfigs = new Map();

function loadCameraConfigsFromDisk() {
  try {
    if (!fs.existsSync(CAMERA_CONFIG_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(CAMERA_CONFIG_FILE, 'utf8'));
    if (raw && typeof raw === 'object') {
      for (const [mid, cfg] of Object.entries(raw)) {
        if (mid && cfg && typeof cfg === 'object') {
          cameraConfigs.set(mid, cfg);
        }
      }
    }
  } catch {
    /* ignore */
  }
}

function saveCameraConfigsToDisk() {
  try {
    fs.mkdirSync(path.dirname(CAMERA_CONFIG_FILE), { recursive: true });
    const obj = Object.fromEntries(cameraConfigs.entries());
    fs.writeFileSync(CAMERA_CONFIG_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch {
    /* ignore */
  }
}

loadCameraConfigsFromDisk();

function cleanStringMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const key = String(k || '').trim();
    const val = String(v || '').trim();
    if (key && val) out[key] = val.slice(0, 48);
  }
  return out;
}

function cleanBoolMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const key = String(k || '').trim();
    if (key) out[key] = Boolean(v);
  }
  return out;
}

function getCameraConfigs(machineId) {
  if (machineId) {
    const mid = String(machineId).trim();
    return mid && cameraConfigs.has(mid) ? { [mid]: cameraConfigs.get(mid) } : {};
  }
  return Object.fromEntries(cameraConfigs.entries());
}

function emitCameraConfig(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const machineId = String(payload.machineId || '').trim();
  if (!machineId) return null;
  const normalized = {
    machineId,
    bnc: cleanStringMap(payload.bnc),
    mdvr: cleanStringMap(payload.mdvr),
    bnc_enabled: cleanBoolMap(payload.bnc_enabled),
    mdvr_enabled: cleanBoolMap(payload.mdvr_enabled),
    updated_at: new Date().toISOString(),
  };
  cameraConfigs.set(machineId, normalized);
  saveCameraConfigsToDisk();
  if (io) {
    emitToMachineAuthorized('camera:config', machineId, normalized);
  }
  return normalized;
}

function setIo(serverIo) {
  io = serverIo;
}

function emitCameraVideoSerialized(video) {
  if (!io || !video?.id) return;
  io.emit('camera:video:update', {
    machineId: video.machineId,
    video,
  });
}

function emitCameraVideoUpdate(doc) {
  if (!io || !doc) return;
  let video;
  try {
    const CameraVideo = require('./models/CameraVideo');
    video = CameraVideo.serialize(doc);
  } catch {
    return;
  }
  emitCameraVideoSerialized(video);
}

function emitCameraVideoDeleted({ id, machineId }) {
  if (!io || !id) return;
  io.emit('camera:video:delete', {
    id: String(id),
    machineId: String(machineId || '').trim(),
  });
}

/** Pi → browser live JPEG preview (not stored in Mongo). */
function emitSavedVideoNew(doc) {
  if (!io || !doc) return;
  let video;
  try {
    const SavedVideo = require('./models/SavedVideo');
    video = SavedVideo.serialize(doc);
  } catch {
    return;
  }
  if (!video?.id) return;
  io.emit('saved-video:new', {
    machineId: video.machineId,
    video,
  });
}

function emitGpsLocation(point) {
  if (!io || !point?.deviceId) return;
  io.emit('gps:location', point);
}

function emitCameraLiveFrame(payload) {
  if (!io || !payload?.jpeg) return;
  const machineId = String(payload.machineId || '').trim();
  if (!machineId) return;
  emitToMachineAuthorized(
    'camera:live:frame',
    machineId,
    {
      machineId,
      source: String(payload.source || 'ahd').toLowerCase(),
      channel: Number(payload.channel) || 0,
      jpeg: payload.jpeg,
      width: payload.width,
      height: payload.height,
      tsEpoch: payload.tsEpoch || Date.now(),
    },
    { source: payload.source || 'ahd', channel: payload.channel }
  );
}

function emitSavedImageNew(image) {
  if (!io || !image?.id || !image?.machineId) return;
  emitToMachineAuthorized('saved-image:new', image.machineId, image, {
    source: image.cameraChannel || image.source,
  });
}

module.exports = {
  setIo,
  emitCameraVideoUpdate,
  emitCameraVideoSerialized,
  emitCameraVideoDeleted,
  emitCameraLiveFrame,
  emitCameraConfig,
  getCameraConfigs,
  emitSavedVideoNew,
  emitSavedImageNew,
  emitGpsLocation,
};