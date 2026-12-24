const express = require('express');
const SweeperMonitoring = require('../models/SweeperMonitoring');
const { scopedApiAuth } = require('../middleware/scopedApiAuth');
const { resolveMachineFilter, filterByMachineScope } = require('../constants/machineAccess');

const router = express.Router();
router.use(scopedApiAuth);

router.get('/report', async (req, res) => {
  try {
    const requested = req.query.machineId || req.query.sweeperId;
    if (req.auth) resolveMachineFilter(req.auth, requested);
    const data = await SweeperMonitoring.report({
      from: req.query.from,
      to: req.query.to,
      category: req.query.category,
      machineId: requested,
    });
    if (req.auth && Array.isArray(data?.rows)) {
      data.rows = filterByMachineScope(req.auth, data.rows);
    }
    if (req.auth && Array.isArray(data?.machines)) {
      data.machines = filterByMachineScope(req.auth, data.machines);
    }
    return res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error('GET sweeper-monitoring:', error.message);
    return res.status(status).json({ success: false, message: error.message });
  }
});

module.exports = router;