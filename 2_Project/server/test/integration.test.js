// Integration additions: reasons on closing a lead, spam, data retention, dashboard summary,
// legacy enquiry URLs and AI caption for a calendar post.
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
import { createUserService } from '../src/userService.js';
import { buildSeedLeads, buildSeedContent } from '../src/seed.js';
import { buildLead } from '../src/leadService.js';

const config = loadConfig({ NODE_ENV: 'test' });
let server, base, store, dir, owner, sales;
const call = async (m, p, body, token) => {
  const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, body: text && text.startsWith('{') ? JSON.parse(text) : text };
};
const enquiry = { name: 'Test Buyer', email: 'buyer@example.com', message: 'Is the tee in stock?', consentProcessing: true };
const mkLead = async (extra = {}) => { const l = { ...buildLead({ type: 'retail', name: 'Old Contact', email: `old${Math.random().toString(16).slice(2, 8)}@example.com`, message: 'Please call me about jackets', phone: '+92300', company: 'Old Co', source: 'website', consentMarketing: true }), ...extra }; await store.insert(l); return l; };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawlx-int-'));
  const cols = createCollections(config, { dataDir: dir });
  const users = createUserService(cols.collection('users'), config); await users.init({ seedDemo: true });
  store = createFileStore(); await store.insertMany(buildSeedLeads()); await store.insertManyContent(buildSeedContent());
  const ctx = { config, ...cols, requireAuth: requireAuth(config), requireRole, HttpError, notFound, z };
  const modules = await loadModules(ctx, fileURLToPath(new URL('../src/modules', import.meta.url)));
  server = createApp({ store, config, rateLimits: false, logger: { error() {}, info() {} }, modules, users, products: cols.collection('products') }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  owner = (await call('POST', '/api/auth/login', { email: config.adminEmail, password: config.adminPassword })).body.data.token;
  await call('POST', '/api/staff', { name: 'Sam Sales', email: 'sam@dawlx.test', role: 'sales', password: 'SalesPass1234' }, owner);
  sales = (await call('POST', '/api/auth/login', { email: 'sam@dawlx.test', password: 'SalesPass1234' })).body.data.token;
  await call('GET', '/api/products'); // seeds the catalogue
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('closing a lead needs a reason; other stages do not', async () => {
  const id = (await call('POST', '/api/leads/public', enquiry)).body.data.id;
  const bare = await call('PATCH', `/api/leads/${id}/status`, { status: 'lost' }, owner);
  assert.equal(bare.status, 400);
  assert.ok(bare.body.error.details.some((d) => d.field === 'note' && /reason/i.test(d.message)));
  assert.equal((await call('PATCH', `/api/leads/${id}/status`, { status: 'converted', note: 'ok' }, owner)).status, 400, 'too short');
  assert.equal((await call('PATCH', `/api/leads/${id}/status`, { status: 'contacted' }, owner)).status, 200);
  const done = await call('PATCH', `/api/leads/${id}/status`, { status: 'lost', note: 'No budget' }, owner);
  assert.equal(done.status, 200);
  assert.match(done.body.data.activities.at(-1).text, /No budget/);
});

test('legacy enquiry URLs force the type and map old field names', async () => {
  const p = await call('POST', '/api/leads/product-enquiry', { ...enquiry, type: 'wholesale', productRef: 'p-1', productName: 'Everyday Tee' });
  assert.equal(p.status, 201);
  const lead = (await call('GET', `/api/leads/${p.body.data.id}`, null, owner)).body.data;
  assert.equal(lead.type, 'retail'); assert.equal(lead.productId, 'p-1'); assert.equal(lead.productInterest, 'Everyday Tee');
  const noWholesaleFields = await call('POST', '/api/leads/wholesale-enquiry', enquiry);
  assert.equal(noWholesaleFields.status, 400);
  assert.ok(noWholesaleFields.body.error.details.some((d) => d.field === 'company'));
  const w = await call('POST', '/api/leads/wholesale-enquiry', { ...enquiry, company: 'Shop', country: 'UAE', quantity: 100 });
  assert.equal(w.status, 201);
  assert.equal((await call('POST', '/api/leads/product-enquiry', { ...enquiry, consentProcessing: false })).status, 400, 'consent is still required');
});

test('spam: hidden from list and stats, restorable, never deleted', async () => {
  const id = (await call('POST', '/api/leads/public', { ...enquiry, email: 'spam@example.com' })).body.data.id;
  const before = (await call('GET', '/api/leads/stats', null, owner)).body.data.total;
  assert.equal((await call('DELETE', `/api/leads/${id}`)).status, 401);
  assert.equal((await call('DELETE', `/api/leads/${id}`, null, sales)).body.data.isSpam, true);
  assert.equal((await call('GET', '/api/leads/stats', null, owner)).body.data.total, before - 1);
  assert.equal((await call('GET', '/api/leads?q=spam@example.com', null, owner)).body.meta.total, 0);
  assert.equal((await call('GET', '/api/leads?spam=only&q=spam@example.com', null, owner)).body.meta.total, 1);
  assert.equal((await call('GET', `/api/leads/${id}`, null, owner)).status, 200, 'still readable by id');
  assert.equal((await call('POST', `/api/leads/${id}/restore`, null, owner)).body.data.isSpam, undefined);
  assert.equal((await call('GET', '/api/leads/stats', null, owner)).body.data.total, before);
  assert.equal((await call('DELETE', '/api/leads/nope', null, owner)).status, 404);
});

test('retention: admin only, preview then confirm, keeps statistics fields, removes personal data', async () => {
  const old = new Date(Date.now() - 400 * 86_400_000).toISOString();
  const lost = await mkLead({ status: 'lost', createdAt: old, updatedAt: old, country: 'UAE' });
  const recentLost = await mkLead({ status: 'lost' });
  const oldOpen = await mkLead({ status: 'contacted', createdAt: old, updatedAt: old });
  const oldSpam = await mkLead({ isSpam: true, createdAt: old, updatedAt: old });

  assert.equal((await call('GET', '/api/leads/retention', null, sales)).status, 403);
  assert.equal((await call('POST', '/api/leads/retention/run', { confirm: true }, sales)).status, 403);
  assert.equal((await call('GET', '/api/leads/retention', null)).status, 401);

  const preview = (await call('GET', '/api/leads/retention?months=12', null, owner)).body.data;
  const ids = preview.leads.map((l) => l.id);
  assert.ok(ids.includes(lost.id) && ids.includes(oldSpam.id));
  assert.ok(!ids.includes(recentLost.id) && !ids.includes(oldOpen.id), 'recent or still-open leads are never listed');
  assert.equal((await call('GET', '/api/leads/retention?months=0', null, owner)).status, 400);

  assert.equal((await call('POST', '/api/leads/retention/run', {}, owner)).status, 400, 'needs confirm: true');
  const ran = (await call('POST', '/api/leads/retention/run', { confirm: true }, owner)).body.data;
  assert.equal(ran.anonymised, preview.count);

  const gone = (await call('GET', `/api/leads/${lost.id}`, null, owner)).body.data;
  assert.equal(gone.name, 'Anonymised'); assert.match(gone.email, /@removed\.invalid$/);
  assert.equal(gone.phone, undefined); assert.equal(gone.company, undefined); assert.match(gone.message, /removed/);
  assert.equal(gone.consent.marketing, false); assert.equal(gone.status, 'lost'); assert.equal(gone.country, 'UAE');
  assert.ok(gone.anonymisedAt); assert.equal(gone.activities.length, 2);
  assert.equal((await call('GET', `/api/leads/${oldOpen.id}`, null, owner)).body.data.name, 'Old Contact');
  assert.equal((await call('GET', '/api/leads/retention', null, owner)).body.data.count, 0, 'second run finds nothing');
});

test('dashboard summary: counts match the lead stats; needs login', async () => {
  assert.equal((await call('GET', '/api/dashboard/stats')).status, 401);
  const d = (await call('GET', '/api/dashboard/stats', null, sales)).body.data;
  const s = (await call('GET', '/api/leads/stats', null, owner)).body.data;
  assert.equal(d.leads.total, s.total); assert.equal(d.leads.converted, s.byStatus.converted);
  assert.ok(d.products.total >= 1 && d.products.active > 0);
  assert.ok(d.recentLeads.length > 0 && d.recentLeads.length <= 5);
  assert.ok(d.content.total > 0);
  assert.equal(JSON.stringify(d).includes('unsubscribeToken'), false);
});

test('AI caption for a calendar post: labelled draft, saved, sent to review, never approved', async () => {
  const post = (await call('POST', '/api/content', { date: '2026-12-01', platform: 'instagram', title: 'Suede jacket launch' }, owner)).body.data;
  const r = await call('POST', `/api/content/${post.id}/generate-caption`, null, sales);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.draft.needsHumanReview, true);
  assert.equal(r.body.data.post.status, 'review'); assert.equal(r.body.data.post.aiAssisted, true);
  assert.ok(r.body.data.post.caption.length > 5);
  const approve = await call('PATCH', `/api/content/${post.id}`, { status: 'approved' }, owner);
  assert.equal(approve.status, 409, 'AI-assisted post needs a reviewer note');
  await call('PATCH', `/api/content/${post.id}`, { status: 'approved', reviewNote: 'Facts checked' }, owner);
  const again = await call('POST', `/api/content/${post.id}/generate-caption`, null, owner);
  assert.equal(again.status, 409, 'approved posts are not overwritten');
  assert.equal((await call('POST', '/api/content/missing/generate-caption', null, owner)).status, 404);
  assert.equal((await call('POST', `/api/content/${post.id}/generate-caption`)).status, 401);
});
