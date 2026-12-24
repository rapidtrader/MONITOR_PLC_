/** Machine fleet scope for admin / user accounts (superadmin = all). */

const normalizeMachineIdList = (raw) => {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const id = String(item || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
};

const machinesForAccount = (role, stored) => {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'superadmin') return null;
  return normalizeMachineIdList(stored);
};

const hasUnrestrictedMachines = (auth) => String(auth?.role || '').trim().toLowerCase() === 'superadmin';

const machineScope = (auth) => {
  if (!auth || hasUnrestrictedMachines(auth)) return { mode: 'all' };
  const ids = normalizeMachineIdList(auth.allowedMachineIds);
  return { mode: 'list', ids: new Set(ids) };
};

const isMachineAllowed = (auth, machineId) => {
  const mid = String(machineId || '').trim();
  if (!mid) return false;
  const scope = machineScope(auth);
  if (scope.mode === 'all') return true;
  return scope.ids.has(mid);
};

const assertMachineAllowed = (auth, machineId) => {
  const mid = String(machineId || '').trim();
  if (!mid) return;
  if (!isMachineAllowed(auth, mid)) {
    const err = new Error('Machine not assigned to your account');
    err.status = 403;
    throw err;
  }
};

const filterByMachineScope = (auth, rows, getMachineId = (r) => r.machineId) => {
  const scope = machineScope(auth);
  if (scope.mode === 'all') return rows;
  return rows.filter((r) => scope.ids.has(String(getMachineId(r) || '').trim()));
};

const mongoMachineIdIn = (auth) => {
  const scope = machineScope(auth);
  if (scope.mode === 'all') return null;
  const ids = [...scope.ids];
  if (!ids.length) return ['__no_machines_assigned__'];
  return ids;
};

/** For list APIs: optional single machineId query + auth scope. */
const resolveMachineFilter = (auth, requestedMachineId) => {
  const req = String(requestedMachineId || '').trim();
  const scope = machineScope(auth);
  if (scope.mode === 'all') {
    return req ? { machineId: req } : {};
  }
  if (req) {
    if (!scope.ids.has(req)) {
      const err = new Error('Machine not assigned to your account');
      err.status = 403;
      throw err;
    }
    return { machineId: req };
  }
  const ids = [...scope.ids];
  if (!ids.length) return { machineId: { $in: ['__no_machines_assigned__'] } };
  return { machineId: { $in: ids } };
};

const resolveDeviceFilter = (auth, requestedDeviceId) => {
  const req = String(requestedDeviceId || '').trim();
  const scope = machineScope(auth);
  if (scope.mode === 'all') {
    return req ? { deviceId: req } : {};
  }
  if (req) {
    if (!scope.ids.has(req)) {
      const err = new Error('Machine not assigned to your account');
      err.status = 403;
      throw err;
    }
    return { deviceId: req };
  }
  const ids = [...scope.ids];
  if (!ids.length) return { deviceId: { $in: ['__no_machines_assigned__'] } };
  return { deviceId: { $in: ids } };
};

const filterDeviceIds = (auth, ids) => {
  const scope = machineScope(auth);
  if (scope.mode === 'all') return ids;
  const allowed = scope.ids;
  return ids.filter((id) => allowed.has(String(id || '').trim()));
};

module.exports = {
  normalizeMachineIdList,
  machinesForAccount,
  hasUnrestrictedMachines,
  machineScope,
  isMachineAllowed,
  assertMachineAllowed,
  filterByMachineScope,
  mongoMachineIdIn,
  resolveMachineFilter,
  resolveDeviceFilter,
  filterDeviceIds,
};