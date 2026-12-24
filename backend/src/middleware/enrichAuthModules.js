const User = require('../models/User');
const { modulesForAccount } = require('../constants/appModules');
const { machinesForAccount } = require('../constants/machineAccess');

/** JWT allowedModules / machines can be stale — use DB when auth is present. */
async function enrichAuthModules(req, _res, next) {
  try {
    if (!req.auth?.userId) return next();
    const role = req.auth.role;
    const user = await User.findById(req.auth.userId, role);
    if (user) {
      req.auth.allowedModules = modulesForAccount(role, user.allowedModules);
      const machines = machinesForAccount(role, user.allowedMachineIds);
      req.auth.allowedMachineIds = machines === null ? null : machines;
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { enrichAuthModules };