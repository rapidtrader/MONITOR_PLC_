const path = require('path');
const mysql = require('mysql2/promise');

if (!process.env.DB_HOST) {
  require('dotenv').config({ path: path.join(__dirname, '../../.env'), quiet: true });
}

const mysqlConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'plc_data',
  waitForConnections: true,
  connectionLimit: 20,
  idleTimeout: 60000,
  connectTimeout: 5000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  timezone: 'Z',
  dateStrings: false,
};

let pool;

const getPool = () => {
  if (!pool) {
    pool = mysql.createPool(mysqlConfig);
  }
  return pool;
};

const testConnection = async () => {
  const p = getPool();
  const host = mysqlConfig.host;
  const db = mysqlConfig.database;
  console.log(`[db] Connecting to MySQL (${host}) database=${db}…`);
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      if (attempt > 1) {
        console.log(`[db] MySQL retry ${attempt}/3…`);
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
      const conn = await p.getConnection();
      await conn.ping();
      conn.release();
      console.log('MySQL connected successfully');
      return true;
    } catch (error) {
      if (attempt === 3) {
        console.error(
          '[db] Fix: start MySQL/phpMyAdmin, create database, set DB_HOST/DB_USER/DB_PASS/DB_NAME in .env'
        );
        throw error;
      }
      console.error(`[db] MySQL attempt ${attempt}/3 failed (${host}):`, error.message);
    }
  }
  return false;
};

const closeDatabase = async () => {
  if (pool) {
    await pool.end();
    pool = undefined;
    console.log('MySQL connection closed');
  }
};

const toMysqlDate = (value) => {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 23).replace('T', ' ');
};

const parseJsonColumn = (val) => {
  if (val == null) return null;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
};

module.exports = {
  mysqlConfig,
  getPool,
  testConnection,
  closeDatabase,
  toMysqlDate,
  parseJsonColumn,
};