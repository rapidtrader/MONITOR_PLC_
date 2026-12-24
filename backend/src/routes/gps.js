const express = require('express');
const GpsLocation = require('../models/GpsLocation');
const { scopedApiAuth } = require('../middleware/scopedApiAuth');
const { resolveDeviceFilter, filterDeviceIds, assertMachineAllowed } = require('../constants/machineAccess');

const router = express.Router();
router.use(scopedApiAuth);

router.post('/', async (req, res) => {
  try {
    const result = await GpsLocation.insertPoint(req.body || {});
    if (result.skipped) {
      return res.status(200).json({
        success: true,
        skipped: true,
        duplicate: true,
        message: 'Same latitude/longitude as last point — not saved',
        data: result.data,
      });
    }
    return res.status(201).json({ success: true, data: result.data });
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error('POST /api/gps:', error.message);
    return res.status(status).json({
      success: false,
      message: error.message || 'Failed to save GPS',
    });
  }
});

router.get('/', async (req, res) => {
  try {
    const requested = String(req.query.deviceId || req.query.machineId || '').trim() || undefined;
    let deviceId = requested;
    if (req.auth) {
      const scope = resolveDeviceFilter(req.auth, requested);
      if (scope.deviceId && typeof scope.deviceId === 'string') deviceId = scope.deviceId;
    }
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 100;
    const skip = req.query.skip ? parseInt(String(req.query.skip), 10) : 0;
    const from = req.query.from || undefined;
    const to = req.query.to || undefined;
    const result = await GpsLocation.list({ deviceId, limit, skip, from, to });
    if (req.auth && !requested && result.rows) {
      result.rows = result.rows.filter((r) =>
        filterDeviceIds(req.auth, [r.deviceId || r.machineId]).length > 0,
      );
    }
    return res.json({
      success: true,
      data: result.rows,
      total: result.total,
      limit: result.limit,
      skip: result.skip,
    });
  } catch (error) {
    console.error('GET /api/gps:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/devices', async (req, res) => {
  try {
    let ids = await GpsLocation.distinctDeviceIds();
    if (req.auth) ids = filterDeviceIds(req.auth, ids);
    ids.sort();
    return res.json({ success: true, data: ids });
  } catch (error) {
    console.error('GET /api/gps/devices:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/latest/:deviceId', async (req, res) => {
  try {
    if (req.auth) assertMachineAllowed(req.auth, req.params.deviceId);
    const row = await GpsLocation.findLatest(req.params.deviceId);
    if (!row) {
      return res.status(404).json({ success: false, message: 'No GPS for this device' });
    }
    return res.json({ success: true, data: row });
  } catch (error) {
    console.error('GET /api/gps/latest:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
