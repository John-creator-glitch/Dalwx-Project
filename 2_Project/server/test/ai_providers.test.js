// Real-provider wiring, tested against a local fake HTTP server (no real key, no internet, no extra packages).
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generate, aiStatus, aiConfig } from '../src/aiService.js';

let srv, base, seen, mode;
before(async () => {
  srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      seen = { url: req.url, headers: req.headers, body: JSON.parse(b || '{}') };
      if (mode !== 200) { res.writeHead(mode); return res.end('{}'); }
      res.setHeader('content-type', 'application/json');
      if (req.url.includes(':generateContent')) res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Gemini says hi.' }] } }] }));
      else res.end(JSON.stringify({ choices: [{ message: { content: 'OpenAI says hi.' } }] }));
    });
  }).listen(0);
  await new Promise((r) => srv.on('listening', r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => srv.close());
beforeEach(() => { mode = 200; seen = null; for (const k of ['AI_PROVIDER', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'GEMINI_BASE_URL', 'OPENAI_BASE_URL']) delete process.env[k]; });

test('no key: DEMO template with a clear reason, status says not live', async () => {
  const r = await generate({ kind: 'caption', topic: 'Hoodie' });
  assert.equal(r.isMock, true); assert.match(r.fallbackReason, /No AI key/); assert.equal(aiStatus().live, false);
});
test('gemini key: real call, key sent in header (not URL), result not mock', async () => {
  Object.assign(process.env, { GEMINI_API_KEY: 'g-test', GEMINI_BASE_URL: base });
  const r = await generate({ kind: 'caption', topic: 'Hoodie', facts: ['Brushed cotton'] });
  assert.equal(r.isMock, false); assert.equal(r.text, 'Gemini says hi.'); assert.equal(r.provider, 'gemini');
  assert.equal(seen.headers['x-goog-api-key'], 'g-test'); assert.ok(!seen.url.includes('g-test'));
  assert.match(seen.body.contents[0].parts[0].text, /Brushed cotton/);
  assert.match(seen.body.systemInstruction.parts[0].text, /Never invent/);
});
test('openai key: real call', async () => {
  Object.assign(process.env, { OPENAI_API_KEY: 'o-test', OPENAI_BASE_URL: base });
  const r = await generate({ kind: 'email', topic: 'Hoodie' });
  assert.equal(r.isMock, false); assert.equal(r.text, 'OpenAI says hi.'); assert.equal(seen.headers.authorization, 'Bearer o-test');
});
test('AI_PROVIDER picks openai even when both keys are set', () => {
  Object.assign(process.env, { GEMINI_API_KEY: 'g', OPENAI_API_KEY: 'o', AI_PROVIDER: 'openai' });
  assert.equal(aiConfig().provider, 'openai');
});
test('provider errors fall back to the template and say why', async () => {
  Object.assign(process.env, { GEMINI_API_KEY: 'bad', GEMINI_BASE_URL: base });
  for (const [code, re] of [[403, /refused/], [429, /quota/], [404, /model not found/], [500, /problems/]]) {
    mode = code; const r = await generate({ kind: 'caption', topic: 'Hoodie' });
    assert.equal(r.isMock, true); assert.match(r.fallbackReason, re); assert.equal(r.needsHumanReview, true);
  }
});
