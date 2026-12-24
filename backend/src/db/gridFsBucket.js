const fs = require('fs');
const path = require('path');
const { PassThrough } = require('stream');
const { ObjectId } = require('./objectId');
const { getPool } = require('./mysqlPool');
const { allocateNextId } = require('./sequentialId');

const storageRoot = () =>
  process.env.MEDIA_STORAGE_DIR || path.join(__dirname, '../../data/media');

class GridFSBucket {
  constructor(_db, { bucketName }) {
    this.bucketName = bucketName;
    this.dir = path.join(storageRoot(), bucketName);
    fs.mkdirSync(this.dir, { recursive: true });
  }

  filePath(id) {
    return path.join(this.dir, `${String(id)}.bin`);
  }

  async registerMeta(id, filename, contentType, sizeBytes) {
    const pool = getPool();
    await pool.execute(
      `INSERT INTO media_files (id, bucket_name, filename, content_type, size_bytes, storage_path)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE filename=VALUES(filename), content_type=VALUES(content_type),
       size_bytes=VALUES(size_bytes), storage_path=VALUES(storage_path)`,
      [String(id), this.bucketName, filename, contentType || '', sizeBytes || 0, this.filePath(id)]
    );
  }

  async openUploadStream(filename, options = {}) {
    const pool = getPool();
    const idStr = await allocateNextId(pool, 'media_files');
    const id = new ObjectId(idStr);
    return this._openUploadStreamWithId(id, filename, options);
  }

  openUploadStreamWithId(id, filename, options = {}) {
    const oid = id instanceof ObjectId ? id : new ObjectId(id);
    return this._openUploadStreamWithId(oid, filename, options);
  }

  _openUploadStreamWithId(id, filename, options = {}) {
    const filePath = this.filePath(id);
    const contentType = options.contentType || 'application/octet-stream';
    const bucket = this;
    const writeStream = fs.createWriteStream(filePath);
    let sizeBytes = 0;

    const wrapper = new PassThrough();
    wrapper.pipe(writeStream);

    const uploadStream = wrapper;
    uploadStream.id = id;

    wrapper.on('data', (chunk) => {
      sizeBytes += chunk.length;
    });

    const finishMeta = () =>
      bucket.registerMeta(id, filename, contentType, sizeBytes).catch(() => {});

    writeStream.on('finish', finishMeta);
    uploadStream.on('finish', finishMeta);

    return uploadStream;
  }

  openDownloadStream(id, options = {}) {
    const filePath = this.filePath(id);
    const opts = {};
    if (options && Number.isFinite(options.start)) {
      opts.start = options.start;
      if (Number.isFinite(options.end)) {
        opts.end = Math.max(options.start, options.end - 1);
      }
    }
    return fs.createReadStream(filePath, opts);
  }

  async delete(id) {
    const filePath = this.filePath(id);
    try {
      fs.unlinkSync(filePath);
    } catch {
      /* ignore */
    }
    const pool = getPool();
    await pool.execute('DELETE FROM media_files WHERE id = ? AND bucket_name = ?', [
      String(id),
      this.bucketName,
    ]);
  }

  find(query = {}) {
    const bucket = this;
    const id = query._id;
    const state = { limitN: null };

    const cursor = {
      limit(n) {
        state.limitN = n;
        return cursor;
      },
      async toArray() {
        if (id == null) return [];
        const filePath = bucket.filePath(id);
        let size = 0;
        try {
          size = fs.statSync(filePath).size;
        } catch {
          return [];
        }
        const pool = getPool();
        const [rows] = await pool.execute(
          'SELECT content_type FROM media_files WHERE id = ? AND bucket_name = ? LIMIT 1',
          [String(id), bucket.bucketName]
        );
        const contentType = rows[0]?.content_type || 'application/octet-stream';
        return [
          {
            _id: id instanceof ObjectId ? id : new ObjectId(String(id)),
            length: size,
            chunkSize: size,
            contentType,
          },
        ];
      },
      async next() {
        const arr = await cursor.toArray();
        return arr[0] || null;
      },
    };
    return cursor;
  }
}

module.exports = { GridFSBucket };