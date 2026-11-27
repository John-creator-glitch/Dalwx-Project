// Zero-setup store: in-memory, optionally persisted to a JSON file after every write.
// Pass { file: null } for a pure in-memory store (used by tests).
import fs from 'node:fs';
import path from 'node:path';
import { matchesFilter, compareBy } from './query.js';

export function createFileStore({ file = null } = {}) {
  let leads = [];
  let events = [];
  let content = [];
  if (file && fs.existsSync(file)) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(raw)) leads = raw; // older file format: just the leads array
      else { leads = raw.leads || []; events = raw.events || []; content = raw.content || []; }
    } catch { leads = []; }
  }
  const write = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ leads, events, content }));
  };
  const persist = () => { if (file) write(); };
  let timer; // visit events are frequent: write them shortly after, not on every hit
  const persistSoon = () => { if (!file) return; clearTimeout(timer); timer = setTimeout(write, 500); timer.unref?.(); };
  const clone = (x) => structuredClone(x);

  return {
    kind: file ? 'file' : 'memory',
    async count() { return leads.length; },
    async insertMany(docs) { leads.push(...docs.map(clone)); persist(); },
    async insert(doc) { leads.push(clone(doc)); persist(); return clone(doc); },
    async get(id) { const l = leads.find((x) => x.id === id); return l ? clone(l) : null; },
    async save(doc) {
      const i = leads.findIndex((x) => x.id === doc.id);
      if (i === -1) return null;
      leads[i] = clone(doc); persist(); return clone(doc);
    },
    async getByToken(t) { const l = leads.find((x) => x.unsubscribeToken === t); return l ? clone(l) : null; },
    async findByEmail(email) { return leads.filter((x) => x.email === email).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(clone); },
    async find(filter, { sort = 'newest', page = 1, limit = 20 } = {}) {
      const all = leads.filter((l) => matchesFilter(l, filter)).sort(compareBy(sort));
      return { items: all.slice((page - 1) * limit, page * limit).map(clone), total: all.length };
    },
    async all(filter) { return leads.filter((l) => matchesFilter(l, filter)).map(clone); },
    async allContent() { return content.map(clone); },
    async getContent(id) { const c = content.find((x) => x.id === id); return c ? clone(c) : null; },
    async saveContent(doc) { const i = content.findIndex((x) => x.id === doc.id); if (i === -1) content.push(clone(doc)); else content[i] = clone(doc); persist(); return clone(doc); },
    async deleteContent(id) { const n = content.length; content = content.filter((x) => x.id !== id); persist(); return content.length < n; },
    async insertManyContent(docs) { content.push(...docs.map(clone)); persist(); },
    async countContent() { return content.length; },
    async addEvent(e) { events.push({ ...e }); persistSoon(); },
    async insertEvents(docs) { events.push(...docs.map((d) => ({ ...d }))); persist(); },
    async countEvents() { return events.length; },
    async events({ from, to } = {}) {
      return events.filter((e) => (!from || e.at >= from) && (!to || e.at <= (to.length <= 10 ? `${to}T23:59:59.999Z` : to))).map((e) => ({ ...e }));
    },
    async close() { clearTimeout(timer); if (file) write(); },
  };
}
