const SweepingMachine = require('../models/SweepingMachine');
const {
  hasUnrestrictedMachines,
  machineScope,
  normalizeMachineIdList,
} = require('./machineAccess');

let fleetIdCache = { at: 0, ids: new Set() };
const FLEET_CACHE_MS = 30_000;

async function allFleetMachineIds() {
  const now = Date.now();
  if (now - fleetIdCache.at < FLEET_CACHE_MS && fleetIdCache.ids.size) {
    return new Set(fleetIdCache.ids);
  }
  const col = require('../mongodb').getDatabase().collection('sweeping_machines');
  const rows = await col.find({}).project({ machineId: 1 }).toArray();
  const ids = new Set();
  for (const r of rows) {
    const id = String(r.machineId || '').trim();
    if (id) ids.add(id);
  }
  fleetIdCache = { at: now, ids };
  return ids;
}

async function assignableMachineSet(auth) {
  if (hasUnrestrictedMachines(auth)) return allFleetMachineIds();
  return machineScope(auth).ids;
}

async function listMachineAssignCatalog(auth) {
  const allowed = await assignableMachineSet(auth);
  const result = await SweepingMachine.list({ limit: 500, page: 1, status: 'all' });
  return result.rows
    .filter((r) => allowed.has(r.machineId))
    .map((r) => ({
      machineId: r.machineId,
      label: `${r.machineId} — ${r.machineName || r.machineId}`,
      machineName: r.machineName,
      vehicleNumber: r.vehicleNumber,
      status: r.status,
    }));
}

async function validateMachinesSubset(machineIds, auth) {
  const normalized = normalizeMachineIdList(machineIds);
  const allowed = await assignableMachineSet(auth);
  const fleet = await allFleetMachineIds();
  for (const m of normalized) {
    if (!fleet.has(m)) {
      const err = new Error(`Unknown machine: ${m}`);
      err.status = 400;
      throw err;
    }
    if (!allowed.has(m)) {
      const err = new Error(`Machine not assignable: ${m}`);
      err.status = 403;
      throw err;
    }
  }
  return normalized;
}

module.exports = {
  listMachineAssignCatalog,
  validateMachinesSubset,
  assignableMachineSet,
};