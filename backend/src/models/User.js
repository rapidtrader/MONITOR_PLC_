const AUTH_TABLES = [
  { collection: 'superadmin', role: 'superadmin' },
  { collection: 'admin', role: 'admin' },
  { collection: 'users', role: 'user' },
];

const { defaultModulesForRole, modulesForAccount, normalizeModuleList } = require('../constants/appModules');
const {
  machinesForAccount,
  normalizeMachineIdList,
  camerasForAccount,
  normalizeAllowedCamerasMap,
} = require('../constants/machineAccess');
const { parseUserContact } = require('../constants/userContact');

const normalizeUsername = (username) => String(username || '').trim().toLowerCase();

class User {
  static tables = AUTH_TABLES;

  static tableForRole(role) {
    return AUTH_TABLES.find((t) => t.role === role)?.collection || null;
  }

  static serialize(row) {
    if (!row) return null;
    const role = row.role || 'user';
    return {
      id: String(row._id),
      username: row.username,
      role,
      isActive: row.is_active !== false,
      lastLogin: row.last_login || null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      allowedModules: modulesForAccount(role, row.allowedModules),
      allowedMachineIds: machinesForAccount(role, row.allowedMachineIds) ?? [],
      allowedCameras: camerasForAccount(role, row.allowedCameras) ?? {},
      createdBy: row.created_by || null,
      email: role === 'user' || role === 'admin' ? row.email || null : undefined,
      phone: role === 'user' || role === 'admin' ? row.phone || null : undefined,
    };
  }

  static async create(
    {
      username,
      passwordHash,
      allowedModules: modulesOverride,
      allowedMachineIds: machinesOverride,
      allowedCameras: camerasOverride,
      createdBy,
      email,
      phone,
    },
    tableName = 'superadmin',
  ) {
    const db = require('../mongodb').getDatabase();
    if (tableName === 'superadmin') {
      const n = await User.countInTable('superadmin');
      if (n >= 1) {
        const err = new Error('Superadmin already exists');
        err.status = 403;
        throw err;
      }
    }
    const now = new Date();
    const role = AUTH_TABLES.find((t) => t.collection === tableName)?.role || 'superadmin';
    const user = {
      username: normalizeUsername(username),
      password_hash: passwordHash,
      is_active: true,
      created_at: now,
      updated_at: now,
      last_login: null,
    };
    if (tableName === 'admin' || tableName === 'users') {
      user.allowedModules =
        modulesOverride !== undefined && modulesOverride !== null
          ? normalizeModuleList(modulesOverride, role)
          : defaultModulesForRole(role);
      user.allowedMachineIds =
        machinesOverride !== undefined && machinesOverride !== null
          ? normalizeMachineIdList(machinesOverride)
          : [];
      if (camerasOverride !== undefined && camerasOverride !== null) {
        user.allowedCameras = normalizeAllowedCamerasMap(camerasOverride);
      }
      const creator = String(createdBy || '').trim().toLowerCase();
      user.created_by = creator || null;
    }
    if (tableName === 'users' || tableName === 'admin') {
      user.email = email == null || email === '' ? null : String(email);
      user.phone = phone == null || phone === '' ? null : String(phone);
    }
    const result = await db.collection(tableName).insertOne(user);
    return { ...user, _id: result.insertedId, role };
  }

  static async createStaff({ username, passwordHash, role, modules, machineIds, allowedCameras, createdBy, email, phone }) {
    const normalized = normalizeUsername(username);
    if (!normalized) {
      const err = new Error('Username is required');
      err.status = 400;
      throw err;
    }
    if (normalized.length < 3) {
      const err = new Error('Username must be at least 3 characters');
      err.status = 400;
      throw err;
    }
    if (!passwordHash) {
      const err = new Error('Password is required');
      err.status = 400;
      throw err;
    }
    const table = User.tableForRole(role);
    if (!table || table === 'superadmin') {
      const err = new Error('Invalid role');
      err.status = 400;
      throw err;
    }
    const existing = await User.findByUsername(normalized);
    if (existing) {
      const err = new Error('Username already exists');
      err.status = 409;
      throw err;
    }
    let contact = { email: null, phone: null };
    if (role === 'user' || role === 'admin') {
      contact = parseUserContact({ email, phone }, { phoneRequired: true });
    }
    return User.create(
      {
        username: normalized,
        passwordHash,
        allowedModules: modules,
        allowedMachineIds: machineIds !== undefined ? normalizeMachineIdList(machineIds) : undefined,
        allowedCameras: allowedCameras !== undefined ? normalizeAllowedCamerasMap(allowedCameras) : undefined,
        createdBy,
        email: contact.email,
        phone: contact.phone,
      },
      table,
    );
  }

  static async findByUsername(username) {
    const db = require('../mongodb').getDatabase();
    const u = normalizeUsername(username);
    for (const { collection, role } of AUTH_TABLES) {
      const row = await db.collection(collection).findOne({ username: u });
      if (row) return { ...row, role };
    }
    return null;
  }

  /** @param {string} id — row id (e.g. 001). @param {string} [roleHint] — disambiguate per-table ids */
  static async findById(id, roleHint = null) {
    const db = require('../mongodb').getDatabase();
    const { ObjectId } = require('../mongodb');
    let oid;
    try {
      oid = new ObjectId(id);
    } catch {
      return null;
    }
    const roleFilter = roleHint ? String(roleHint).trim().toLowerCase() : '';
    const tables = roleFilter
      ? AUTH_TABLES.filter((t) => t.role === roleFilter)
      : AUTH_TABLES;
    if (roleFilter && !tables.length) return null;
    for (const { collection, role } of tables) {
      const row = await db.collection(collection).findOne({ _id: oid });
      if (row) return { ...row, role };
    }
    return null;
  }

  static async updateLastLogin(username) {
    const db = require('../mongodb').getDatabase();
    const found = await User.findByUsername(username);
    if (!found) return null;
    const table = AUTH_TABLES.find((t) => t.role === found.role)?.collection || 'superadmin';
    return db.collection(table).updateOne(
      { username: normalizeUsername(username) },
      { $set: { last_login: new Date(), updated_at: new Date() } },
    );
  }

  static async countInTable(collection) {
    const db = require('../mongodb').getDatabase();
    return db.collection(collection).countDocuments({});
  }

  static async countUsers() {
    let total = 0;
    for (const { collection } of AUTH_TABLES) {
      total += await User.countInTable(collection);
    }
    return total;
  }

  static async listAccounts({ viewerRole, viewerModules }) {
    const { canManageAdmins, canManageUsers } = require('../constants/accountAccess');
    const auth = { role: viewerRole, allowedModules: viewerModules };
    const seeSuperadmin = viewerRole === 'superadmin';
    const seeAdmins = canManageAdmins(auth);
    const seeUsers = canManageUsers(auth);

    const db = require('../mongodb').getDatabase();
    const out = [];
    for (const { collection, role } of AUTH_TABLES) {
      if (role === 'superadmin' && !seeSuperadmin) continue;
      if (role === 'admin' && !seeAdmins) continue;
      if (role === 'user' && !seeUsers) continue;
      const rows = await db.collection(collection).find({}).sort({ created_at: 1 }).toArray();
      for (const row of rows) {
        out.push(User.serialize({ ...row, role }));
      }
    }
    return out;
  }

  static async setActive(id, role, isActive) {
    if (role === 'superadmin' && !isActive) {
      const n = await User.countInTable('superadmin');
      if (n <= 1) {
        const err = new Error('Cannot deactivate the only superadmin');
        err.status = 400;
        throw err;
      }
    }
    const table = User.tableForRole(role);
    if (!table) {
      const err = new Error('Invalid account');
      err.status = 400;
      throw err;
    }
    const db = require('../mongodb').getDatabase();
    const { ObjectId } = require('../mongodb');
    await db.collection(table).updateOne(
      { _id: new ObjectId(String(id)) },
      { $set: { is_active: Boolean(isActive), updated_at: new Date() } },
    );
    require('../middleware/enrichAuthModules').invalidateAuthModulesCache(id, role);
    return User.findById(id, role);
  }

  static async setAllowedModules(id, modules, role) {
    const target = await User.findById(id, role);
    if (!target) {
      const err = new Error('Account not found');
      err.status = 404;
      throw err;
    }
    if (target.role === 'superadmin') {
      const err = new Error('Superadmin always has full access');
      err.status = 400;
      throw err;
    }
    const accountRole = target.role;
    const table = User.tableForRole(accountRole);
    const list = normalizeModuleList(modules, accountRole);
    const db = require('../mongodb').getDatabase();
    const { ObjectId } = require('../mongodb');
    await db.collection(table).updateOne(
      { _id: new ObjectId(String(id)) },
      { $set: { allowedModules: list, updated_at: new Date() } },
    );
    require('../middleware/enrichAuthModules').invalidateAuthModulesCache(id, accountRole);
    return User.findById(id, accountRole);
  }

  static async setAllowedMachines(id, machineIds, role, allowedCameras) {
    const target = await User.findById(id, role);
    if (!target) {
      const err = new Error('Account not found');
      err.status = 404;
      throw err;
    }
    if (target.role === 'superadmin') {
      const err = new Error('Superadmin always has full fleet access');
      err.status = 400;
      throw err;
    }
    const accountRole = target.role;
    const table = User.tableForRole(accountRole);
    const list = normalizeMachineIdList(machineIds);
    const $set = { allowedMachineIds: list, updated_at: new Date() };
    if (allowedCameras !== undefined) {
      const rawMap = normalizeAllowedCamerasMap(allowedCameras);
      const scopedMap = {};
      for (const mid of list) {
        if (Object.prototype.hasOwnProperty.call(rawMap, mid)) {
          scopedMap[mid] = rawMap[mid];
        }
      }
      $set.allowedCameras = scopedMap;
    }
    const db = require('../mongodb').getDatabase();
    const { ObjectId } = require('../mongodb');
    await db.collection(table).updateOne(
      { _id: new ObjectId(String(id)) },
      { $set },
    );
    require('../middleware/enrichAuthModules').invalidateAuthModulesCache(id, accountRole);
    return User.findById(id, accountRole);
  }
}

module.exports = User;