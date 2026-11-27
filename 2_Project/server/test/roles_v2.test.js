// Super admin / admin / manager / staff: who can do what, and new enquiries go to the concerned person.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { createFileStore } from '../src/store/fileStore.js';
import { createCollections } from '../src/lib/collections.js';
import { createUserService } from '../src/userService.js';
import { buildSeedLeads } from '../src/seed.js';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { loadModules } from '../src/lib/loadModules.js';
import { requireAuth, requireRole } from '../src/middleware/auth.js';
import { HttpError, notFound } from '../src/errors.js';

const config = loadConfig({ NODE_ENV: 'test' });
let server, base, dir, T = {};
const call = (m, p, body, token) => fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
const json = async (r) => r.json();
const login = async (email, password) => { const r = await call('POST', '/api/auth/login', { email, password }); return r.status === 200 ? (await json(r)).data.token : null; };
const enquiry = { type: 'retail', name: 'Buyer One', email: 'buyer@example.com', message: 'Is the hoodie in stock?', consentProcessing: true };
const PW = 'a long enough password';
const mk = async (key, name, role, team) => { const r = await call('POST', '/api/staff', { name, email: `${key}@dawlx.test`, role, ...(team ? { team } : {}), password: PW }, T.owner); assert.equal(r.status, 201, `${key} created`); T[key] = await login(`${key}@dawlx.test`, PW); return (await json(r)).data; };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawlx-r2-'));
  const cols = createCollections(config, { dataDir: dir });
  const users = createUserService(cols.collection('users'), config); await users.init({ seedDemo: true });
  const store = createFileStore(); await store.insertMany(buildSeedLeads());
  const ctx = { config, ...cols, requireAuth: requireAuth(config), requireRole, HttpError, notFound, z };
  const modules = await loadModules(ctx, fileURLToPath(new URL('../src/modules', import.meta.url)));
  server = createApp({ store, config, rateLimits: false, logger: { error() {}, info() {} }, users, modules, products: cols.collection('products') }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  T.owner = await login(config.adminEmail, config.adminPassword);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the owner is the super admin; only they create admins; admins create managers and staff', async () => {
  assert.equal((await json(await call('GET', '/api/auth/me', null, T.owner))).data.role, 'super_admin');
  await mk('admin1', 'Alia Admin', 'admin');
  assert.equal((await call('POST', '/api/staff', { name: 'Another Admin', email: 'a2@dawlx.test', role: 'admin', password: PW }, T.admin1)).status, 403, 'admin cannot create an admin');
  assert.equal((await call('POST', '/api/staff', { name: 'Root Two', email: 'r2@dawlx.test', role: 'super_admin', password: PW }, T.owner)).status, 400, 'super_admin is not creatable');
  const m = await json(await call('POST', '/api/staff', { name: 'Mina Manager', email: 'mina@dawlx.test', role: 'manager', password: PW }, T.admin1));
  assert.equal(m.data.role, 'manager'); T.mina = await login('mina@dawlx.test', PW);
  await mk('sam', 'Sam Sales', 'staff', 'sales'); await mk('sara', 'Sara Sales', 'staff', 'sales'); await mk('elena', 'Elena Marketing', 'staff', 'marketing');
  const adminsList = (await json(await call('GET', '/api/staff', null, T.admin1))).data;
  assert.ok(!adminsList.some((u) => u.role === 'admin'), 'admins do not see other admins');
  const aliaId = (await json(await call('GET', '/api/staff', null, T.owner))).data.find((u) => u.email === 'admin1@dawlx.test').id;
  assert.equal((await call('PATCH', `/api/staff/${aliaId}`, { active: false }, T.admin1)).status, 400, 'no self-lockout');
  for (const t of ['mina', 'sam', 'elena']) assert.equal((await call('GET', '/api/staff', null, T[t])).status, 403, `${t} cannot manage accounts`);
  assert.equal((await call('POST', '/api/products', { name: 'Cap Two', category: 'tees' }, T.mina)).status, 403, 'manager cannot edit products');
  assert.equal((await call('POST', '/api/products', { name: 'Cap Two', category: 'tees' }, T.admin1)).status, 201);
});

test('new enquiries and orders go to the sales staff member with the fewest open leads', async () => {
  const ids = [];
  for (let i = 0; i < 4; i++) ids.push((await json(await call('POST', '/api/leads/public', { ...enquiry, email: `b${i}@example.com` }))).data.id);
  const leads = await Promise.all(ids.map(async (id) => (await json(await call('GET', `/api/leads/${id}`, null, T.owner))).data));
  const who = leads.map((l) => l.assignee);
  assert.ok(who.every(Boolean), 'all assigned');
  const counts = who.reduce((m, a) => ({ ...m, [a]: (m[a] || 0) + 1 }), {});
  assert.deepEqual(Object.values(counts).sort(), [2, 2], 'split evenly between the two sales staff');
  assert.ok(!who.includes('s-sana') && !who.includes('s-bilal'), 'demo staff that cannot sign in get nothing');
  assert.ok(leads[0].activities.some((a) => /Automatically assigned/.test(a.text)));
  T.leads = leads;
});

test('sales staff see and change only their own leads, and can never assign', async () => {
  const sam = (await json(await call('GET', '/api/leads/staff', null, T.mina))).data.find((s) => s.name === 'Sam Sales');
  const mine = (await json(await call('GET', '/api/leads', null, T.sam))).data;
  assert.ok(mine.length >= 1 && mine.every((l) => l.assignee === sam.id), 'own leads only');
  const total = (await json(await call('GET', '/api/leads?limit=100', null, T.mina))).meta.total;
  assert.ok(total > mine.length, 'manager sees all');
  const other = T.leads.find((l) => l.assignee !== sam.id);
  assert.equal((await call('GET', `/api/leads/${other.id}`, null, T.sam)).status, 404, 'not their lead');
  assert.equal((await call('POST', `/api/leads/${other.id}/notes`, { text: 'x' }, T.sam)).status, 404);
  const own = T.leads.find((l) => l.assignee === sam.id);
  assert.equal((await call('POST', `/api/leads/${own.id}/notes`, { text: 'called' }, T.sam)).status, 201);
  assert.equal((await call('PATCH', `/api/leads/${own.id}/assignee`, { assignee: 'u-admin' }, T.sam)).status, 403, 'staff cannot assign');
  assert.equal((await call('GET', `/api/insights/leads/${other.id}/score`, null, T.sam)).status, 404);
  assert.equal((await call('GET', '/api/leads/export.csv', null, T.elena)).status, 403, 'marketing cannot export');
});

test('managers assign and re-assign to managers and staff, never up to an admin', async () => {
  const list = (await json(await call('GET', '/api/leads/staff', null, T.mina))).data;
  assert.ok(list.length && list.every((s) => ['manager', 'staff'].includes(s.role)), 'only managers and staff are offered');
  const sara = list.find((s) => s.name === 'Sara Sales');
  const lead = T.leads[0];
  assert.equal((await call('PATCH', `/api/leads/${lead.id}/assignee`, { assignee: sara.id }, T.mina)).status, 200);
  assert.equal((await call('PATCH', `/api/leads/${lead.id}/assignee`, { assignee: 'u-admin' }, T.mina)).status, 400, 'not up to the super admin');
  assert.equal((await call('PATCH', `/api/leads/${lead.id}/assignee`, { assignee: 'u-admin' }, T.owner)).status, 200, 'owner may take it');
  assert.equal((await call('GET', '/api/leads/export.csv', null, T.mina)).status, 200, 'manager can export');
});

test('older accounts named sales or marketing still work as staff in that team', async () => {
  const r = await json(await call('POST', '/api/staff', { name: 'Old Style', email: 'old@dawlx.test', role: 'sales', password: PW }, T.owner));
  assert.equal(r.data.role, 'staff'); assert.equal(r.data.team, 'sales');
});

test('the demo shop owner is an admin (not the super admin) and can sign in', async () => {
  const t = await login('owner@dawlx.test', 'ShopOwner123!'); assert.ok(t, 'shop owner can sign in');
  assert.equal((await json(await call('GET', '/api/auth/me', null, t))).data.role, 'admin');
  assert.equal((await call('POST', '/api/staff', { name: 'Zed Manager', email: 'zed@dawlx.test', role: 'manager', password: PW }, t)).status, 201);
  assert.equal((await call('POST', '/api/staff', { name: 'Zed Admin', email: 'zeda@dawlx.test', role: 'admin', password: PW }, t)).status, 403);
});
