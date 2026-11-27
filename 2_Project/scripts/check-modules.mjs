// Module H: static conflict hunt across all installed modules (no server needed).  Usage: node scripts/check-modules.mjs
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const rows = []; const add = (s, n, d = '') => rows.push([s, n, d]);
const dirs = (p) => (fs.existsSync(p) ? fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('.')).map((e) => e.name) : []);
const walk = (p) => (fs.existsSync(p) ? fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path.join(p, e.name))) : [path.join(p, e.name)])) : []);
const read = (f) => fs.readFileSync(f, 'utf8');
const feMods = dirs('src/modules'), beMods = dirs('server/src/modules');
add('INFO', 'installed front-end modules', feMods.join(', ') || '(none)');
add('INFO', 'installed back-end modules', beMods.join(', ') || '(none)');

// 1 duplicate public/admin route paths (a duplicate replaces a built-in on purpose; two modules claiming one path is a conflict)
const claims = new Map();
for (const m of feMods) {
  const f = `src/modules/${m}/index.tsx`; if (!fs.existsSync(f)) { add('FAIL', `module ${m} has no index.tsx`); continue; }
  const src = read(f);
  for (const [, kind, body] of src.matchAll(/(publicRoutes|adminRoutes)\s*:\s*\[([\s\S]*?)\]\s*,?\s*(?:adminNav|adminRoutes|publicRoutes|\}|$)/g))
    for (const [, p] of body.matchAll(/path:\s*['"`]([^'"`]*)['"`]/g)) { const k = `${kind === 'adminRoutes' ? '/admin/' : ''}${p}`.replace('//', '/'); claims.set(k, [...(claims.get(k) ?? []), m]); }
    if (/index:\s*true/.test(src) && /adminRoutes/.test(src)) claims.set('/admin (index)', [...(claims.get('/admin (index)') ?? []), m]);
}
const dup = [...claims].filter(([, v]) => new Set(v).size > 1);
add(dup.length ? 'FAIL' : 'PASS', 'no route path claimed by two modules', dup.map(([k, v]) => `${k}: ${v.join(' & ')}`).join('; '));

// 2 same API mount path or collection name in two backend modules
const mounts = new Map(), cols = new Map();
for (const m of beMods) for (const f of walk(`server/src/modules/${m}`).filter((x) => x.endsWith('.js'))) {
  const src = read(f);
  for (const [, p] of src.matchAll(/path:\s*['"`](\/api\/[^'"`]*)['"`]/g)) mounts.set(p, [...(mounts.get(p) ?? []), m]);
  for (const [, c] of src.matchAll(/collection\(\s*['"`]([a-z0-9_]+)['"`]\s*\)/g)) cols.set(c, [...(cols.get(c) ?? []), m]);
}
const clash = (map) => [...map].filter(([, v]) => new Set(v).size > 1).map(([k, v]) => `${k}: ${[...new Set(v)].join(' & ')}`);
add(clash(mounts).length ? 'FAIL' : 'PASS', 'no API path mounted by two modules', clash(mounts).join('; '));
add(clash(cols).length ? 'FAIL' : 'PASS', 'no collection name used by two modules', clash(cols).join('; '));
const reserved = [...mounts.keys()].filter((p) => p.startsWith('/api/leads') || p.startsWith('/api/auth'));
add(reserved.length ? 'FAIL' : 'PASS', 'no module mounts /api/leads or /api/auth', reserved.join(', '));

// 3 modules importing each other, hard-coded localhost, personal data in logs
const bad = [];
for (const m of feMods) for (const f of walk(`src/modules/${m}`).filter((x) => /\.(tsx?|css)$/.test(x))) {
  const src = read(f);
  for (const other of feMods.filter((o) => o !== m)) if (new RegExp(`from\\s+['"][^'"]*modules/${other}[/'"]|from\\s+['"]\\.\\./${other}[/'"]`).test(src)) bad.push(`${f} imports module ${other}`);
  if (/https?:\/\/(localhost|127\.0\.0\.1)/.test(src)) bad.push(`${f}: hard-coded localhost URL`);
}
for (const m of beMods) for (const f of walk(`server/src/modules/${m}`).filter((x) => x.endsWith('.js'))) {
  const src = read(f);
  for (const other of beMods.filter((o) => o !== m)) if (new RegExp(`from\\s+['"]\\.\\./${other}/`).test(src)) bad.push(`${f} imports module ${other}`);
  if (/console\.(log|info|warn|error)\([^)]*(email|phone|req\.body)/i.test(src)) bad.push(`${f}: logs request/personal data`);
}
add(bad.length ? 'FAIL' : 'PASS', 'modules are independent (no cross imports, localhost URLs or personal data in logs)', bad.join('; '));

// 4 global CSS selectors in module stylesheets (they would leak into the admin UI)
const leaks = [];
for (const m of feMods) for (const f of walk(`src/modules/${m}`).filter((x) => x.endsWith('.css'))) {
  const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
  const local = f.endsWith('.module.css');
  for (const [, , sel] of css.matchAll(/(^|\})\s*([^{}@]+)\{/g)) {
    for (const part of sel.split(',').map((s) => s.trim())) {
      if (/^(html|body|:root|\*|h[1-6]|a|p|button|input|select|textarea|label|table|ul|ol|li|img)(\s|:|\[|$|>|\+|~)/.test(part) && !(local && /^[.#]/.test(part))) leaks.push(`${f}: "${part}"`);
    }
  }
  if (!local) leaks.push(`${f}: plain .css file (use *.module.css so class names cannot clash)`);
}
add(leaks.length ? 'FAIL' : 'PASS', 'module CSS cannot leak (CSS Modules, no global element selectors)', [...new Set(leaks)].slice(0, 6).join('; '));

// 5 base files protected: only module D may change them
add('INFO', 'reminder', 'only Module D may edit server/src/middleware/auth.js, src/auth/AuthContext.tsx, src/pages/Login.tsx');

// 6 things that must not be in the zip
const junk = ['server/.env', 'node_modules', 'server/node_modules', 'dist', 'server/data'].filter((p) => fs.existsSync(p));
add(junk.length ? 'WARN' : 'PASS', 'no secrets or build output to share', junk.length ? `present locally (do not zip): ${junk.join(', ')}` : '');
const w = Math.max(...rows.map((r) => r[1].length));
for (const [s, n, d] of rows) console.log(`${s.padEnd(4)}  ${n.padEnd(w)}  ${d}`);
process.exit(rows.some((r) => r[0] === 'FAIL') ? 1 : 0);
