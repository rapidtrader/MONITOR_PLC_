const express = require('express');
const SweepingPlanVsActual = require('../models/SweepingPlanVsActual');
const { scopedApiAuth } = require('../middleware/scopedApiAuth');
const { resolveMachineFilter, filterByMachineScope } = require('../constants/machineAccess');

const router = express.Router();
router.use(scopedApiAuth);

router.get('/machine/:machineId', async (req, res) => {
  try {
    const machineId = String(req.params.machineId || '').trim();
    if (req.auth) resolveMachineFilter(req.auth, machineId);
    const data = await SweepingPlanVsActual.reportForMachine({
      machineId,
      planDate: req.query.planDate || req.query.date,
      fromDate: req.query.fromDate || req.query.startDate,
      toDate: req.query.toDate || req.query.endDate,
    });
    return res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error('GET plan-vs-actual/machine:', error.message);
    return res.status(status).json({ success: false, message: error.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const requested = req.query.machineId;
    if (req.auth) resolveMachineFilter(req.auth, requested);
    const refresh =
      req.query.refresh === '1' ||
      req.query.refresh === 'true' ||
      req.query.recompute === '1';
    const data = await SweepingPlanVsActual.report({
      projectId: req.query.projectId,
      planDate: req.query.planDate || req.query.date,
      machineId: requested,
      refresh,
    });
    if (req.auth && Array.isArray(data?.machines)) {
      data.machines = filterByMachineScope(req.auth, data.machines);
    }
    return res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error('GET plan-vs-actual:', error.message);
    return res.status(status).json({ success: false, message: error.message });
  }
});

module.exports = router;