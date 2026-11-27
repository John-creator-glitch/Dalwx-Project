// Run: npm test            (in-memory store)
//      MONGODB_URI=mongodb://localhost:27017/dawlx_test npm test   (also runs against MongoDB)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { createFileStore } from '../src/store/fileStore.js';
import { createMongoStore } from '../src/store/mongoStore.js';
import { buildSeedLeads, buildSeedContent } from '../src/seed.js';

const config = loadConfig({ NODE_ENV: 'test' });
const stores = [['memory', async () => createFileStore()]];
if (process.env.MONGODB_URI) stores.push(['mongo', async () => createMongoStore(process.env.MONGODB_URI, `dawlx_test_${Date.now()}`)]);

for (const [name, make] of stores) {
  let server, base, store, token;
  const sent = [];
  const call = async (method, path, body, auth = true) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(auth && token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  const validRetail = { name: 'Test Buyer', email: 'Buyer@Example.com', message: 'Is the tee in stock?', consentProcessing: true };

  before(async () => {
    store = await make();
    await store.insertMany(buildSeedLeads());
    await store.insertManyContent(buildSeedContent());
    server = createApp({ store, config, rateLimits: false, logger: { error() {}, info() {} }, mailer: { send: async (m) => { sent.push(m); return { delivered: false }; } } }).listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
    token = (await call('POST', '/api/auth/login', { email: config.adminEmail, password: config.adminPassword }, false)).body.data.token;
  });
  after(async () => { server.close(); await store.close(); });

  test(`[${name}] auth: bad login 401, no token 401, good token works`, async () => {
    assert.equal((await call('POST', '/api/auth/login', { email: 'x@y.z', password: 'nope' }, false)).status, 401);
    assert.equal((await call('GET', '/api/leads', null, false)).status, 401);
    assert.equal((await call('GET', '/api/auth/me')).body.data.role, 'super_admin');
  });

  test(`[${name}] public enquiry: valid saves lead (email normalised, consent recorded)`, async () => {
    const r = await call('POST', '/api/leads/public', validRetail, false);
    assert.equal(r.status, 201);
    const lead = (await call('GET', `/api/leads/${r.body.data.id}`)).body.data;
    assert.equal(lead.email, 'buyer@example.com');
    assert.equal(lead.status, 'new');
    assert.equal(lead.consent.marketing, false);
    assert.equal(lead.isDemo, false);
  });

  test(`[${name}] public enquiry: validation errors, nothing stored`, async () => {
    const before = (await call('GET', '/api/leads?limit=1')).body.meta.total;
    const bad = await call('POST', '/api/leads/public', { ...validRetail, email: 'nope', consentProcessing: false }, false);
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
    assert.ok(bad.body.error.details.some((d) => d.field === 'consentProcessing' && /Consent to process/.test(d.message)));
    const ws = await call('POST', '/api/leads/public', { ...validRetail, type: 'wholesale' }, false);
    assert.deepEqual(ws.body.error.details.map((d) => d.field).sort(), ['company', 'country', 'quantity']);
    assert.equal((await call('GET', '/api/leads?limit=1')).body.meta.total, before);
  });

  test(`[${name}] honeypot: bots get fake success, nothing stored`, async () => {
    const before = (await call('GET', '/api/leads?limit=1')).body.meta.total;
    const r = await call('POST', '/api/leads/public', { ...validRetail, website_url: 'http://spam' }, false);
    assert.equal(r.status, 201);
    assert.equal((await call('GET', '/api/leads?limit=1')).body.meta.total, before);
  });

  test(`[${name}] list: pagination, filters, search, rejects bad params`, async () => {
    const p1 = (await call('GET', '/api/leads?limit=5&page=1')).body;
    assert.equal(p1.data.length, 5);
    assert.equal(p1.meta.totalPages, Math.ceil(p1.meta.total / 5));
    assert.ok(!('activities' in p1.data[0]), 'list rows omit activities');
    const ws = (await call('GET', '/api/leads?type=wholesale&status=qualified')).body.data;
    assert.ok(ws.length > 0 && ws.every((l) => l.type === 'wholesale' && l.status === 'qualified'));
    const q = (await call('GET', '/api/leads?q=hoodie')).body.data;
    assert.ok(q.length > 0 && q.every((l) => /hoodie/i.test(l.productInterest + l.message)));
    assert.ok((await call('GET', '/api/leads?assignee=unassigned')).body.data.every((l) => !l.assignee));
    assert.equal((await call('GET', '/api/leads?status=bogus')).status, 400);
    assert.equal((await call('GET', '/api/leads?limit=1000')).status, 400);
  });

  test(`[${name}] status change writes history; same status is a no-op; bad status 400`, async () => {
    const id = (await call('GET', '/api/leads?status=new&limit=1')).body.data[0].id;
    const r = await call('PATCH', `/api/leads/${id}/status`, { status: 'contacted', note: 'Called' });
    assert.equal(r.body.data.status, 'contacted');
    const last = r.body.data.activities.at(-1);
    assert.equal(last.type, 'status');
    assert.match(last.text, /new to contacted — Called/);
    const n = r.body.data.activities.length;
    assert.equal((await call('PATCH', `/api/leads/${id}/status`, { status: 'contacted' })).body.data.activities.length, n);
    assert.equal((await call('PATCH', `/api/leads/${id}/status`, { status: 'won' })).status, 400);
  });

  test(`[${name}] notes and assignment persist; invalid assignee 400; unknown id 404`, async () => {
    const id = (await call('GET', '/api/leads?limit=1')).body.data[0].id;
    await call('POST', `/api/leads/${id}/notes`, { text: 'Prefers WhatsApp' });
    await call('PATCH', `/api/leads/${id}/assignee`, { assignee: 's-sana' });
    const lead = (await call('GET', `/api/leads/${id}`)).body.data;
    assert.equal(lead.assignee, 's-sana');
    assert.ok(lead.activities.some((a) => a.type === 'note' && a.text === 'Prefers WhatsApp'));
    assert.equal((await call('POST', `/api/leads/${id}/notes`, { text: '   ' })).status, 400);
    assert.equal((await call('PATCH', `/api/leads/${id}/assignee`, { assignee: 'hacker' })).status, 400);
    assert.equal((await call('GET', '/api/leads/does-not-exist')).status, 404);
  });

  test(`[${name}] stats match the list and flag demo data`, async () => {
    const s = (await call('GET', '/api/leads/stats')).body.data;
    const total = (await call('GET', '/api/leads?limit=1')).body.meta.total;
    assert.equal(s.total, total);
    assert.equal(Object.values(s.byStatus).reduce((a, b) => a + b, 0), total);
    assert.equal(s.hasDemoData, true);
    const conv = (await call('GET', '/api/leads?status=converted&limit=1')).body.meta.total;
    assert.equal(s.conversionRate, Math.round((conv / total) * 1000) / 10);
  });

  const raw = async (path, auth = true) => fetch(base + path, { headers: auth && token ? { authorization: `Bearer ${token}` } : {} });
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  test(`[${name}] follow-ups: add, validate, complete, reopen, history`, async () => {
    const id = (await call('GET', '/api/leads?limit=1&sort=oldest')).body.data[0].id;
    const add = await call('POST', `/api/leads/${id}/followups`, { dueAt: day(2), note: 'Call back' });
    assert.equal(add.status, 201);
    const fu = add.body.data.followUps.at(-1);
    assert.equal(fu.status, 'open');
    assert.equal((await call('POST', `/api/leads/${id}/followups`, { dueAt: '2026-13-45' })).status, 400);
    assert.equal((await call('POST', `/api/leads/${id}/followups`, { dueAt: 'tomorrow' })).status, 400);
    const done = await call('PATCH', `/api/leads/${id}/followups/${fu.id}`, { status: 'done' });
    assert.equal(done.body.data.followUps.find((x) => x.id === fu.id).status, 'done');
    assert.match(done.body.data.activities.at(-1).text, /completed/);
    const re = await call('PATCH', `/api/leads/${id}/followups/${fu.id}`, { status: 'open' });
    assert.equal(re.body.data.followUps.find((x) => x.id === fu.id).completedAt, undefined);
    assert.equal((await call('PATCH', `/api/leads/${id}/followups/nope`, { status: 'done' })).status, 404);
  });

  test(`[${name}] follow-ups: overdue/today filters, nextFollowUp in list, stats agree`, async () => {
    const today = day(0);
    const overdue = (await call('GET', `/api/leads?due=overdue&today=${today}&limit=100`)).body.data;
    assert.ok(overdue.length > 0 && overdue.every((l) => l.nextFollowUp && l.nextFollowUp < today));
    const due = (await call('GET', `/api/leads?due=today&today=${today}&limit=100`)).body.data;
    assert.ok(due.length > 0 && due.every((l) => l.nextFollowUp === today));
    const st = (await call('GET', `/api/leads/stats?today=${today}`)).body.data.followUps;
    assert.equal(st.overdue, overdue.length);
    assert.equal(st.today, due.length);
    // moving "today" a year ahead makes every open follow-up overdue
    const far = (await call('GET', `/api/leads/stats?today=${day(365)}`)).body.data.followUps;
    assert.equal(far.overdue, far.open);
    assert.equal((await call('GET', '/api/leads?due=soonish')).status, 400);
  });

  test(`[${name}] CSV export: auth, headers, filters, formula-injection neutralised`, async () => {
    assert.equal((await raw('/api/leads/export.csv', false)).status, 401);
    await call('POST', '/api/leads/public', { ...validRetail, email: 'evil@example.com', name: '=HYPERLINK("http://x","Click")', message: 'line one, with comma\nand newline' }, false);
    const res = await raw('/api/leads/export.csv?status=new');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.match(res.headers.get('content-disposition'), /attachment; filename="?dawlx-leads-\d{4}-\d{2}-\d{2}\.csv/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM so Excel reads accents correctly');
    const text = buf.toString('utf8').replace(/^\uFEFF/, '');
    assert.ok(text.startsWith('Lead ID,Received (UTC),Type,Name'));
    assert.ok(text.includes(`"'=HYPERLINK(""http://x"",""Click"")"`), 'formula cell is prefixed with an apostrophe and quoted');
    assert.ok(!/(^|,)=HYPERLINK/m.test(text), 'no raw formula cell');
    assert.ok(text.includes('"line one, with comma\nand newline"'));
    const rows = text.trim().split('\r\n').length - 1;
    assert.ok(rows >= (await call('GET', '/api/leads?status=new&limit=1')).body.meta.total, 'rows reflect the filter (plus quoted newline lines)');
    assert.ok(!text.includes('Converted') && !/,converted,/.test(text), 'filter respected');
    assert.equal((await raw('/api/leads/export.csv?status=bogus')).status, 400);
  });

  test(`[${name}] analytics: validates events, funnel counts unique visitors, requires login`, async () => {
    const ev = (visitorId, event, cta) => call('POST', '/api/events', { visitorId, event, cta }, false);
    assert.equal((await ev('visitor-aaaa1111', 'page_view')).status, 204);
    await ev('visitor-bbbb2222', 'page_view'); await ev('visitor-bbbb2222', 'page_view'); // same person twice = 1 visitor
    await ev('visitor-cccc3333', 'page_view');
    await ev('visitor-bbbb2222', 'cta_click', 'hero'); await ev('visitor-cccc3333', 'cta_click', 'product');
    await ev('visitor-cccc3333', 'form_start'); await ev('visitor-cccc3333', 'form_submit');
    await ev('visitor-zzzz9999', 'form_submit'); // never viewed a page: must not inflate the rate
    assert.equal((await call('POST', '/api/events', { visitorId: 'x', event: 'page_view' }, false)).status, 400);
    assert.equal((await call('POST', '/api/events', { visitorId: 'visitor-aaaa1111', event: 'hack' }, false)).status, 400);
    assert.equal((await call('GET', '/api/analytics/funnel', null, false)).status, 401);
    const f = (await call('GET', '/api/analytics/funnel')).body.data;
    assert.deepEqual(f.steps.map((x) => x.visitors), [3, 2, 1, 1]);
    assert.equal(f.websiteConversionRate, 33.3);
    assert.deepEqual(f.byCta, { hero: 1, product: 1 });
    assert.equal(f.hasDemoData, false);
    assert.equal((await call('GET', '/api/analytics/funnel?from=2000-01-01&to=2000-01-02')).body.data.visitors, 0);
    assert.equal((await call('GET', '/api/analytics/funnel?from=nope')).status, 400);
  });

  test(`[${name}] acknowledgement email: sent once, recorded, never leaks the unsubscribe token in lists`, async () => {
    sent.length = 0;
    const r = await call('POST', '/api/leads/public', { ...validRetail, email: 'ack@example.com' }, false);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'ack@example.com');
    assert.match(sent[0].subject, /received/i);
    const lead = (await call('GET', `/api/leads/${r.body.data.id}`)).body.data;
    assert.ok(lead.activities.some((a) => /Acknowledgement email/.test(a.text)));
    assert.match(lead.unsubscribeUrl, /\/unsubscribe\?token=[a-f0-9]{48}$/);
    assert.ok(!('unsubscribeToken' in lead));
    const list = (await call('GET', '/api/leads?limit=100')).body.data;
    assert.ok(list.every((l) => !('unsubscribeToken' in l) && !('unsubscribeUrl' in l)));
  });

  test(`[${name}] duplicates are flagged (same email) but never discarded`, async () => {
    const a = await call('POST', '/api/leads/public', { ...validRetail, email: 'dup@example.com' }, false);
    const b = await call('POST', '/api/leads/public', { ...validRetail, email: 'DUP@example.com', name: 'Dup Again' }, false);
    assert.equal(b.status, 201);
    const second = (await call('GET', `/api/leads/${b.body.data.id}`)).body.data;
    assert.equal(second.duplicateOf, a.body.data.id);
    assert.ok(second.activities.some((x) => /Possible duplicate/.test(x.text)));
    assert.equal((await call('GET', `/api/leads/${a.body.data.id}`)).body.data.duplicateOf, undefined);
  });

  test(`[${name}] consent: staff can withdraw (not opt in), public unsubscribe works, is idempotent, bad token 404`, async () => {
    const mk = async (email) => (await call('POST', '/api/leads/public', { ...validRetail, email, consentMarketing: true }, false)).body.data.id;
    const id = await mk('opt1@example.com');
    assert.equal((await call('GET', `/api/leads/${id}`)).body.data.consent.marketing, true);
    assert.equal((await call('PATCH', `/api/leads/${id}/consent`, { marketing: true })).status, 400);
    const w = (await call('PATCH', `/api/leads/${id}/consent`, { marketing: false, note: 'Replied STOP' })).body.data;
    assert.equal(w.consent.marketing, false);
    assert.ok(w.consent.marketingWithdrawnAt);
    assert.match(w.activities.at(-1).text, /withdrawn.*Replied STOP/);
    const n = w.activities.length;
    assert.equal((await call('PATCH', `/api/leads/${id}/consent`, { marketing: false })).body.data.activities.length, n);

    const id2 = await mk('opt2@example.com');
    const url = (await call('GET', `/api/leads/${id2}`)).body.data.unsubscribeUrl;
    const token = url.split('token=')[1];
    assert.equal((await call('POST', '/api/unsubscribe', { token }, false)).status, 200);
    assert.equal((await call('POST', '/api/unsubscribe', { token }, false)).status, 200);
    const after = (await call('GET', `/api/leads/${id2}`)).body.data;
    assert.equal(after.consent.marketing, false);
    assert.equal(after.activities.filter((a) => a.type === 'consent').length, 1, 'idempotent: one history entry');
    assert.equal((await call('POST', '/api/unsubscribe', { token: 'f'.repeat(48) }, false)).status, 404);
    assert.equal((await call('POST', '/api/unsubscribe', { token: 'short' }, false)).status, 400);
    assert.equal((await call('PATCH', `/api/leads/${id}/consent`, { marketing: false }, false)).status, 401); // staff-only route
  });

  test(`[${name}] stats: leads by campaign with converted counts`, async () => {
    const c = (await call('GET', '/api/leads/stats')).body.data.byCampaign;
    const hoodie = c.find((x) => x.campaign === 'winter-hoodie');
    assert.ok(hoodie && hoodie.leads > 0 && hoodie.converted <= hoodie.leads);
    await call('POST', '/api/leads/public', { ...validRetail, email: 'utm@example.com', source: 'instagram', utm: { source: 'instagram', campaign: 'spring-tee' } }, false);
    const c2 = (await call('GET', '/api/leads/stats')).body.data.byCampaign;
    assert.equal(c2.find((x) => x.campaign === 'spring-tee').leads, 1);
  });

  const newPost = { date: day(3), platform: 'linkedin', title: 'Wholesale checklist', campaign: 'spring-tee', caption: 'Draft text' };

  test(`[${name}] content: seeded 30-day plan, auth, filters, tracking link and campaign lead counts`, async () => {
    assert.equal((await call('GET', '/api/content', null, false)).status, 401);
    const all = (await call('GET', '/api/content')).body;
    assert.equal(all.meta.total, 30);
    assert.equal(all.data.filter((c) => c.platform === 'instagram').length, 21);
    assert.equal(all.data.filter((c) => c.platform === 'linkedin').length, 9);
    assert.deepEqual(all.data.map((c) => c.date), [...all.data.map((c) => c.date)].sort(), 'sorted by date');
    assert.equal((await call('GET', '/api/content?platform=linkedin&status=draft')).body.data.every((c) => c.platform === 'linkedin' && c.status === 'draft'), true);
    assert.equal((await call('GET', '/api/content?from=2000-01-01&to=2000-01-31')).body.meta.total, 0);
    assert.equal((await call('GET', '/api/content?platform=tiktok')).status, 400);
    const li = all.data.find((c) => c.campaign === 'wholesale-outreach');
    assert.match(li.trackingUrl, /\/\?utm_source=linkedin&utm_medium=social&utm_campaign=wholesale-outreach$/);
    assert.ok(li.campaignLeads >= 1, 'seed leads carry this campaign');
  });

  test(`[${name}] content: create validates, starts as draft, update/delete work`, async () => {
    assert.equal((await call('POST', '/api/content', { ...newPost, campaign: 'Bad Campaign!' })).status, 400);
    assert.equal((await call('POST', '/api/content', { ...newPost, date: '2026-02-30' })).status, 400);
    const c = await call('POST', '/api/content', { ...newPost, status: 'published' });
    assert.equal(c.status, 201);
    assert.equal(c.body.data.status, 'draft', 'status cannot be forced on create');
    const id = c.body.data.id;
    assert.equal((await call('PATCH', `/api/content/${id}`, { title: 'Wholesale checklist v2' })).body.data.title, 'Wholesale checklist v2');
    assert.equal((await call('PATCH', `/api/content/${id}`, {})).status, 400);
    assert.equal((await call('DELETE', `/api/content/${id}`)).status, 204);
    assert.equal((await call('GET', `/api/content/${id}`)).status, 404);
    assert.equal((await call('DELETE', `/api/content/${id}`)).status, 404);
  });

  test(`[${name}] content: human-review rules (no skipping review, AI needs a note, edits reopen review)`, async () => {
    const id = (await call('POST', '/api/content', newPost)).body.data.id;
    const skip = await call('PATCH', `/api/content/${id}`, { status: 'approved' });
    assert.equal(skip.status, 409);
    assert.equal(skip.body.error.code, 'REVIEW_REQUIRED');
    assert.equal((await call('PATCH', `/api/content/${id}`, { status: 'published' })).status, 409);
    assert.equal((await call('PATCH', `/api/content/${id}`, { status: 'review' })).body.data.status, 'review');
    // AI-assisted: approval needs a reviewer note
    await call('PATCH', `/api/content/${id}`, { aiAssisted: true });
    assert.equal((await call('PATCH', `/api/content/${id}`, { status: 'approved' })).status, 409);
    const ok = await call('PATCH', `/api/content/${id}`, { status: 'approved', reviewNote: 'Checked MOQ and lead time against the fact sheet' });
    assert.equal(ok.body.data.status, 'approved');
    assert.equal(ok.body.data.approvedBy, 'Service provider');
    assert.ok(ok.body.data.approvedAt);
    assert.equal((await call('PATCH', `/api/content/${id}`, { status: 'scheduled' })).body.data.status, 'scheduled');
    // editing the wording of approved/scheduled content sends it back to review and clears the approval
    const edited = (await call('PATCH', `/api/content/${id}`, { caption: 'New wording' })).body.data;
    assert.equal(edited.status, 'review');
    assert.equal(edited.approvedBy, undefined);
    // moving back to draft also clears approval
    assert.equal((await call('PATCH', `/api/content/${id}`, { status: 'draft' })).body.data.status, 'draft');
  });

  test(`[${name}] content: summary counts`, async () => {
    const sm = (await call('GET', `/api/content/summary?today=${day(0)}`)).body.data;
    assert.equal(sm.total, Object.values(sm.byStatus).reduce((a, b) => a + b, 0));
    assert.equal(sm.awaitingReview, sm.byStatus.review);
    assert.ok(sm.next7Days >= 1 && sm.hasDemoData === true);
  });

  test(`[${name}] content: a PATCH never wipes fields it does not mention (regression)`, async () => {
    const id = (await call('POST', '/api/content', { ...newPost, aiAssisted: true, reviewNote: 'Checked facts', cta: 'Visit the website' })).body.data.id;
    const r = (await call('PATCH', `/api/content/${id}`, { status: 'review' })).body.data;
    assert.equal(r.caption, 'Draft text'); assert.equal(r.aiAssisted, true); assert.equal(r.reviewNote, 'Checked facts');
    assert.equal(r.cta, 'Visit the website'); assert.equal(r.goal, 'enquiries'); assert.equal(r.campaign, 'spring-tee');
  });
}
