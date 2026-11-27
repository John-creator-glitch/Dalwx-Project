import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { loadConfig } from '../src/config.js';
import { requireAuth } from '../src/middleware/auth.js';

test('production refuses weak secrets', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'short', ADMIN_PASSWORD: 'a-long-enough-pass' }), /32/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), ADMIN_PASSWORD: 'short' }), /12/);
});

test('JWT with alg none or another algorithm is rejected', async () => {
  const config = loadConfig({});
  const mw = requireAuth(config);
  const run = (token) => new Promise((resolve) => mw({ get: () => `Bearer ${token}` }, {}, (err) => resolve(err)));
  const none = jwt.sign({ id: 'u-admin', role: 'admin' }, '', { algorithm: 'none' });
  assert.equal((await run(none)).status, 401);
  const hs512 = jwt.sign({ id: 'u-admin', role: 'admin' }, config.jwtSecret, { algorithm: 'HS512' });
  assert.equal((await run(hs512)).status, 401);
  const ok = jwt.sign({ id: 'u-admin', name: 'A', email: 'a', role: 'admin' }, config.jwtSecret, { algorithm: 'HS256' });
  assert.equal(await run(ok), undefined);
});
