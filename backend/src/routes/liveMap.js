const express = require('express');
const LiveMapFleet = require('../models/LiveMapFleet');
const { scopedApiAuth } = require('../middleware/scopedApiAuth');
const { filterByMachineScope } = require('../constants/machineAccess');

const router = express.Router();
router.use(scopedApiAuth);

router.get('/fleet', async (req, res) => {
  try {
    const data = await LiveMapFleet.getFleet();
    if (req.auth && Array.isArray(data?.vehicles)) {
      data.vehicles = filterByMachineScope(req.auth, data.vehicles, (v) => v.machineId || v.deviceId);
    }
    return res.json({ success: true, data });
  } catch (error) {
    console.error('GET /api/live-map/fleet:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;