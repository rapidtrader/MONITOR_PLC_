const { ALL_MODULE_KEYS, normalizeModuleList } = require('./appModules');

function assignableModuleSet(auth) {
  if (!auth) return new Set();
  if (auth.role === 'superadmin') return new Set(ALL_MODULE_KEYS);
  const mods = Array.isArray(auth.allowedModules) ? auth.allowedModules : [];
  return new Set(mods.filter((k) => ALL_MODULE_KEYS.includes(k)));
}

function validateModulesSubset(modules, auth, targetRole) {
  if (!Array.isArray(modules)) {
    const err = new Error('modules array is required');
    err.status = 400;
    throw err;
  }
  const allowed = assignableModuleSet(auth);
  const normalized = normalizeModuleList(modules, targetRole);
  const { ACCOUNT_PAGE_KEYS } = require('./appModules');
  const adminOnlyKeys = new Set(ACCOUNT_PAGE_KEYS);
  for (const m of normalized) {
    if (!allowed.has(m)) {
      const err = new Error(`You cannot assign module: ${m}`);
      err.status = 403;
      throw err;
    }
    if (targetRole === 'user' && adminOnlyKeys.has(m)) {
      const err = new Error('Account management pages cannot be assigned to user accounts');
      err.status = 403;
      throw err;
    }
    if (m === 'accounts-admins') {
      const err = new Error('Admin page module is not assignable from this screen');
      err.status = 403;
      throw err;
    }
  }
  return normalized;
}

module.exports = { assignableModuleSet, validateModulesSubset };