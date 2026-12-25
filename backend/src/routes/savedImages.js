const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { getPool, toMysqlDate } = require('../db/mysqlPool');
const { allocateNextId } = require('../db/sequentialId');
const { emitSavedImageNew } = require('../realtime');
const { verifyToken } = require('../services/authService');
const { enrichAuthModules } = require('../middleware/enrichAuthModules');
const { isMachineAllowed, isCameraAllowed, machineScope } = require('../constants/machineAccess');

const router = express.Router();

const SAVED_IMAGES_ROOT = path.join(__dirname, '../../data/saved_images');

function getMaxQuotaBytes() {
  const gb = Number(process.env.SAVED_IMAGES_MAX_GB);
  const limitGb = Number.isFinite(gb) && gb > 0 ? gb : 3;
  return Math.floor(limitGb * 1024 * 1024 * 1024);
}

let _quotaRunning = false;
let _quotaPending = false;

async function enforceSavedImagesQuota() {
  if (_quotaRunning) {
    _quotaPending = true;
    return 0;
  }
  _quotaRunning = true;
  let removed = 0;
  try {
    const limit = getMaxQuotaBytes();
    const pool = getPool();
    const rootResolved = path.resolve(SAVED_IMAGES_ROOT);
    let safety = 0;
    while (safety < 20) {
      safety += 1;
      const [sumRows] = await pool.execute(
        'SELECT COALESCE(SUM(size_bytes), 0) AS total FROM saved_images'
      );
      let total = Number(sumRows[0]?.total) || 0;
      if (total <= limit) break;

      const [oldest] = await pool.execute(
        `SELECT id, rel_path, size_bytes
         FROM saved_images
         ORDER BY captured_at ASC, created_at ASC, id ASC
         LIMIT 200`
      );
      if (!oldest.length) break;

      const idsToDelete = [];
      for (const row of oldest) {
        if (total <= limit) break;
        idsToDelete.push(row.id);
        total -= Number(row.size_bytes) || 0;
        const abs = path.resolve(SAVED_IMAGES_ROOT, String(row.rel_path || ''));
        if (abs.startsWith(rootResolved) && fs.existsSync(abs)) {
          try {
            fs.unlinkSync(abs);
            const parent = path.dirname(abs);
            if (parent !== rootResolved && fs.existsSync(parent) && fs.readdirSync(parent).length === 0) {
              fs.rmdirSync(parent);
            }
          } catch {
            /* ignore */
          }
        }
      }
      if (!idsToDelete.length) break;
      await pool.execute(
        `DELETE FROM saved_images WHERE id IN (${idsToDelete.map(() => '?').join(',')})`,
        idsToDelete
      );
      removed += idsToDelete.length;
    }
    if (removed > 0) {
      console.log(`[saved-images] quota cleanup: deleted ${removed} oldest image(s)`);
    }
  } catch (err) {
    console.warn('[saved-images] quota cleanup error:', err.message);
  } finally {
    _quotaRunning = false;
    if (_quotaPending) {
      _quotaPending = false;
      setImmediate(() => {
        enforceSavedImagesQuota().catch(() => {});
      });
    }
  }
  return removed;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      (file.mimetype && file.mimetype.startsWith('image/')) ||
      file.mimetype === 'application/octet-stream';
    if (ok) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDateFolder(dt) {
  return `${pad2(dt.getDate())}-${pad2(dt.getMonth() + 1)}-${dt.getFullYear()}`;
}

function formatStamp(dt) {
  return `${formatDateFolder(dt)}_${pad2(dt.getHours())}-${pad2(dt.getMinutes())}-${pad2(dt.getSeconds())}`;
}

function safeSlug(text, fallback = 'cam') {
  const s = String(text || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (s || fallback).slice(0, 48);
}

function serializeRow(row) {
  if (!row) return null;
  const captured = row.captured_at ? new Date(row.captured_at) : null;
  return {
    id: String(row.id),
    machineId: row.machine_id,
    source: row.source || 'ahd',
    cameraChannel: row.camera_channel,
    cameraName: row.camera_name || row.camera_channel,
    filename: row.filename,
    sizeBytes: Number(row.size_bytes) || 0,
    capturedAt: captured && !Number.isNaN(captured.getTime()) ? captured.toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    url: `/api/saved-images/${encodeURIComponent(String(row.id))}/file`,
  };
}

/** Accept Authorization: Bearer ... OR ?token=... (needed for browser <img> requests). */
function authFromHeaderOrQuery(req, res, next) {
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const token = String(bearer || req.query.token || '').trim();
  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }
  const payload = verifyToken(token);
  if (!payload?.userId) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
  req.auth = {
    userId: payload.userId,
    username: payload.username,
    role: String(payload.role || 'user').trim().toLowerCase() || 'user',
    allowedModules: Array.isArray(payload.allowedModules) ? payload.allowedModules : [],
    allowedMachineIds: Array.isArray(payload.allowedMachineIds) ? payload.allowedMachineIds : [],
  };
  return enrichAuthModules(req, res, next);
}

/** Upload screenshot from PLC/HMI (no browser JWT required, same as /api/camera-videos). */
router.post('/', upload.single('image'), async (req, res) => {
  try {
    if (!req.file?.buffer?.length) {
      return res.status(400).json({ success: false, message: 'image file is required' });
    }
    const machineId = String(req.body.machineId || '').trim() || 'unknown';
    const source = String(req.body.source || 'ahd').trim().toLowerCase() === 'mdvr' ? 'mdvr' : 'ahd';
    const cameraChannel = String(req.body.cameraChannel || 'CH1').trim().toUpperCase().slice(0, 32);
    const cameraName = String(req.body.cameraName || cameraChannel).trim().slice(0, 128);
    const rawCap = req.body.capturedAt ? new Date(req.body.capturedAt) : new Date();
    const capturedAt = Number.isNaN(rawCap.getTime()) ? new Date() : rawCap;

    const dateFolder = formatDateFolder(capturedAt);
    const stamp = formatStamp(capturedAt);
    const filename = `${safeSlug(machineId, 'pi')}_${safeSlug(cameraName, cameraChannel)}_${stamp}.jpg`;
    const folderAbs = path.join(SAVED_IMAGES_ROOT, dateFolder);
    const fileAbs = path.join(folderAbs, filename);
    const relPath = path.posix.join(dateFolder, filename);

    fs.mkdirSync(folderAbs, { recursive: true });
    fs.writeFileSync(fileAbs, req.file.buffer);

    const pool = getPool();
    const id = await allocateNextId(pool, 'saved_images');
    const now = new Date();
    await pool.execute(
      `INSERT INTO saved_images
        (id, machine_id, source, camera_channel, camera_name, filename, rel_path, size_bytes, captured_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        machineId,
        source,
        cameraChannel,
        cameraName,
        filename,
        relPath,
        req.file.buffer.length,
        toMysqlDate(capturedAt),
        toMysqlDate(now),
      ]
    );

    const serialized = serializeRow({
      id,
      machine_id: machineId,
      source,
      camera_channel: cameraChannel,
      camera_name: cameraName,
      filename,
      size_bytes: req.file.buffer.length,
      captured_at: capturedAt,
      created_at: now,
    });
    emitSavedImageNew(serialized);
    setImmediate(() => {
      enforceSavedImagesQuota().catch(() => {});
    });
    return res.status(201).json({ success: true, data: serialized });
  } catch (error) {
    console.error('POST /api/saved-images:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/', authFromHeaderOrQuery, async (req, res) => {
  try {
    const scope = machineScope(req.auth);
    if (scope.mode === 'list' && scope.ids.size === 0) {
      return res.json({ success: true, data: [], total: 0, machines: [] });
    }

    const requestedMachine = String(req.query.machineId || '').trim();
    if (requestedMachine && scope.mode === 'list' && !scope.ids.has(requestedMachine)) {
      return res.status(403).json({ success: false, message: 'Machine not assigned to your account' });
    }

    const clauses = ['1=1'];
    const params = [];

    if (requestedMachine) {
      clauses.push('machine_id = ?');
      params.push(requestedMachine);
    } else if (scope.mode === 'list') {
      const ids = [...scope.ids];
      clauses.push(`machine_id IN (${ids.map(() => '?').join(',')})`);
      params.push(...ids);
    }

    const source = String(req.query.source || '').trim().toLowerCase();
    if (source === 'ahd' || source === 'mdvr') {
      clauses.push('source = ?');
      params.push(source);
    }

    const ch = String(req.query.cameraChannel || '').trim().toUpperCase();
    if (ch) {
      clauses.push('camera_channel = ?');
      params.push(ch);
    }

    const cameraNameFilter = String(req.query.cameraName || '').trim();
    if (cameraNameFilter) {
      clauses.push('camera_name = ?');
      params.push(cameraNameFilter);
    }

    const dateStr = String(req.query.date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      clauses.push('captured_at >= ? AND captured_at <= ?');
      params.push(`${dateStr} 00:00:00.000`, `${dateStr} 23:59:59.999`);
    }

    const limit = Math.max(1, Math.min(200, parseInt(String(req.query.limit || '60'), 10) || 60));
    const skip = Math.max(0, parseInt(String(req.query.skip || '0'), 10) || 0);
    const whereSql = clauses.join(' AND ');

    const pool = getPool();
    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total FROM saved_images WHERE ${whereSql}`,
      params
    );
    const total = Number(countRows[0]?.total) || 0;

    const [rows] = await pool.execute(
      `SELECT id, machine_id, source, camera_channel, camera_name, filename, size_bytes, captured_at, created_at
       FROM saved_images WHERE ${whereSql}
       ORDER BY captured_at DESC
       LIMIT ${skip}, ${limit}`,
      params
    );

    const scopedRows = rows.filter((r) =>
      isCameraAllowed(req.auth, r.machine_id, r.camera_channel || r.source)
    );

    let machines = [];
    let cameraNames = [];
    if (scope.mode === 'all') {
      const [mRows] = await pool.execute('SELECT DISTINCT machine_id FROM saved_images ORDER BY machine_id ASC');
      machines = mRows.map((r) => r.machine_id).filter(Boolean);
      const nParams = [];
      const nWhere = requestedMachine ? 'WHERE machine_id = ?' : '';
      if (requestedMachine) nParams.push(requestedMachine);
      const [nRows] = await pool.execute(
        `SELECT DISTINCT camera_name FROM saved_images ${nWhere} ORDER BY camera_name ASC`,
        nParams
      );
      cameraNames = nRows.map((r) => r.camera_name).filter(Boolean);
    } else {
      machines = [...scope.ids].sort();
      const targetIds = requestedMachine ? [requestedMachine] : machines;
      if (targetIds.length) {
        const [nRows] = await pool.execute(
          `SELECT DISTINCT machine_id, camera_channel, source, camera_name FROM saved_images WHERE machine_id IN (${targetIds.map(() => '?').join(',')}) ORDER BY camera_name ASC`,
          targetIds
        );
        cameraNames = [
          ...new Set(
            nRows
              .filter((r) => isCameraAllowed(req.auth, r.machine_id, r.camera_channel || r.source))
              .map((r) => r.camera_name)
              .filter(Boolean)
          ),
        ];
      }
    }

    return res.json({
      success: true,
      data: scopedRows.map(serializeRow),
      total: scope.mode === 'all' ? total : scopedRows.length,
      limit,
      skip,
      machines,
      cameraNames,
    });
  } catch (error) {
    console.error('GET /api/saved-images:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/:id/file', authFromHeaderOrQuery, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, machine_id, source, camera_channel, filename, rel_path FROM saved_images WHERE id = ? LIMIT 1',
      [id]
    );
    const row = rows[0];
    if (!row) {
      return res.status(404).json({ success: false, message: 'Image not found' });
    }
    if (!isCameraAllowed(req.auth, row.machine_id, row.camera_channel || row.source)) {
      return res.status(403).json({ success: false, message: 'Camera not assigned to your account' });
    }
    const fileAbs = path.resolve(SAVED_IMAGES_ROOT, String(row.rel_path || ''));
    if (!fileAbs.startsWith(path.resolve(SAVED_IMAGES_ROOT)) || !fs.existsSync(fileAbs)) {
      return res.status(404).json({ success: false, message: 'Image file missing' });
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return fs.createReadStream(fileAbs).pipe(res);
  } catch (error) {
    console.error('GET /api/saved-images/:id/file:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/:id', authFromHeaderOrQuery, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, machine_id, source, camera_channel, rel_path FROM saved_images WHERE id = ? LIMIT 1',
      [id]
    );
    const row = rows[0];
    if (!row) {
      return res.status(404).json({ success: false, message: 'Image not found' });
    }
    if (!isCameraAllowed(req.auth, row.machine_id, row.camera_channel || row.source)) {
      return res.status(403).json({ success: false, message: 'Camera not assigned to your account' });
    }
    await pool.execute('DELETE FROM saved_images WHERE id = ?', [id]);
    const fileAbs = path.resolve(SAVED_IMAGES_ROOT, String(row.rel_path || ''));
    if (fileAbs.startsWith(path.resolve(SAVED_IMAGES_ROOT)) && fs.existsSync(fileAbs)) {
      try {
        fs.unlinkSync(fileAbs);
      } catch {
        /* ignore */
      }
    }
    return res.json({ success: true, id });
  } catch (error) {
    console.error('DELETE /api/saved-images/:id:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
