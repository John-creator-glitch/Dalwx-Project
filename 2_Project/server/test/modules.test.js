// Plug-in module system: collections store, auto-loading, mounting, auth, reserved paths.
process.env.UPLOAD_DIR = `${os.tmpdir()}/dawlx-test-uploads-${process.pid}`;
import { test } from 'node:test';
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
import { requireAuth } from '../src/middleware/auth.js';
import { HttpError, notFound } from '../src/errors.js';

const config = loadConfig({ NODE_ENV: 'test' });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dawlx-mod-'));
const example = fs.readFileSync(new URL('../src/modules/_example/index.js', import.meta.url), 'utf8');

test('collections: insert/get/save/remove/count persist to a JSON file', async () => {
  const dir = tmp();
  const c = createCollections(config, { dataDir: dir }).collection('things');
  const a = await c.insert({ title: 'A' });
  assert.ok(a.id);
  assert.equal(await c.count(), 1);
  assert.equal((await c.get(a.id)).title, 'A');
  await c.save({ ...a, title: 'B' });
  assert.equal((await createCollections(config, { dataDir: dir }).collection('things').get(a.id)).title, 'B', 'survives a restart');
  assert.equal(await c.save({ id: 'nope', title: 'x' }), null);
  assert.equal(await c.remove(a.id), true);
  assert.equal(await c.remove(a.id), false);
  assert.throws(() => createCollections(config, { dataDir: dir }).collection('../evil'), /Bad collection name/);
});

test('modules: auto-loaded, "_" folders skipped, mounted, public read + admin-only write', async () => {
  // must live inside server/ so `import 'express'` resolves like a real module would
  const modDir = fs.mkdtempSync(fileURLToPath(new URL('./_tmp-modules-', import.meta.url)));
  fs.mkdirSync(path.join(modDir, 'notes')); fs.writeFileSync(path.join(modDir, 'notes', 'index.js'), example.replace("'/api/example'", "'/api/notes'").replace("'example_notes'", "'notes_test'"));
  fs.mkdirSync(path.join(modDir, '_skipped')); fs.writeFileSync(path.join(modDir, '_skipped', 'index.js'), 'throw new Error("must not load")');
  const ctx = { config, ...createCollections(config, { dataDir: tmp() }), requireAuth: requireAuth(config), HttpError, notFound, z };
  const modules = await loadModules(ctx, modDir);
  assert.deepEqual(modules.map((m) => m.name), ['notes']);

  const server = createApp({ store: createFileStore(), config, rateLimits: false, logger: { error() {} }, modules }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }) })).json();
    const auth = { 'content-type': 'application/json', authorization: `Bearer ${login.data.token}` };
    assert.equal((await fetch(`${base}/api/notes`)).status, 200, 'public read');
    assert.equal((await fetch(`${base}/api/notes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"title":"x"}' })).status, 401, 'write needs login');
    const made = await fetch(`${base}/api/notes`, { method: 'POST', headers: auth, body: '{"title":"Hello"}' });
    assert.equal(made.status, 201);
    const id = (await made.json()).data.id;
    assert.equal((await (await fetch(`${base}/api/notes`)).json()).data.length, 1);
    const bad = await fetch(`${base}/api/notes`, { method: 'POST', headers: auth, body: '{"title":""}' });
    assert.equal(bad.status, 400, 'zod errors use the standard envelope');
    assert.equal((await bad.json()).error.code, 'VALIDATION_ERROR');
    assert.equal((await fetch(`${base}/api/notes/${id}`, { method: 'DELETE', headers: auth })).status, 200);
    assert.equal((await fetch(`${base}/api/notes/${id}`, { method: 'DELETE', headers: auth })).status, 404);
    assert.equal((await fetch(`${base}/api/leads`)).status, 401, 'Module E routes still protected');
  } finally { server.close(); fs.rmSync(modDir, { recursive: true, force: true }); }
});

test('modules: reserved or malformed registrations fail loudly at startup', async () => {
  for (const [body, msg] of [
    ["export default () => ({ path: '/api/leads', router: {} });", /reserved/],
    ["export default () => ({ path: '/products', router: {} });", /must return/],
    ["export default 5;", /must export default function/],
  ]) {
    const d = tmp(); fs.mkdirSync(path.join(d, 'bad')); fs.writeFileSync(path.join(d, 'bad', 'index.js'), body);
    await assert.rejects(() => loadModules({}, d), msg);
  }
});

// ---- Products (B) and captions (G) modules shipped with the project ----
async function realApp() {
  const cfg = loadConfig({ NODE_ENV: 'test' });
  const ctx = { config: cfg, ...createCollections(cfg, { dataDir: tmp() }), requireAuth: requireAuth(cfg), HttpError, notFound, z };
  const modules = await loadModules(ctx, fileURLToPath(new URL('../src/modules', import.meta.url)));
  const server = createApp({ store: createFileStore(), config: cfg, rateLimits: false, logger: { error() {}, log() {} }, modules }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: cfg.adminEmail, password: cfg.adminPassword }) })).json();
  const auth = { 'content-type': 'application/json', authorization: `Bearer ${login.data.token}` };
  const call = (method, p, body, headers = auth) => fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { server, modules, call, anon: { 'content-type': 'application/json' } };
}
test('products: seeded demo clothing, public read, admin write, whitelist, no regex', async () => {
  const { server, call, anon, modules } = await realApp();
  try {
    assert.ok(modules.some((m) => m.name === 'products'));
    const list = await (await call('GET', '/api/products', null, anon)).json();
    assert.ok(list.data.length >= 8 && list.data.every((p) => p.isDemo === true));
    assert.ok(list.data.every((p) => ['hoodies', 'tees', 'jeans', 'jackets', 'accessories'].includes(p.category)));
    assert.equal((await call('GET', '/api/products?q=.*(a%2B)%2B$', null, anon)).status, 200);
    assert.equal((await call('POST', '/api/products', { name: 'Cap1', category: 'tees' }, anon)).status, 401);
    assert.equal((await call('POST', '/api/products', { name: 'Cap1', category: 'tees', isDemo: true, id: 'evil' })).status, 400, 'unknown fields rejected');
    assert.equal((await call('POST', '/api/products', { name: 'Cap1', category: 'tees', images: ['javascript:alert(1)'] })).status, 400);
    const ok = await call('POST', '/api/products', { name: 'Zip Hoodie', category: 'hoodies', price: 55, moq: 50 });
    assert.equal(ok.status, 201);
    const p = (await ok.json()).data;
    assert.equal(p.isDemo, false); assert.equal(p.slug, 'zip-hoodie');
    const up = await (await call('PATCH', `/api/products/${p.id}`, { isActive: false })).json();
    assert.equal(up.data.isActive, false);
    assert.equal((await call('GET', `/api/products/${p.id}`, null, anon)).status, 404, 'inactive hidden from public');
    assert.equal((await call('DELETE', `/api/products/${p.id}`)).status, 200);
  } finally { server.close(); }
});

test('products (live site): PATCH keeps other fields, no-store, version changes, colour/sizes/order drive the website', async () => {
  const { server, call, anon } = await realApp();
  try {
    const first = await call('GET', '/api/products', null, anon);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    const v1 = (await first.json()).meta.version;
    assert.ok(v1);
    const created = await call('POST', '/api/products', { name: 'Live Tee', category: 'tees', price: 20, moq: 10, description: 'keep me', tags: ['a'], colorHex: '#112233', colorName: 'Ink', sizes: ['S', 'M'], sortOrder: 5 });
    assert.equal(created.status, 201);
    const p = (await created.json()).data;
    // regression: zod 4 .partial() keeps .default(), which used to reset every other field on PATCH
    const patched = (await (await call('PATCH', `/api/products/${p.id}`, { price: 25 })).json()).data;
    assert.equal(patched.price, 25);
    for (const k of ['description', 'tags', 'moq', 'colorHex', 'colorName', 'sizes', 'sortOrder']) assert.deepEqual(patched[k], p[k], `${k} untouched by PATCH`);
    const list = await (await call('GET', '/api/products', null, anon)).json();
    const plain = list.data.filter((x) => !x.isFeatured); // featured pieces always come first, then sortOrder
    assert.equal(plain[0].id, p.id, 'sortOrder 5 puts it before the other non-featured samples');
    assert.notEqual(list.meta.version, v1, 'version marker changes after an edit');
    assert.equal((await call('POST', '/api/products', { name: 'Bad Colour', category: 'tees', colorHex: 'red' })).status, 400);
    assert.equal((await call('PATCH', `/api/products/${p.id}`, { sizes: ['XXXXXXXXXXXX'] })).status, 400);
    await call('PATCH', `/api/products/${p.id}`, { isActive: false });
    const after = await (await call('GET', '/api/products', null, anon)).json();
    assert.ok(!after.data.some((x) => x.id === p.id), 'unpublished product leaves the public list at once');
    assert.equal((await call('DELETE', `/api/products/${p.id}`)).status, 200);
  } finally { server.close(); }
});

// ---- Product photo upload ----
test('product photos: sniffed type, size/count limits, admin only, served safely, cleaned up', async () => {
  const { server, call, anon } = await realApp();
  try {
    const p = (await (await call('POST', '/api/products', { name: 'Photo Tee', category: 'tees' })).json()).data;
    const login = await (await call('POST', '/api/auth/login', { email: 'admin@dawlx.test', password: 'ChangeMe123!' }, anon)).json();
    const base = `http://127.0.0.1:${server.address().port}`;
    const put = (id, body, type = 'image/png', token = login.data.token) => fetch(`${base}/api/products/${id}/images`, { method: 'PUT', headers: { 'content-type': type, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body });
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
    assert.equal((await put(p.id, png, 'image/png', null)).status, 401);
    assert.equal((await put(p.id, Buffer.from('<script>alert(1)</script>'.repeat(5)), 'image/png')).status, 415, 'text pretending to be PNG is refused');
    assert.equal((await put(p.id, png, 'text/html')).status, 415);
    assert.equal((await put(p.id, Buffer.concat([png, Buffer.alloc(3 * 1024 * 1024)]))).status, 413, 'over 3 MB refused');
    const ok = await put(p.id, png); assert.equal(ok.status, 201);
    const url = (await ok.json()).data.images[0]; assert.match(url, /^\/api\/products\/files\/[a-f0-9]{32}\.png$/);
    const file = await fetch(base + url); assert.equal(file.status, 200); assert.equal(file.headers.get('content-type'), 'image/png'); assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await fetch(`${base}/api/products/files/..%2F..%2Fpackage.json`)).status, 404, 'no path traversal');
    assert.equal((await fetch(`${base}/api/products/files/${'a'.repeat(32)}.png`)).status, 404);
    for (let i = 0; i < 5; i++) assert.equal((await put(p.id, png)).status, 201);
    assert.equal((await put(p.id, png)).status, 400, 'max 6 photos');
    const name = url.split('/').pop();
    const del = await call('DELETE', `/api/products/${p.id}/images/${name}`); assert.equal(del.status, 200);
    assert.equal((await fetch(base + url)).status, 404, 'file removed with the photo');
    assert.equal((await call('DELETE', `/api/products/${p.id}/images/${name}`)).status, 404);
    assert.equal((await call('DELETE', `/api/products/${p.id}`)).status, 200);
  } finally { server.close(); }
});
