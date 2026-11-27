// PostgreSQL / Supabase store. Fully compatible with fileStore and mongoStore interfaces.
import pg from 'pg';
import { matchesFilter, compareBy } from './query.js';

export async function createPgStore(connectionString) {
  const pool = new pg.Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
  });

  // Ensure tables and indexes exist in Supabase
  await pool.query(`
    CREATE TABLE IF NOT EXISTS dawlx_leads (id TEXT PRIMARY KEY, data JSONB);
    CREATE TABLE IF NOT EXISTS dawlx_events (id TEXT PRIMARY KEY, at TIMESTAMPTZ, data JSONB);
    CREATE TABLE IF NOT EXISTS dawlx_content (id TEXT PRIMARY KEY, data JSONB);
    CREATE TABLE IF NOT EXISTS dawlx_collections (col TEXT, id TEXT, data JSONB, PRIMARY KEY (col, id));
  `);

  const clone = (x) => structuredClone(x);

  return {
    kind: 'postgres',
    pool,
    async count() {
      const res = await pool.query('SELECT count(*)::int as c FROM dawlx_leads');
      return res.rows[0].c;
    },
    async insertMany(docs) {
      for (const d of docs) {
        await pool.query('INSERT INTO dawlx_leads (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2', [d.id, d]);
      }
    },
    async insert(doc) {
      await pool.query('INSERT INTO dawlx_leads (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2', [doc.id, doc]);
      return clone(doc);
    },
    async get(id) {
      const res = await pool.query('SELECT data FROM dawlx_leads WHERE id = $1', [id]);
      return res.rows[0]?.data ? clone(res.rows[0].data) : null;
    },
    async save(doc) {
      const res = await pool.query('UPDATE dawlx_leads SET data = $2 WHERE id = $1 RETURNING data', [doc.id, doc]);
      return res.rows[0]?.data ? clone(res.rows[0].data) : null;
    },
    async getByToken(t) {
      const res = await pool.query("SELECT data FROM dawlx_leads WHERE data->>'unsubscribeToken' = $1 LIMIT 1", [t]);
      return res.rows[0]?.data ? clone(res.rows[0].data) : null;
    },
    async findByEmail(email) {
      const res = await pool.query("SELECT data FROM dawlx_leads WHERE lower(data->>'email') = lower($1) ORDER BY data->>'createdAt' DESC", [email]);
      return res.rows.map((r) => clone(r.data));
    },
    async find(filter, { sort = 'newest', page = 1, limit = 20 } = {}) {
      const res = await pool.query('SELECT data FROM dawlx_leads');
      const leads = res.rows.map((r) => r.data);
      const all = leads.filter((l) => matchesFilter(l, filter)).sort(compareBy(sort));
      return { items: all.slice((page - 1) * limit, page * limit).map(clone), total: all.length };
    },
    async all(filter) {
      const res = await pool.query('SELECT data FROM dawlx_leads');
      const leads = res.rows.map((r) => r.data);
      return leads.filter((l) => matchesFilter(l, filter)).map(clone);
    },
    async allContent() {
      const res = await pool.query('SELECT data FROM dawlx_content');
      return res.rows.map((r) => clone(r.data));
    },
    async getContent(id) {
      const res = await pool.query('SELECT data FROM dawlx_content WHERE id = $1', [id]);
      return res.rows[0]?.data ? clone(res.rows[0].data) : null;
    },
    async saveContent(doc) {
      await pool.query('INSERT INTO dawlx_content (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2', [doc.id, doc]);
      return clone(doc);
    },
    async deleteContent(id) {
      const res = await pool.query('DELETE FROM dawlx_content WHERE id = $1', [id]);
      return res.rowCount > 0;
    },
    async insertManyContent(docs) {
      for (const d of docs) {
        await pool.query('INSERT INTO dawlx_content (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2', [d.id, d]);
      }
    },
    async countContent() {
      const res = await pool.query('SELECT count(*)::int as c FROM dawlx_content');
      return res.rows[0].c;
    },
    async addEvent(e) {
      await pool.query('INSERT INTO dawlx_events (id, at, data) VALUES ($1, $2, $3)', [e.id, e.at, e]);
    },
    async insertEvents(docs) {
      for (const d of docs) {
        await pool.query('INSERT INTO dawlx_events (id, at, data) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [d.id, d.at, d]);
      }
    },
    async countEvents() {
      const res = await pool.query('SELECT count(*)::int as c FROM dawlx_events');
      return res.rows[0].c;
    },
    async events({ from, to } = {}) {
      const res = await pool.query('SELECT data FROM dawlx_events ORDER BY at ASC');
      const events = res.rows.map((r) => r.data);
      return events.filter((e) => (!from || e.at >= from) && (!to || e.at <= (to.length <= 10 ? `${to}T23:59:59.999Z` : to))).map(clone);
    },
    async close() {
      await pool.end();
    },
  };
}
