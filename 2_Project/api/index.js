import 'dotenv/config';
import { loadConfig } from '../server/src/config.js';
import { createApp } from '../server/src/app.js';
import { createPgStore } from '../server/src/store/pgStore.js';
import { createFileStore } from '../server/src/store/fileStore.js';
import { createMongoStore } from '../server/src/store/mongoStore.js';
import { createCollections } from '../server/src/lib/collections.js';
import { loadModules } from '../server/src/lib/loadModules.js';
import { requireAuth, requireRole } from '../server/src/middleware/auth.js';
import { createUserService } from '../server/src/userService.js';
import { createAuditService } from '../server/src/auditService.js';
import { HttpError, notFound } from '../server/src/errors.js';
import { buildSeedLeads, buildSeedEvents, buildSeedContent } from '../server/src/seed.js';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

let appInstance = null;

async function getApp() {
  if (appInstance) return appInstance;

  const config = loadConfig();
  const store = config.databaseUrl
    ? await createPgStore(config.databaseUrl)
    : config.mongoUri
    ? await createMongoStore(config.mongoUri)
    : createFileStore({ file: null });

  if (config.seedDemo && (await store.count()) === 0) {
    await store.insertMany(buildSeedLeads());
  }
  if (config.seedDemo && (await store.countEvents()) === 0) await store.insertEvents(buildSeedEvents());
  if (config.seedDemo && (await store.countContent()) === 0) await store.insertManyContent(buildSeedContent());

  const cols = createCollections(config, { pgPool: store.pool });
  const users = createUserService(cols.collection('users'), config);
  await users.init({ seedDemo: config.seedDemo });
  const ctx = { config, ...cols, requireAuth: requireAuth(config), requireRole, HttpError, notFound, z };
  const modules = await loadModules(ctx, fileURLToPath(new URL('../server/src/modules', import.meta.url)));

  const audit = createAuditService(cols.collection('audit'));
  appInstance = createApp({ store, config, modules, users, audit, products: cols.collection('products') });
  return appInstance;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
