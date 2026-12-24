const crypto = require('crypto');
const { isNumericId } = require('./sequentialId');

function isValidHex24(s) {
  return typeof s === 'string' && /^[a-f0-9]{24}$/i.test(s);
}

/** Legacy Mongo-style 24 hex chars (migrate scripts / old rows only). */
function generateObjectIdHex() {
  const time = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0');
  const rand = crypto.randomBytes(8).toString('hex');
  return (time + rand).slice(0, 24);
}

function isOpaqueStringId(s) {
  return (
    typeof s === 'string' &&
    s.length > 0 &&
    s.length <= 128 &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(s)
  );
}

function normalizeId(input) {
  const raw = String(input ?? '').trim();
  if (!raw) {
    throw new Error(`Invalid id: ${input}`);
  }
  if (isNumericId(raw)) {
    return raw;
  }
  if (isValidHex24(raw)) {
    return raw.toLowerCase();
  }
  if (isOpaqueStringId(raw)) {
    return raw;
  }
  throw new Error(`Invalid id: ${input}`);
}

class ObjectId {
  constructor(id) {
    if (id instanceof ObjectId) {
      this.hex = id.hex;
      return;
    }
    if (id == null) {
      throw new Error('ObjectId requires an explicit id (use allocateNextId for new rows)');
    }
    this.hex = normalizeId(id);
  }

  toString() {
    return this.hex;
  }

  toJSON() {
    return this.hex;
  }

  equals(other) {
    return String(other) === this.hex;
  }
}

const toObjectId = (id) => {
  if (id instanceof ObjectId) return id;
  if (id == null) {
    throw new Error('toObjectId: id is required');
  }
  return new ObjectId(id);
};

module.exports = {
  ObjectId,
  toObjectId,
  isValidHex24,
  isOpaqueStringId,
  generateObjectIdHex,
  normalizeId,
};