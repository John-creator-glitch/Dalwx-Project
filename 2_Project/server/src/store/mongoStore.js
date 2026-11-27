// MongoDB store. STATUS: written to the same interface as fileStore, NOT yet verified against a
// live MongoDB in the authoring sandbox. Run `MONGODB_URI=... npm test` to verify (see docs/TESTING.md).
import { MongoClient } from 'mongodb';
import { toMongoQuery, SORTS } from './query.js';

const fromDoc = ({ _id, ...rest }) => ({ id: _id, ...rest });
const toDoc = ({ id, ...rest }) => ({ _id: id, ...rest });

export async function createMongoStore(uri, dbName) {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  const col = db.collection('leads');
  const evCol = db.collection('events');
  const ctCol = db.collection('content');
  await Promise.all([
    col.createIndex({ createdAt: -1 }),
    col.createIndex({ status: 1, createdAt: -1 }),
    col.createIndex({ email: 1 }),
    col.createIndex({ unsubscribeToken: 1 }),
    evCol.createIndex({ at: -1 }),
    ctCol.createIndex({ date: 1 }),
  ]);
  const sortSpec = (key) => { const s = SORTS[key] || SORTS.newest; return { [s.field]: s.dir, _id: 1 }; };

  return {
    kind: 'mongo',
    async count() { return col.countDocuments(); },
    async insertMany(docs) { if (docs.length) await col.insertMany(docs.map(toDoc)); },
    async insert(doc) { await col.insertOne(toDoc(doc)); return doc; },
    async get(id) { const d = await col.findOne({ _id: id }); return d ? fromDoc(d) : null; },
    async save(doc) {
      const r = await col.replaceOne({ _id: doc.id }, toDoc(doc));
      return r.matchedCount ? doc : null;
    },
    async getByToken(t) { const d = await col.findOne({ unsubscribeToken: t }); return d ? fromDoc(d) : null; },
    async findByEmail(email) { return (await col.find({ email }).sort({ createdAt: -1 }).toArray()).map(fromDoc); },
    async find(filter, { sort = 'newest', page = 1, limit = 20 } = {}) {
      const q = toMongoQuery(filter);
      const [items, total] = await Promise.all([
        col.find(q).sort(sortSpec(sort)).skip((page - 1) * limit).limit(limit).toArray(),
        col.countDocuments(q),
      ]);
      return { items: items.map(fromDoc), total };
    },
    async all(filter) { return (await col.find(toMongoQuery(filter)).toArray()).map(fromDoc); },
    async allContent() { return (await ctCol.find({}).toArray()).map(fromDoc); },
    async getContent(id) { const d = await ctCol.findOne({ _id: id }); return d ? fromDoc(d) : null; },
    async saveContent(doc) { await ctCol.replaceOne({ _id: doc.id }, toDoc(doc), { upsert: true }); return doc; },
    async deleteContent(id) { return (await ctCol.deleteOne({ _id: id })).deletedCount > 0; },
    async insertManyContent(docs) { if (docs.length) await ctCol.insertMany(docs.map(toDoc)); },
    async countContent() { return ctCol.countDocuments(); },
    async addEvent(e) { const { id, ...rest } = e; await evCol.insertOne({ _id: id, ...rest }); },
    async insertEvents(docs) { if (docs.length) await evCol.insertMany(docs.map(({ id, ...rest }) => ({ _id: id, ...rest }))); },
    async countEvents() { return evCol.countDocuments(); },
    async events({ from, to } = {}) {
      const at = { ...(from && { $gte: from }), ...(to && { $lte: to.length <= 10 ? `${to}T23:59:59.999Z` : to }) };
      return (await evCol.find(from || to ? { at } : {}).toArray()).map(({ _id, ...rest }) => ({ id: _id, ...rest }));
    },
    async close() { await client.close(); },
  };
}
