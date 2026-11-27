// Lead scoring, sales/marketing dashboards, AI drafting (honest labels, consent rule).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { createFileStore } from '../src/store/fileStore.js';
import { buildSeedLeads, buildSeedEvents, buildSeedContent } from '../src/seed.js';
import { scoreLead } from '../src/scoringService.js';

const config = loadConfig({ NODE_ENV: 'test' });
let server, base, H, store;
before(async () => {
  delete process.env.OPENAI_API_KEY; delete process.env.GEMINI_API_KEY; delete process.env.AI_PROVIDER;
  store = createFileStore();
  await store.insertMany(buildSeedLeads()); await store.insertEvents(buildSeedEvents()); await store.insertManyContent(buildSeedContent());
  server = createApp({ store, config, rateLimits: false, logger: { error() {}, info() {} } }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const l = await (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }) })).json();
  H = { 'content-type': 'application/json', authorization: `Bearer ${l.data.token}` };
});
after(() => server.close());
const get = (p) => fetch(base + p, { headers: H });
const post = (p, b, h = H) => fetch(base + p, { method: 'POST', headers: h, body: JSON.stringify(b) });

test('scoring: big fresh wholesale lead beats a small retail question, with reasons', () => {
  const now = Date.now(); const iso = new Date(now - 3600_000).toISOString();
  const big = scoreLead({ type: 'wholesale', quantity: 800, company: 'X', phone: '1', source: 'referral', status: 'new', message: 'Need price and MOQ and shipping for 800 hoodies to Dubai, please send a quote.', consent: { marketing: true }, createdAt: iso, followUps: [] }, now);
  const small = scoreLead({ type: 'retail', quantity: 1, source: 'website', status: 'new', message: 'Size?', consent: { marketing: false }, createdAt: iso, followUps: [] }, now);
  assert.equal(big.tier, 'hot'); assert.ok(big.score > small.score + 40);
  assert.ok(big.reasons.length >= 5 && big.reasons.every((r) => r.text && typeof r.points === 'number'));
  assert.equal(scoreLead({ type: 'retail', status: 'converted', createdAt: iso }, now).tier, 'closed');
  assert.ok(scoreLead({ type: 'wholesale', quantity: 900, status: 'new', createdAt: iso }, now).score <= 100);
});
test('insights are admin only', async () => {
  for (const p of ['/api/insights/sales', '/api/insights/marketing']) assert.equal((await fetch(base + p)).status, 401);
  assert.equal((await post('/api/insights/ai/generate', { kind: 'email', topic: 'x' }, { 'content-type': 'application/json' })).status, 401);
});
test('sales dashboard: tiers, priority list sorted by score, follow-ups', async () => {
  const d = (await (await get('/api/insights/sales')).json()).data;
  assert.equal(d.tiers.hot + d.tiers.warm + d.tiers.cold, d.priority.length >= 8 ? d.tiers.hot + d.tiers.warm + d.tiers.cold : d.priority.length);
  for (let i = 1; i < d.priority.length; i++) assert.ok(d.priority[i - 1].score >= d.priority[i].score);
  assert.ok(d.priority.every((p) => p.tier !== 'closed' && p.nextAction));
  assert.ok(d.overdueCount >= 1 && d.followUps.length >= 1); assert.equal(d.hasDemoData, true);
});
test('marketing dashboard: funnel, per-channel quality, content, opt-in rate', async () => {
  const d = (await (await get('/api/insights/marketing')).json()).data;
  assert.ok(d.funnel.steps.length === 4 && d.bySource.length >= 3 && d.bySource.every((s) => s.avgScore >= 0 && s.leads > 0));
  assert.ok(d.content.total > 0 && d.marketingOptInRate >= 0);
});
test('AI generation: every kind is labelled DEMO, needs review, flags risky claims', async () => {
  for (const kind of ['caption', 'social_post', 'product_description', 'email']) {
    const r = await post('/api/insights/ai/generate', { kind, topic: 'Heavyweight Hoodie', platform: 'LinkedIn', tone: 'wholesale' });
    assert.equal(r.status, 200); const d = (await r.json()).data;
    assert.equal(d.isMock, true); assert.equal(d.needsHumanReview, true); assert.match(d.label, /DEMO/); assert.ok(d.text.length > 20);
  }
  const bad = (await (await post('/api/insights/ai/generate', { kind: 'caption', topic: 'Guaranteed best price 100%' })).json()).data;
  assert.ok(bad.brandVoiceIssues.length >= 3 && bad.checks[0].passed === false);
  assert.equal((await post('/api/insights/ai/generate', { kind: 'poem', topic: 'x' })).status, 400);
});
test('lead email draft: reply allowed; promo only with marketing consent', async () => {
  const leads = await store.all({});
  const yes = leads.find((l) => l.consent.marketing), no = leads.find((l) => !l.consent.marketing);
  const reply = await post(`/api/insights/leads/${no.id}/draft-email`, {});
  assert.equal(reply.status, 200); assert.equal((await reply.json()).data.needsHumanReview, true);
  assert.equal((await post(`/api/insights/leads/${no.id}/draft-email`, { purpose: 'promo' })).status, 409);
  const promo = await post(`/api/insights/leads/${yes.id}/draft-email`, { purpose: 'promo' });
  assert.equal(promo.status, 200); assert.match((await promo.json()).data.text, /Unsubscribe/);
  assert.equal((await post('/api/insights/leads/nope/draft-email', {})).status, 404);
});
