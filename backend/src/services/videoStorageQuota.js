const { getDatabase } = require('../mongodb');
const { getPool } = require('../db/mysqlPool');
const CameraVideo = require('../models/CameraVideo');
const SavedVideo = require('../models/SavedVideo');
const { emitCameraVideoDeleted } = require('../realtime');

const COLLECTIONS = [
  { name: 'camera_video_pending', table: 'camera_video_pending', kind: 'pending' },
  { name: 'saved_videos', table: 'saved_videos', kind: 'saved' },
  { name: 'camera_videos', table: 'camera_videos', kind: 'camera' },
];

let enforceInflight = false;
let scheduleTimer = null;

function maxBytes() {
  const gb = Number(process.env.VIDEO_STORAGE_MAX_GB);
  if (Number.isFinite(gb) && gb <= 0) return 0;
  const useGb = Number.isFinite(gb) && gb > 0 ? gb : 50;
  return Math.floor(useGb * 1024 * 1024 * 1024);
}

async function sumCollectionBytes(collectionName, tableName) {
  try {
    const pool = getPool();
    const [rows] = await pool.execute(
      `SELECT COALESCE(SUM(size_bytes), 0) AS total FROM \`${String(tableName).replace(/`/g, '')}\``,
    );
    const n = Number(rows[0]?.total);
    if (Number.isFinite(n)) return Math.max(0, n);
  } catch (e) {
    console.warn(`[VideoQuota] sum ${collectionName}:`, e.message);
  }
  const db = getDatabase();
  const agg = await db
    .collection(collectionName)
    .aggregate([{ $group: { _id: null, total: { $sum: '$sizeBytes' } } }])
    .toArray();
  const fallback = Number(agg[0]?.total);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

async function getTotalVideoBytes() {
  let total = 0;
  for (const { name, table } of COLLECTIONS) {
    total += await sumCollectionBytes(name, table);
  }
  return total;
}

async function findOldestAsset() {
  const db = getDatabase();
  let best = null;
  for (const { name, kind } of COLLECTIONS) {
    const row = await db.collection(name).findOne({}, { sort: { created_at: 1 } });
    if (!row) continue;
    const created = new Date(row.created_at || 0).getTime();
    if (!Number.isFinite(created)) continue;
    if (!best || created < best.created) {
      best = {
        kind,
        id: row._id,
        created,
        sizeBytes: Number(row.sizeBytes) || 0,
        machineId: row.machineId,
      };
    }
  }
  return best;
}

async function deleteAsset(asset) {
  if (!asset) return null;
  const id = asset.id;
  if (asset.kind === 'camera') {
    const removed = await CameraVideo.deleteById(id);
    if (removed) {
      emitCameraVideoDeleted({ id: String(removed._id), machineId: removed.machineId });
    }
    return removed;
  }
  if (asset.kind === 'saved') {
    return SavedVideo.deleteById(id);
  }
  if (asset.kind === 'pending') {
    return CameraVideo.deletePendingById(id);
  }
  return null;
}

/**
 * Delete oldest videos until total stored size is at or below VIDEO_STORAGE_MAX_GB (default 50).
 */
async function enforceVideoStorageQuota() {
  const limit = maxBytes();
  if (!limit) return { disabled: true };

  if (enforceInflight) return { skipped: true };
  enforceInflight = true;

  const deleted = [];
  let freedBytes = 0;

  try {
    let total = await getTotalVideoBytes();
    const totalBefore = total;

    while (total > limit) {
      const oldest = await findOldestAsset();
      if (!oldest) break;

      const removed = await deleteAsset(oldest);
      if (!removed) break;

      const freed = Math.max(0, Number(oldest.sizeBytes) || 0);
      freedBytes += freed;
      total = Math.max(0, total - freed);
      deleted.push({
        kind: oldest.kind,
        id: String(oldest.id),
        machineId: oldest.machineId || null,
        sizeBytes: freed,
      });

      console.log(
        `[VideoQuota] removed ${oldest.kind} ${String(oldest.id)} ` +
          `(${formatMb(freed)} MB) — total now ~${formatMb(total)} MB / ${formatMb(limit)} MB cap`,
      );
    }

    if (deleted.length) {
      console.log(
        `[VideoQuota] evicted ${deleted.length} file(s), freed ${formatMb(freedBytes)} MB`,
      );
    }

    return {
      totalBefore,
      totalAfter: total,
      limitBytes: limit,
      deletedCount: deleted.length,
      freedBytes,
      deleted,
    };
  } finally {
    enforceInflight = false;
  }
}

function formatMb(bytes) {
  return (Number(bytes) / (1024 * 1024)).toFixed(1);
}

function scheduleVideoStorageQuotaEnforce() {
  const delay = Math.max(1000, Number(process.env.VIDEO_STORAGE_QUOTA_DEBOUNCE_MS) || 5000);
  if (scheduleTimer) clearTimeout(scheduleTimer);
  scheduleTimer = setTimeout(() => {
    scheduleTimer = null;
    enforceVideoStorageQuota().catch((e) => {
      console.warn('[VideoQuota] enforce failed:', e.message);
    });
  }, delay);
}

function startVideoStorageQuotaMonitor() {
  const limit = maxBytes();
  if (!limit) return;
  const intervalMs = Math.max(
    60_000,
    Number(process.env.VIDEO_STORAGE_QUOTA_INTERVAL_MS) || 30 * 60 * 1000,
  );
  setInterval(() => scheduleVideoStorageQuotaEnforce(), intervalMs);
  setTimeout(() => scheduleVideoStorageQuotaEnforce(), 15_000);
}

module.exports = {
  enforceVideoStorageQuota,
  scheduleVideoStorageQuotaEnforce,
  startVideoStorageQuotaMonitor,
  getTotalVideoBytes,
  maxBytes,
};