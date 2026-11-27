// Tiny document store for plug-in modules (products, content calendar, ...).
// Same interface whether MONGODB_URI is set (MongoDB) or not (JSON file in server/data/<name>.json).
// Documents are plain objects with a string `id`. Filtering/sorting is done in JS by the module (fine for MVP sizes).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';

const clone = (x) => structuredClone(x);
const withId = (d) => ({ ...d, id: d.id ?? crypto.randomUUID() });

function fileCollection(file) {
  let docs = [];
  if (fs.existsSync(file)) { try { docs = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { docs = []; } }
  const persist = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(docs)); };
  return {
    async all() { return docs.map(clone); },
    async get(id) { const d = docs.find((x) => x.id === id); return d ? clone(d) : null; },
    async count() { return docs.length; },
    async insert(doc) { const d = withId(doc); docs.push(clone(d)); persist(); return clone(d); },
    async insertMany(list) { const ds = list.map(withId); docs.push(...ds.map(clone)); persist(); return ds.map(clone); },
    async save(doc) { const i = docs.findIndex((x) => x.id === doc.id); if (i < 0) return null; docs[i] = clone(doc); persist(); return clone(doc); },
    async remove(id) { const i = docs.findIndex((x) => x.id === id); if (i < 0) return false; docs.splice(i, 1); persist(); return true; },
  };
}

function mongoCollection(getDb, name) {
  const col = async () => (await getDb()).collection(name);
  const fromDoc = ({ _id, ...rest }) => ({ id: _id, ...rest });
  const toDoc = ({ id, ...rest }) => ({ _id: id, ...rest });
  return {
    async all() { return (await (await col()).find({}).toArray()).map(fromDoc); },
    async get(id) { const d = await (await col()).findOne({ _id: id }); return d ? fromDoc(d) : null; },
    async count() { return (await col()).countDocuments(); },
    async insert(doc) { const d = withId(doc); await (await col()).insertOne(toDoc(d)); return d; },
    async insertMany(list) { const ds = list.map(withId); if (ds.length) await (await col()).insertMany(ds.map(toDoc)); return ds; },
    async save(doc) { const r = await (await col()).replaceOne({ _id: doc.id }, toDoc(doc)); return r.matchedCount ? doc : null; },
    async remove(id) { return (await (await col()).deleteOne({ _id: id })).deletedCount > 0; },
  };
}

function pgCollection(pool, name) {
  return {
    async all() {
      const res = await pool.query('SELECT data FROM dawlx_collections WHERE col = $1', [name]);
      return res.rows.map((r) => r.data);
    },
    async get(id) {
      const res = await pool.query('SELECT data FROM dawlx_collections WHERE col = $1 AND id = $2', [name, id]);
      return res.rows[0]?.data ? clone(res.rows[0].data) : null;
    },
    async count() {
      const res = await pool.query('SELECT count(*)::int as c FROM dawlx_collections WHERE col = $1', [name]);
      return res.rows[0].c;
    },
    async insert(doc) {
      const d = withId(doc);
      await pool.query('INSERT INTO dawlx_collections (col, id, data) VALUES ($1, $2, $3) ON CONFLICT (col, id) DO UPDATE SET data = $3', [name, d.id, d]);
      return clone(d);
    },
    async insertMany(list) {
      const ds = list.map(withId);
      for (const d of ds) {
        await pool.query('INSERT INTO dawlx_collections (col, id, data) VALUES ($1, $2, $3) ON CONFLICT (col, id) DO UPDATE SET data = $3', [name, d.id, d]);
      }
      return ds.map(clone);
    },
    async save(doc) {
      const res = await pool.query('UPDATE dawlx_collections SET data = $3 WHERE col = $1 AND id = $2 RETURNING data', [name, doc.id, doc]);
      return res.rows[0]?.data ? clone(res.rows[0].data) : null;
    },
    async remove(id) {
      const res = await pool.query('DELETE FROM dawlx_collections WHERE col = $1 AND id = $2', [name, id]);
      return res.rowCount > 0;
    },
  };
}

export function createCollections(config, { dataDir = 'data', pgPool = null } = {}) {
  let dbP;
  const getDb = () => (dbP ??= new MongoClient(config.mongoUri).connect().then((c) => c.db()));
  const cache = new Map();
  return {
    collection(name) {
      if (!/^[a-z][a-z0-9_]{0,40}$/.test(name)) throw new Error(`Bad collection name: ${name}`);
      if (!cache.has(name)) {
        if (pgPool) cache.set(name, pgCollection(pgPool, name));
        else if (config.mongoUri) cache.set(name, mongoCollection(getDb, name));
        else cache.set(name, fileCollection(path.join(dataDir, `${name}.json`)));
      }
      return cache.get(name);
    },
  };
}
