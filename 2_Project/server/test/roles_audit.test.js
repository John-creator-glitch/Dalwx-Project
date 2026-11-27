// Marketing role, audit trail and the extra AI formats.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { createFileStore } from '../src/store/fileStore.js';
import { createCollections } from '../src/lib/collections.js';
import { createUserService } from '../src/userService.js';
import { createAuditService } from '../src/auditService.js';
import { buildSeedLeads } from '../src/seed.js';

const config = loadConfig({ NODE_ENV: 'test' });
let server, base, owner, dir;
const call = (m, p, body, token) => fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
const login = async (email, password) => { const r = await call('POST', '/api/auth/login', { email, password }); return r.status === 200 ? (await r.json()).data.token : null; };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawlx-ra-'));
  const cols = createCollections(config, { dataDir: dir });
  const users = createUserService(cols.collection('users'), config); await users.init({ seedDemo: true });
  const audit = createAuditService(cols.collection('audit'));
  const store = createFileStore(); await store.insertMany(buildSeedLeads());
  server = createApp({ store, config, rateLimits: false, logger: { error() {}, info() {} }, users, audit }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  owner = await login(config.adminEmail, config.adminPassword);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('marketing role: reads leads and uses AI, but cannot change or export leads or manage staff', async () => {
  const c = await call('POST', '/api/staff', { name: 'Elena Marketing', email: 'elena@dawlx.test', role: 'marketing', password: 'marketing pass 1' }, owner);
  assert.equal(c.status, 201);
  const t = await login('elena@dawlx.test', 'marketing pass 1'); assert.ok(t);
  const list = await (await call('GET', '/api/leads', null, t)).json(); assert.ok(list.data.length > 0);
  const id = list.data[0].id;
  assert.equal((await call('GET', '/api/insights/marketing', null, t)).status, 200);
  assert.equal((await call('PATCH', `/api/leads/${id}/assignee`, { assignee: 's-sana' }, t)).status, 403);
  assert.equal((await call('POST', `/api/leads/${id}/notes`, { text: 'x' }, t)).status, 403);
  assert.equal((await call('GET', '/api/leads/export.csv', null, t)).status, 403);
  assert.equal((await call('GET', '/api/staff', null, t)).status, 403);
  assert.equal((await call('GET', '/api/audit', null, t)).status, 403);
});

test('audit trail records staff actions without request contents; admin only', async () => {
  const list = await (await call('GET', '/api/leads', null, owner)).json();
  const id = list.data[0].id;
  assert.equal((await call('POST', `/api/leads/${id}/notes`, { text: 'SECRET-NOTE-TEXT' }, owner)).status, 201);
  await call('POST', '/api/auth/login', { email: 'nobody@dawlx.test', password: 'wrong wrong wrong' });
  await new Promise((r) => setTimeout(r, 100));
  const r = await call('GET', '/api/audit', null, owner); assert.equal(r.status, 200);
  const rows = (await r.json()).data;
  assert.ok(rows.some((x) => x.action.startsWith('POST /api/leads/:id/notes') && x.actor === config.adminEmail));
  assert.ok(rows.some((x) => x.action === 'LOGIN failed'));
  assert.ok(rows.some((x) => x.action === 'LOGIN ok'));
  assert.ok(!JSON.stringify(rows).includes('SECRET-NOTE-TEXT'), 'note text must not be logged');
  assert.equal((await call('GET', '/api/audit')).status, 401);
});

test('new AI formats are labelled, need review and keep placeholders instead of invented facts', async () => {
  for (const kind of ['video_script', 'press_release', 'campaign_ideas']) {
    const r = await call('POST', '/api/insights/ai/generate', { kind, topic: 'Heavyweight hoodie', platform: 'Instagram' }, owner);
    assert.equal(r.status, 200); const d = (await r.json()).data;
    assert.equal(d.needsHumanReview, true); assert.equal(d.isMock, true); assert.ok(d.text.length > 80 && /\[/.test(d.text), kind);
  }
  assert.equal((await call('POST', '/api/insights/ai/generate', { kind: 'bogus', topic: 'x' }, owner)).status, 400);
});

test('marketing dashboard returns real weekly lead counts and metric definitions', async () => {
  const d = (await (await call('GET', '/api/insights/marketing', null, owner)).json()).data;
  assert.equal(d.weeklyLeads.length, 8); assert.ok(d.weeklyLeads.every((w) => Number.isInteger(w.leads)));
  assert.ok(d.metricDefinitions.length >= 5 && d.metricDefinitions.every((m) => m.name && m.formula && m.source));
});
