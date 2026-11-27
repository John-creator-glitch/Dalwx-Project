import 'dotenv/config';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createFileStore } from './store/fileStore.js';
import { createMongoStore } from './store/mongoStore.js';
import { createPgStore } from './store/pgStore.js';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createCollections } from './lib/collections.js';
import { loadModules } from './lib/loadModules.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import { createUserService } from './userService.js';
import { createAuditService } from './auditService.js';
import { HttpError, notFound } from './errors.js';
import { buildSeedLeads, buildSeedEvents, buildSeedContent } from './seed.js';

const config = loadConfig();
const store = config.databaseUrl
  ? await createPgStore(config.databaseUrl)
  : config.mongoUri
  ? await createMongoStore(config.mongoUri)
  : createFileStore({ file: config.dataFile });

if (config.seedDemo && (await store.count()) === 0) {
  await store.insertMany(buildSeedLeads());
  console.log('Seeded demo leads (labelled isDemo: true).');
}

if (config.seedDemo && (await store.countEvents()) === 0) await store.insertEvents(buildSeedEvents());

if (config.seedDemo && (await store.countContent()) === 0) await store.insertManyContent(buildSeedContent());

const cols = createCollections(config, { pgPool: store.pool });
const users = createUserService(cols.collection('users'), config);
await users.init({ seedDemo: config.seedDemo });
const ctx = { config, ...cols, requireAuth: requireAuth(config), requireRole, HttpError, notFound, z };
const modules = await loadModules(ctx, fileURLToPath(new URL('./modules', import.meta.url)));
if (modules.length) console.log(`Modules loaded: ${modules.map((m) => `${m.name} (${m.path})`).join(', ')}`);

const audit = createAuditService(cols.collection('audit'));
createApp({ store, config, modules, users, audit, products: cols.collection('products') }).listen(config.port, () => {
  console.log(`DAWLX API on http://localhost:${config.port}  [store: ${store.kind}]`);
  if (!config.isProd) {
    console.log(`Dev login, shop owner (admin): ${config.shopOwner?.email ?? '(set SHOP_OWNER_EMAIL)'} / ${config.shopOwner?.password ?? ''}`);
    console.log(`Dev login, service provider (super admin): ${config.adminEmail} / ${config.adminPassword}`);
  }
});
