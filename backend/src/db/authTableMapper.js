const { toMysqlDate, parseJsonColumn } = require('./mysqlPool');
const { ObjectId } = require('./objectId');

const asObjectId = (hex) => (hex ? new ObjectId(hex) : null);

/** Shared mapper for superadmin / admin / users tables. */
function makeAuthTableMapper(tableName, { withModules = false, withContact = false } = {}) {
  return {
    tableName,
    fromRow(row) {
      if (!row) return null;
      const doc = {
        _id: asObjectId(row.id),
        username: row.username,
        password_hash: row.password_hash,
        is_active: Boolean(row.is_active),
        last_login: row.last_login,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
      if (withModules) {
        doc.allowedModules =
          row.allowed_modules == null ? undefined : parseJsonColumn(row.allowed_modules) || [];
        doc.allowedMachineIds =
          row.allowed_machine_ids == null
            ? undefined
            : parseJsonColumn(row.allowed_machine_ids) || [];
        doc.allowedCameras =
          row.allowed_cameras == null
            ? undefined
            : parseJsonColumn(row.allowed_cameras) || {};
        doc.created_by = row.created_by == null ? null : String(row.created_by);
      }
      if (withContact) {
        doc.email = row.email == null ? null : String(row.email);
        doc.phone = row.phone == null ? null : String(row.phone);
      }
      return doc;
    },
    updateSet($set) {
      const fields = [];
      const params = [];
      if ($set.password_hash !== undefined) {
        fields.push('password_hash = ?');
        params.push($set.password_hash);
      }
      if ($set.is_active !== undefined) {
        fields.push('is_active = ?');
        params.push($set.is_active ? 1 : 0);
      }
      if (withModules && $set.allowedModules !== undefined) {
        fields.push('allowed_modules = ?');
        params.push(JSON.stringify($set.allowedModules || []));
      }
      if (withModules && $set.allowedMachineIds !== undefined) {
        fields.push('allowed_machine_ids = ?');
        params.push(JSON.stringify($set.allowedMachineIds || []));
      }
      if (withModules && $set.allowedCameras !== undefined) {
        fields.push('allowed_cameras = ?');
        params.push($set.allowedCameras == null ? null : JSON.stringify($set.allowedCameras));
      }
      if ($set.last_login !== undefined) {
        fields.push('last_login = ?');
        params.push(toMysqlDate($set.last_login));
      }
      if ($set.updated_at !== undefined) {
        fields.push('updated_at = ?');
        params.push(toMysqlDate($set.updated_at));
      }
      return { fields, params };
    },
    insertSql(doc, id) {
      const now = doc.created_at || new Date();
      if (withModules) {
        if (withContact) {
          return {
            sql: `INSERT INTO \`${tableName}\` (id, username, password_hash, is_active, allowed_modules, allowed_machine_ids, created_by, email, phone, last_login, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            params: [
              id,
              doc.username,
              doc.password_hash,
              doc.is_active !== false ? 1 : 0,
              JSON.stringify(doc.allowedModules || []),
              JSON.stringify(doc.allowedMachineIds || []),
              doc.created_by == null || doc.created_by === '' ? null : String(doc.created_by),
              doc.email == null || doc.email === '' ? null : String(doc.email),
              doc.phone == null || doc.phone === '' ? null : String(doc.phone),
              toMysqlDate(doc.last_login),
              toMysqlDate(now),
              toMysqlDate(doc.updated_at || now),
            ],
          };
        }
        return {
          sql: `INSERT INTO \`${tableName}\` (id, username, password_hash, is_active, allowed_modules, allowed_machine_ids, created_by, last_login, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [
            id,
            doc.username,
            doc.password_hash,
            doc.is_active !== false ? 1 : 0,
            JSON.stringify(doc.allowedModules || []),
            JSON.stringify(doc.allowedMachineIds || []),
            doc.created_by == null || doc.created_by === '' ? null : String(doc.created_by),
            toMysqlDate(doc.last_login),
            toMysqlDate(now),
            toMysqlDate(doc.updated_at || now),
          ],
        };
      }
      return {
        sql: `INSERT INTO \`${tableName}\` (id, username, password_hash, is_active, last_login, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [
          id,
          doc.username,
          doc.password_hash,
          doc.is_active !== false ? 1 : 0,
          toMysqlDate(doc.last_login),
          toMysqlDate(now),
          toMysqlDate(doc.updated_at || now),
        ],
      };
    },
  };
}

module.exports = { makeAuthTableMapper, parseJsonColumn, asObjectId, toMysqlDate };