const User = require('../models/User');
const { modulesForAccount } = require('../constants/appModules');
const { machinesForAccount, camerasForAccount } = require('../constants/machineAccess');

const AUTH_CACHE_TTL_MS = 30_000;
const AUTH_CACHE_MAX = 500;
const _authCache = new Map();

function cacheKey(role, userId) {
  return `${String(role || '').toLowerCase()}:${String(userId || '')}`;
}

function invalidateAuthModulesCache(userId, role = null) {
  if (!userId) {
    _authCache.clear();
    return;
  }
  if (role) {
    _authCache.delete(cacheKey(role, userId));
    return;
  }
  for (const r of ['superadmin', 'admin', 'users', 'user']) {
    _authCache.delete(cacheKey(r, userId));
  }
}

/** JWT allowedModules / machines can be stale — use DB (with short TTL cache) when auth is present. */
async function enrichAuthModules(req, _res, next) {
  try {
    if (!req.auth?.userId) return next();
    const role = req.auth.role;
    const key = cacheKey(role, req.auth.userId);
    const now = Date.now();
    const cached = _authCache.get(key);
    if (cached && cached.expiresAt > now) {
      req.auth.allowedModules = cached.allowedModules;
      req.auth.allowedMachineIds = cached.allowedMachineIds;
      req.auth.allowedCameras = cached.allowedCameras;
      return next();
    }
    const user = await User.findById(req.auth.userId, role);
    if (user) {
      const allowedModules = modulesForAccount(role, user.allowedModules);
      const machines = machinesForAccount(role, user.allowedMachineIds);
      const allowedMachineIds = machines === null ? null : machines;
      const cams = camerasForAccount(role, user.allowedCameras);
      const allowedCameras = cams === null ? null : cams;
      req.auth.allowedModules = allowedModules;
      req.auth.allowedMachineIds = allowedMachineIds;
      req.auth.allowedCameras = allowedCameras;
      if (_authCache.size >= AUTH_CACHE_MAX) {
        const oldestKey = _authCache.keys().next().value;
        if (oldestKey !== undefined) _authCache.delete(oldestKey);
      }
      _authCache.set(key, {
        allowedModules,
        allowedMachineIds,
        allowedCameras,
        expiresAt: now + AUTH_CACHE_TTL_MS,
      });
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { enrichAuthModules, invalidateAuthModulesCache };