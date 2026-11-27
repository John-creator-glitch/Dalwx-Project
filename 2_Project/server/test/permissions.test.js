// Role rules and automatic routing, without a web server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalise, seesOwnOnly, canWriteLeads, canAssign, canManageTarget, canGrantRole, canReceiveLead } from '../src/permissions.js';
import { createUserService } from '../src/userService.js';
import { autoAssign, buildLead } from '../src/leadService.js';

const U = { owner: { id: 'u-admin', role: 'super_admin' }, admin: { id: 'a', role: 'admin' }, mgr: { id: 'm', role: 'manager' }, sales: { id: 's', role: 'staff', team: 'sales' }, mkt: { id: 'k', role: 'staff', team: 'marketing' } };

test('permission matrix', () => {
  assert.deepEqual([U.owner, U.admin, U.mgr, U.sales, U.mkt].map(canAssign), [true, true, true, false, false]);
  assert.deepEqual([U.owner, U.admin, U.mgr, U.sales, U.mkt].map(canWriteLeads), [true, true, true, true, false]);
  assert.deepEqual([U.owner, U.admin, U.mgr, U.sales, U.mkt].map(seesOwnOnly), [false, false, false, true, false]);
  assert.equal(canManageTarget(U.admin, 'admin'), false); assert.equal(canManageTarget(U.admin, 'staff'), true); assert.equal(canManageTarget(U.owner, 'admin'), true);
  assert.equal(canManageTarget(U.owner, 'super_admin'), false); assert.equal(canManageTarget(U.mgr, 'staff'), false);
  assert.equal(canGrantRole(U.owner, 'super_admin'), false); assert.equal(canGrantRole(U.admin, 'admin'), false); assert.equal(canGrantRole(U.admin, 'manager'), true);
  assert.equal(canReceiveLead(U.mgr, { id: 'x', role: 'admin' }), false); assert.equal(canReceiveLead(U.mgr, { id: 'x', role: 'staff' }), true); assert.equal(canReceiveLead(U.owner, U.owner), true);
});
test('older role names map to staff in a team', () => {
  assert.deepEqual([normalise({ role: 'sales' }).role, normalise({ role: 'sales' }).team, normalise({ role: 'marketing' }).team, normalise({ role: 'staff' }).team], ['staff', 'sales', 'marketing', 'sales']);
});

const memory = (rows = []) => ({ all: async () => rows, insert: async (r) => { const x = { id: `id${rows.length}`, ...r }; rows.push(x); return x; }, get: async (id) => rows.find((r) => r.id === id), save: async (r) => r });
test('assign pool: only active sales staff who can sign in', async () => {
  const col = memory([
    { id: '1', name: 'Has Pass', email: 'a@x', role: 'staff', team: 'sales', active: true, passwordHash: 'h' },
    { id: '2', name: 'No Pass', email: 'b@x', role: 'sales', active: true, passwordHash: null },
    { id: '3', name: 'Off', email: 'c@x', role: 'staff', team: 'sales', active: false, passwordHash: 'h' },
    { id: '4', name: 'Mkt', email: 'd@x', role: 'marketing', active: true, passwordHash: 'h' },
    { id: '5', name: 'Legacy Sales', email: 'e@x', role: 'sales', active: true, passwordHash: 'h' },
  ]);
  const svc = createUserService(col, {}); await svc.init({ seedDemo: false });
  assert.deepEqual(svc.assignPool('sales').map((p) => p.name).sort(), ['Has Pass', 'Legacy Sales']);
});
test('auto-assign picks the person with the fewest open leads, then by name', async () => {
  const store = { all: async () => [{ assignee: 'a', status: 'new' }, { assignee: 'a', status: 'contacted' }, { assignee: 'b', status: 'new' }, { assignee: 'b', status: 'lost' }, { assignee: 'b', status: 'new', isSpam: true }] };
  const pool = [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Cy' }];
  const lead = buildLead({ type: 'retail', name: 'N', email: 'n@x.com', message: 'hello there', source: 'website' });
  assert.equal((await autoAssign(store, lead, pool)).id, 'c');
  assert.equal(lead.assignee, 'c'); assert.match(lead.activities.at(-1).text, /Automatically assigned to Cy/);
  assert.equal(await autoAssign(store, buildLead({ type: 'retail', name: 'N', email: 'n@x.com', message: 'hello there', source: 'website' }), []), null);
});

test('the shop owner is an admin account created from settings; the super admin is the service provider', async () => {
  const { loadConfig } = await import('../src/config.js');
  const dev = loadConfig({ NODE_ENV: 'development' });
  assert.equal(dev.shopOwner.email, 'owner@dawlx.test'); assert.equal(dev.ownerName, 'Service provider');
  assert.equal(loadConfig({ NODE_ENV: 'development', SEED_DEMO: 'false' }).shopOwner, null);
  const set = loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), ADMIN_PASSWORD: 'y'.repeat(14), SHOP_OWNER_EMAIL: 'Boss@Shop.pk', SHOP_OWNER_PASSWORD: 'z'.repeat(14), SHOP_OWNER_NAME: 'Hina' });
  assert.deepEqual([set.shopOwner.email, set.shopOwner.name], ['boss@shop.pk', 'Hina']);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), ADMIN_PASSWORD: 'y'.repeat(14), SHOP_OWNER_EMAIL: 'a@b.pk', SHOP_OWNER_PASSWORD: 'short' }), /SHOP_OWNER_PASSWORD/);
  const col = memory([]); const svc = createUserService(col, set); await svc.init({ seedDemo: false });
  const so = (await svc.list()).find((u) => u.email === 'boss@shop.pk');
  assert.equal(so.role, 'admin'); assert.equal(so.hasPassword, true);
  assert.equal((await svc.authenticate('boss@shop.pk', 'z'.repeat(14))).role, 'admin');
  await svc.init({ seedDemo: false }); assert.equal((await svc.list()).filter((u) => u.email === 'boss@shop.pk').length, 1, 'created once');
});
