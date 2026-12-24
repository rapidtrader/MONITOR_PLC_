const { verifyToken } = require('../services/authService');

function bearerToken(req) {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

function requireAuth(req, res, next) {
  const token = bearerToken(req);
  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
  req.auth = {
    userId: payload.userId,
    username: payload.username,
    role: String(payload.role || 'user').trim().toLowerCase() || 'user',
    allowedModules: Array.isArray(payload.allowedModules) ? payload.allowedModules : [],
  };
  return next();
}

function requireRoles(...allowed) {
  const set = new Set(allowed);
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }
    if (!set.has(req.auth.role)) {
      return res.status(403).json({ success: false, message: 'Insufficient permissions' });
    }
    return next();
  };
}

/** Sets req.auth when Bearer token is valid; does not reject anonymous requests. */
function optionalAuth(req, _res, next) {
  const token = bearerToken(req);
  if (!token) return next();
  const payload = verifyToken(token);
  if (!payload) return next();
  req.auth = {
    userId: payload.userId,
    username: payload.username,
    role: String(payload.role || 'user').trim().toLowerCase() || 'user',
    allowedModules: Array.isArray(payload.allowedModules) ? payload.allowedModules : [],
    allowedMachineIds: Array.isArray(payload.allowedMachineIds) ? payload.allowedMachineIds : [],
  };
  return next();
}

module.exports = { requireAuth, requireRoles, bearerToken, optionalAuth };