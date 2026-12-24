/**
 * MySQL backend with Mongo-shaped API (legacy module name: mongodb.js).
 */
const path = require('path');

if (!process.env.DB_HOST) {
  require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
}

const { ObjectId, toObjectId } = require('./db/objectId');
const { testConnection: pingMysql, closeDatabase, mysqlConfig } = require('./db/mysqlPool');
const { initializeSchema } = require('./db/schema');
const { DatabaseAdapter } = require('./db/collectionAdapter');
const { GridFSBucket } = require('./db/gridFsBucket');

let db;

const testConnection = async () => pingMysql();

const initializeDatabase = async () => {
  await initializeSchema();
  db = new DatabaseAdapter();
  console.log('MySQL initialized successfully');
  return db;
};

const getDatabase = () => {
  if (!db) {
    throw new Error('Database not initialized. Call initializeDatabase() first.');
  }
  return db;
};

const mongoHostForLog = () => `${mysqlConfig.host}/${mysqlConfig.database}`;

module.exports = {
  testConnection,
  initializeDatabase,
  getDatabase,
  closeDatabase,
  toObjectId,
  ObjectId,
  GridFSBucket,
  mongoHostForLog,
};