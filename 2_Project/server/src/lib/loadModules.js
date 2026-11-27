// Drop-in backend modules: every folder server/src/modules/<name>/index.js (not starting with "_") is mounted automatically.
// A module's index.js must `export default function register(ctx) { return { path: '/api/<name>', router } }`.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function loadModules(ctx, dir) {
  if (!fs.existsSync(dir)) return [];
  const mods = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
    const file = path.join(dir, entry.name, 'index.js');
    if (!fs.existsSync(file)) continue;
    const mod = (await import(pathToFileURL(file).href)).default;
    if (typeof mod !== 'function') throw new Error(`Module ${entry.name}: index.js must export default function register(ctx)`);
    const { path: mount, router } = mod(ctx);
    if (!mount?.startsWith('/api/') || !router) throw new Error(`Module ${entry.name}: register() must return { path: '/api/...', router }`);
    if (mount === '/api/leads' || mount === '/api/auth') throw new Error(`Module ${entry.name}: ${mount} is reserved (Module E / auth)`);
    mods.push({ name: entry.name, path: mount, router });
  }
  return mods;
}
