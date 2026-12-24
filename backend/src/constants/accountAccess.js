const MODULE_MANAGE_ADMINS = 'accounts-admins';
const MODULE_MANAGE_USERS = 'accounts-users';
const LEGACY_USERS_ROLES = 'users-roles';

function expandAccountModules(mods) {
  const list = Array.isArray(mods) ? mods : [];
  const out = new Set();
  for (const k of list) {
    const key = String(k).trim();
    if (key === LEGACY_USERS_ROLES) {
      out.add(MODULE_MANAGE_ADMINS);
      out.add(MODULE_MANAGE_USERS);
    } else if (key) out.add(key);
  }
  return [...out];
}

function canManageAdmins(auth) {
  if (!auth) return false;
  if (auth.role === 'superadmin') return true;
  return expandAccountModules(auth.allowedModules).includes(MODULE_MANAGE_ADMINS);
}

function canManageUsers(auth) {
  if (!auth) return false;
  if (auth.role === 'superadmin') return true;
  return expandAccountModules(auth.allowedModules).includes(MODULE_MANAGE_USERS);
}

function canAccessAccounts(auth) {
  return canManageAdmins(auth) || canManageUsers(auth);
}

module.exports = {
  MODULE_MANAGE_ADMINS,
  MODULE_MANAGE_USERS,
  LEGACY_USERS_ROLES,
  expandAccountModules,
  canManageAdmins,
  canManageUsers,
  canAccessAccounts,
};