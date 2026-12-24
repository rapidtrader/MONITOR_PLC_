export const MODULE_MANAGE_ADMINS = 'accounts-admins';
export const MODULE_MANAGE_USERS = 'accounts-users';
const LEGACY_USERS_ROLES = 'users-roles';

export function expandAccountModules(mods) {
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

export function canManageAdmins(role, allowedModules) {
  if (role === 'superadmin') return true;
  return expandAccountModules(allowedModules).includes(MODULE_MANAGE_ADMINS);
}

export function canManageUsers(role, allowedModules) {
  if (role === 'superadmin') return true;
  return expandAccountModules(allowedModules).includes(MODULE_MANAGE_USERS);
}

export function canAccessAccounts(role, allowedModules) {
  return canManageAdmins(role, allowedModules) || canManageUsers(role, allowedModules);
}