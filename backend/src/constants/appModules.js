/** App pages — shown when assigning modules to operators (users). */
const APP_MODULES = [
  { key: 'monitor', label: 'Monitor PLC' },
  { key: 'machine-info', label: 'Machine Info' },
  { key: 'reports', label: 'Reports' },
  { key: 'camera-videos', label: 'Camera Videos' },
  { key: 'saved-videos', label: 'Saved Videos' },
  { key: 'saved-images', label: 'Saved Images' },
  { key: 'gps', label: 'GPS Tracking' },
  { key: 'live-map', label: 'Live Map' },
  { key: 'sweeper-monitoring', label: 'Sweeper Monitoring' },
  { key: 'vehicle-history', label: 'Vehicle History' },
  { key: 'sweeping-project', label: 'Sweeping · Project', group: 'sweeping-mgmt' },
  { key: 'sweeping-machines', label: 'Sweeping · Machines', group: 'sweeping-mgmt' },
  { key: 'sweeping-roads', label: 'Sweeping · Roads', group: 'sweeping-mgmt' },
  { key: 'sweeping-daily-plan', label: 'Sweeping · Daily Plan', group: 'sweeping-mgmt' },
  { key: 'sweeping-machine-tracking', label: 'Sweeping · Machine Tracking', group: 'sweeping-mgmt' },
  { key: 'sweeping-plan-vs-actual', label: 'Sweeping · Plan vs Actual', group: 'sweeping-mgmt' },
];

/** Assignable only on admin accounts — not shown on user module picker. */
const ADMIN_ACCOUNT_MODULES = [{ key: 'accounts-users', label: 'Users (/app/users)' }];

/** /app/admin access — not in module checkboxes; superadmin only (or legacy DB rows). */
const HIDDEN_ACCOUNT_MODULE_KEYS = ['accounts-admins'];

const { LEGACY_USERS_ROLES, expandAccountModules } = require('./accountAccess');

const ACCOUNT_PAGE_KEYS = [...ADMIN_ACCOUNT_MODULES.map((m) => m.key), ...HIDDEN_ACCOUNT_MODULE_KEYS];

const ALL_MODULE_KEYS = [...APP_MODULES.map((m) => m.key), ...ACCOUNT_PAGE_KEYS];

function expandLegacyModuleKeys(list) {
  return expandAccountModules(list).filter((k) => ALL_MODULE_KEYS.includes(k));
}

const DEFAULT_ADMIN_MODULES = ALL_MODULE_KEYS.filter(
  (k) => k !== 'accounts-admins' && k !== 'accounts-users',
);

const DEFAULT_USER_MODULES = [
  'monitor',
  'machine-info',
  'reports',
  'gps',
  'live-map',
  'sweeper-monitoring',
  'vehicle-history',
  'sweeping-project',
  'sweeping-daily-plan',
  'sweeping-plan-vs-actual',
];

function defaultModulesForRole(role) {
  if (role === 'admin') return [...DEFAULT_ADMIN_MODULES];
  if (role === 'user') return [...DEFAULT_USER_MODULES];
  return [...ALL_MODULE_KEYS];
}

function normalizeModuleList(raw, role) {
  if (!Array.isArray(raw)) {
    return defaultModulesForRole(role);
  }
  const set = new Set(ALL_MODULE_KEYS);
  const out = expandLegacyModuleKeys(
    raw.map((k) => String(k).trim()).filter((k) => set.has(k) || k === LEGACY_USERS_ROLES),
  ).filter((k) => set.has(k));
  return out.length ? [...new Set(out)] : defaultModulesForRole(role);
}

/** @param {string[]|undefined} stored — undefined when DB column is NULL (never customized). */
function modulesForAccount(role, stored) {
  if (role === 'superadmin') return [...ALL_MODULE_KEYS];
  if (stored === undefined) return defaultModulesForRole(role);
  return normalizeModuleList(stored, role);
}

module.exports = {
  APP_MODULES,
  ADMIN_ACCOUNT_MODULES,
  ACCOUNT_PAGE_KEYS,
  ALL_MODULE_KEYS,
  DEFAULT_ADMIN_MODULES,
  DEFAULT_USER_MODULES,
  defaultModulesForRole,
  normalizeModuleList,
  modulesForAccount,
};