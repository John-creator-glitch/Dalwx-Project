// Staff accounts and roles (Module D).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { createFileStore } from '../src/store/fileStore.js';
import { createCollections } from '../src/lib/collections.js';
import { loadModules } from '../src/lib/loadModules.js';
import { requireAuth, requireRole } from '../src/middleware/auth.js';
import { HttpError, notFound } from '../src/errors.js';
import { createUserService, verifyPassword, hashPassword } from '../src/userService.js';
import { buildSeedLeads } from '../src/seed.js';

const config = loadConfig({ NODE_ENV: 'test' });
let server, base, owner, dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawlx-users-'));
  const cols = createCollections(config, { dataDir: dir });
  const users = createUserService(cols.collection('users'), config); await users.init({ seedDemo: true });
  const store = createFileStore(); await store.insertMany(buildSeedLeads());
  const ctx = { config, ...cols, requireAuth: requireAuth(config), requireRole, HttpError, notFound, z };
  const modules = await loadModules(ctx, fileURLToPath(new URL('../src/modules', import.meta.url)));
  server = createApp({ store, config, rateLimits: false, logger: { error() {}, info() {} }, modules, users }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  owner = await login(config.adminEmail, config.adminPassword);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = (m, p, body, token) => fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
async function login(email, password) { const r = await call('POST', '/api/auth/login', { email, password }); return r.status === 200 ? (await r.json()).data.token : null; }

test('password hashing: salted, verifies, rejects wrong', async () => {
  const a = await hashPassword('correct horse 1'), b = await hashPassword('correct horse 1');
  assert.notEqual(a, b); assert.ok(a.startsWith('scrypt$')); assert.ok(!a.includes('correct'));
  assert.equal(await verifyPassword('correct horse 1', a), true); assert.equal(await verifyPassword('wrong', a), false); assert.equal(await verifyPassword('x', null), false);
});
test('staff management is admin only; passwords never returned', async () => {
  assert.equal((await call('GET', '/api/staff')).status, 401);
  const list = await (await call('GET', '/api/staff', null, owner)).json();
  assert.ok(list.data.length >= 2 && JSON.stringify(list).indexOf('passwordHash') < 0 && JSON.stringify(list).indexOf('scrypt') < 0);
  assert.equal(list.data.find((u) => u.id === 's-sana').hasPassword, false, 'seeded demo staff cannot sign in');
});
test('create sales user: validation, duplicate, sign in, role limits', async () => {
  assert.equal((await call('POST', '/api/staff', { name: 'Ayesha Khan', email: 'ayesha@dawlx.test', role: 'sales', password: 'short' }, owner)).status, 400);
  assert.equal((await call('POST', '/api/staff', { name: 'Ayesha Khan', email: 'ayesha@dawlx.test', role: 'root', password: 'long enough pw' }, owner)).status, 400);
  const ok = await call('POST', '/api/staff', { name: 'Ayesha Khan', email: 'Ayesha@DAWLX.test', role: 'sales', password: 'long enough pw' }, owner);
  assert.equal(ok.status, 201);
  assert.equal((await call('POST', '/api/staff', { name: 'Again', email: 'ayesha@dawlx.test', role: 'sales', password: 'long enough pw' }, owner)).status, 409);
  assert.equal(await login('ayesha@dawlx.test', 'wrong password'), null);
  const t = await login('ayesha@dawlx.test', 'long enough pw'); assert.ok(t);
  assert.equal((await call('GET', '/api/leads', null, t)).status, 200, 'sales can use leads');
  assert.equal((await call('GET', '/api/staff', null, t)).status, 403, 'sales cannot manage staff');
  assert.equal((await call('POST', '/api/products', { name: 'Cap', category: 'tees' }, t)).status, 403, 'sales cannot edit the catalogue');
  assert.equal((await call('GET', '/api/products/admin/all', null, t)).status, 200, 'sales can read it');
  assert.equal((await call('POST', '/api/products', { name: 'Cap One', category: 'tees' }, owner)).status, 201);
});
test('new staff can be assigned leads; unknown staff cannot', async () => {
  const staff = (await (await call('GET', '/api/leads/staff', null, owner)).json()).data;
  const ay = staff.find((s) => s.name === 'Ayesha Khan'); assert.ok(ay);
  const lead = (await (await call('GET', '/api/leads', null, owner)).json()).data[0];
  assert.equal((await call('PATCH', `/api/leads/${lead.id}/assignee`, { assignee: ay.id }, owner)).status, 200);
  assert.equal((await call('PATCH', `/api/leads/${lead.id}/assignee`, { assignee: 'nobody' }, owner)).status, 400);
});
test('disabling a user blocks their existing token at once; owner and self are protected', async () => {
  const t = await login('ayesha@dawlx.test', 'long enough pw');
  const id = (await (await call('GET', '/api/staff', null, owner)).json()).data.find((u) => u.email === 'ayesha@dawlx.test').id;
  assert.equal((await call('PATCH', `/api/staff/${id}`, { active: false }, owner)).status, 200);
  assert.equal((await call('GET', '/api/leads', null, t)).status, 401);
  assert.equal(await login('ayesha@dawlx.test', 'long enough pw'), null);
  assert.equal((await call('PATCH', `/api/staff/${id}`, { active: true, password: 'a brand new password' }, owner)).status, 200);
  assert.ok(await login('ayesha@dawlx.test', 'a brand new password'));
  assert.equal((await call('PATCH', '/api/staff/u-admin', { name: 'Hacker' }, owner)).status, 400, 'owner is locked');
  assert.equal((await call('PATCH', `/api/staff/${id}`, {}, owner)).status, 400);
});
