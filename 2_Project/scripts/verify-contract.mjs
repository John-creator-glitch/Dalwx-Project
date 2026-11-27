// Module H: checks that the running API follows the shared contract. No dependencies (Node 20+, fetch).
// Usage: node scripts/verify-contract.mjs            (API on http://localhost:4000, override with API_URL)
//        ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/verify-contract.mjs
// Optional modules (products, content, ai, marketing) are reported as SKIP when not installed. Exit code 1 if anything FAILS.
const API = process.env.API_URL ?? 'http://localhost:4000';
const EMAIL = process.env.ADMIN_EMAIL ?? 'admin@dawlx.test';
const PASSWORD = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';
const rows = [];
const record = (status, name, detail = '') => { rows.push({ status, name, detail }); };
const call = async (method, path, { body, token } = {}) => {
  const res = await fetch(API + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, json };
};
const check = async (name, fn) => { try { const d = await fn(); record(d?.skip ? 'SKIP' : 'PASS', name, d?.skip ?? ''); } catch (e) { record('FAIL', name, e.message); } };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`); };
let token;

await check('GET /api/health is ok', async () => { const r = await call('GET', '/api/health'); eq(r.status, 200, 'status'); eq(r.json?.ok, true, 'ok'); });
await check('login: bad password 401, good login returns token + user', async () => {
  eq((await call('POST', '/api/auth/login', { body: { email: EMAIL, password: 'wrong-password' } })).status, 401, 'bad login');
  const r = await call('POST', '/api/auth/login', { body: { email: EMAIL, password: PASSWORD } });
  eq(r.status, 200, 'login'); token = r.json?.data?.token; if (!token) throw new Error('no token'); if (!r.json.data.user?.email) throw new Error('no user');
});
await check('GET /api/auth/me needs a token and returns the user', async () => {
  eq((await call('GET', '/api/auth/me')).status, 401, 'no token'); const r = await call('GET', '/api/auth/me', { token }); eq(r.status, 200, 'me'); eq(r.json.data.email, EMAIL, 'email');
});

const stamp = Date.now();
const retail = { type: 'retail', name: 'Contract Test', email: `contract${stamp}@example.com`, message: 'Contract test enquiry.', consentProcessing: true, consentMarketing: false, source: 'website', website_url: '' };
let leadId;
await check('public enquiry: valid -> 201 with id', async () => { const r = await call('POST', '/api/leads/public', { body: retail }); eq(r.status, 201, 'status'); leadId = r.json?.data?.id; if (!leadId) throw new Error('no id'); });
await check('public enquiry: consentProcessing=false -> 400 VALIDATION_ERROR on consentProcessing', async () => {
  const r = await call('POST', '/api/leads/public', { body: { ...retail, consentProcessing: false } }); eq(r.status, 400, 'status'); eq(r.json.error.code, 'VALIDATION_ERROR', 'code');
  if (!r.json.error.details?.some((d) => d.field === 'consentProcessing')) throw new Error('details must name consentProcessing');
});
await check('public enquiry: wholesale needs company, country, quantity', async () => {
  const r = await call('POST', '/api/leads/public', { body: { ...retail, type: 'wholesale' } }); eq(r.status, 400, 'status');
  const fields = (r.json.error.details ?? []).map((d) => d.field);
  for (const f of ['company', 'country', 'quantity']) if (!fields.includes(f)) throw new Error(`missing detail for ${f}`);
});
await check('public enquiry: wholesale with numbers and utm -> 201', async () => {
  const r = await call('POST', '/api/leads/public', { body: { ...retail, email: `w${stamp}@example.com`, type: 'wholesale', company: 'Test Co', country: 'Oman', quantity: 200, source: 'instagram', utm: { source: 'instagram', campaign: 'day2' }, consentMarketing: true } }); eq(r.status, 201, 'status');
});
await check('CRM: lead is protected, visible with token, consent stored', async () => {
  eq((await call('GET', '/api/leads')).status, 401, 'no token');
  const r = await call('GET', `/api/leads/${leadId}`, { token }); eq(r.status, 200, 'detail');
  eq(r.json.data.email, retail.email, 'email'); eq(r.json.data.consent.processing, true, 'consent.processing'); eq(r.json.data.consent.marketing, false, 'consent.marketing'); eq(r.json.data.status, 'new', 'status');
  const list = await call('GET', `/api/leads?q=${encodeURIComponent(retail.email)}`, { token }); eq(list.json.data.some((l) => l.id === leadId), true, 'lead in list');
});
await check('CRM: stats shape used by the dashboard', async () => {
  const r = await call('GET', '/api/leads/stats', { token }); eq(r.status, 200, 'status');
  for (const k of ['total', 'byStatus', 'byType', 'bySource', 'byCountry', 'followUps']) if (!(k in r.json.data)) throw new Error(`stats.${k} missing`);
});
await check('CRM: withdraw marketing consent works and keeps processing consent', async () => {
  const r = await call('PATCH', `/api/leads/${leadId}/consent`, { token, body: { marketing: false } }); eq(r.status, 200, 'status'); eq(r.json.data.consent.processing, true, 'processing');
});

// Optional modules
await check('products: public list has the fields the website needs', async () => {
  const r = await call('GET', '/api/products'); if (r.status === 404) return { skip: 'Module B not installed' };
  eq(r.status, 200, 'status'); if (!Array.isArray(r.json.data)) throw new Error('data must be an array');
  for (const p of r.json.data.slice(0, 3)) for (const k of ['id', 'name', 'category', 'price', 'availability']) if (!(k in p)) throw new Error(`product.${k} missing`);
  eq((await call('POST', '/api/products', { body: { name: 'x' } })).status, 401, 'write needs token');
});
await check('content: admin-only', async () => {
  const anon = await call('GET', '/api/content'); if (anon.status === 404) return { skip: 'Module F not installed' };
  eq(anon.status, 401, 'no token'); eq((await call('GET', '/api/content', { token })).status, 200, 'with token');
});
await check('ai caption: admin-only, review flag, honest label', async () => {
  const anon = await call('POST', '/api/ai/caption', { body: {} }); if (anon.status === 404) return { skip: 'Module G not installed' };
  eq(anon.status, 401, 'no token');
  const r = await call('POST', '/api/ai/caption', { token, body: { platform: 'LinkedIn', topic: 'What wholesale buyers get', facts: ['Samples: [sample policy]'] } }); eq(r.status, 200, 'status');
  eq(r.json.data.needsHumanReview, true, 'needsHumanReview'); if (typeof r.json.data.isMock !== 'boolean' || !Array.isArray(r.json.data.checks)) throw new Error('isMock/checks missing');
});
await check('marketing inputs: admin-only', async () => {
  const anon = await call('GET', '/api/marketing'); if (anon.status === 404) return { skip: 'Module D marketing API not installed' };
  eq(anon.status, 401, 'no token'); eq((await call('GET', '/api/marketing', { token })).status, 200, 'with token');
});
await check('unknown API path returns the JSON error envelope', async () => { const r = await call('GET', '/api/nope'); eq(r.status, 404, 'status'); eq(r.json?.error?.code, 'NOT_FOUND', 'code'); });

const width = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.status.padEnd(4)}  ${r.name.padEnd(width)}  ${r.detail}`);
const fails = rows.filter((r) => r.status === 'FAIL').length;
console.log(`\n${rows.filter((r) => r.status === 'PASS').length} passed, ${rows.filter((r) => r.status === 'SKIP').length} skipped, ${fails} failed`);
process.exit(fails ? 1 : 0);
