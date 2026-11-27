// Module B: product catalogue. Public read (active products), admin-only write.
// Ported from the team's Mongoose backend idea, rewritten to the DAWLX module contract.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';

const CATEGORIES = ['hoodies', 'tees', 'jeans', 'jackets', 'accessories'];
// Uploaded photos live in UPLOAD_DIR (default data/uploads) under random names and are served by this module only.
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || 'data/uploads');
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_IMAGES = 6;
const FILE_RE = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
const URL_PREFIX = '/api/products/files/';
// Decide the type from the file's first bytes, never from the file name or the Content-Type the browser claims.
function sniff(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const ownFile = (url) => (typeof url === 'string' && url.startsWith(URL_PREFIX) && FILE_RE.test(url.slice(URL_PREFIX.length)) ? url.slice(URL_PREFIX.length) : null);
const removeFile = (url) => { const f = ownFile(url); if (f) fs.rm(path.join(UPLOAD_DIR, f), { force: true }, () => {}); };

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Sample catalogue (all flagged isDemo). name, category, description, price, moq, colour hex, colour name, sizes, order, featured, image
const SIZES = ['S', 'M', 'L', 'XL'];
const WAIST = ['28', '30', '32', '34', '36'];
// A few demo colour options so the bucket can ask for a colour. Staff edit these per product in the admin area.
const COLORS = {
  'Heavyweight Hoodie': [['Denim indigo', '#2b3f7a'], ['Charcoal', '#1c1c1f'], ['Sand', '#cdbfa6']],
  'Zip Hoodie': [['Charcoal', '#1c1c1f'], ['Forest', '#2f4a3a']],
  'Everyday Tee': [['Off white', '#e9ebf0'], ['Black', '#1c1c1f'], ['Sage', '#9aa68f']],
  'Boxy Tee': [['Washed black', '#1c1c1f'], ['Stone', '#b9b3a7']],
  'Suede Trucker Jacket': [['Tobacco', '#8a5230'], ['Black', '#1c1c1f']],
  'Wool Overshirt': [['Slate', '#4b4f55'], ['Oat', '#d8cdb8']],
};
const seed = () => [
  ['Heavyweight Hoodie', 'hoodies', 'Brushed-back cotton fleece, oversized fit.', 48, 120, '#2b3f7a', 'Denim indigo', SIZES, 10, true, ['https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=1000&q=80', 'https://images.unsplash.com/photo-1509967419530-da38b4704bc6?auto=format&fit=crop&w=1000&q=80']],
  ['Zip Hoodie', 'hoodies', 'Full-zip fleece with a boxy cut and ribbed cuffs.', 52, 120, '#1c1c1f', 'Charcoal', SIZES, 11, false, ['https://images.unsplash.com/photo-1578768079052-aa76e520036c?auto=format&fit=crop&w=1000&q=80', 'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=1000&q=80']],
  ['Everyday Tee', 'tees', 'Midweight cotton jersey, pre-washed.', 14, 300, '#e9ebf0', 'Off white', SIZES, 20, false, ['https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=1000&q=80', 'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?auto=format&fit=crop&w=1000&q=80']],
  ['Boxy Tee', 'tees', 'Dropped shoulder, heavier 220 gsm jersey.', 18, 300, '#1c1c1f', 'Washed black', SIZES, 21, false, ['https://images.unsplash.com/photo-1618354691373-d851c5c3a990?auto=format&fit=crop&w=1000&q=80', 'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=1000&q=80']],
  ['Straight Denim Jeans', 'jeans', '12 oz denim, straight leg.', 32, 150, '#3a5a9a', 'Mid wash', WAIST, 30, false, ['https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=1000&q=80', 'https://images.unsplash.com/photo-1542272604-780c96856592?auto=format&fit=crop&w=1000&q=80']],
  ['Wide-Leg Jeans', 'jeans', 'Relaxed wide leg in rigid denim.', 36, 150, '#202b44', 'Raw indigo', WAIST, 31, false, ['https://images.unsplash.com/photo-1576995853123-5a10305d93c0?auto=format&fit=crop&w=1000&q=80', 'https://images.unsplash.com/photo-1604176354204-9268737828e4?auto=format&fit=crop&w=1000&q=80']],
  ['Suede Trucker Jacket', 'jackets', 'Soft suede, snap front, relaxed through the shoulder.', 189, 40, '#8a5230', 'Tobacco', SIZES, 40, true, ['https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=1000&q=80', 'https://images.unsplash.com/photo-1495105787522-5334e3ffa0ef?auto=format&fit=crop&w=1000&q=80']],
  ['Wool Overshirt', 'jackets', 'Heavy wool blend overshirt, one chest pocket.', 74, 60, '#4b4f55', 'Slate', SIZES, 41, false, ['https://images.unsplash.com/photo-1544441893-675973e31985?auto=format&fit=crop&w=1000&q=80', 'https://images.unsplash.com/photo-1516257984-b1b4d707412e?auto=format&fit=crop&w=1000&q=80']],
  ['Rib Beanie', 'accessories', 'Fine rib knit, one size.', 9, 200, '#1c1c1f', 'Black', ['One size'], 50, false, ['https://images.unsplash.com/photo-1576871337622-98d48d1cf531?auto=format&fit=crop&w=1000&q=80']],
  ['Canvas Tote', 'accessories', 'Heavy canvas tote, reinforced handles.', 11, 200, '#d8cfbf', 'Natural', ['One size'], 51, false, ['https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=1000&q=80']],
].map(([name, category, description, price, moq, colorHex, colorName, sizes, sortOrder, isFeatured, images]) => ({
  name, slug: slugify(name), colors: (COLORS[name] ?? []).map(([n, hex]) => ({ name: n, hex })), category, description, tags: [category], images: Array.isArray(images) ? images : (images ? [images] : []), price, currency: 'USD', unit: 'piece', colorHex, colorName, sizes, sortOrder,
  moq, inStock: true, isActive: true, isFeatured: !!isFeatured, isDemo: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
}));

export default function register({ config, collection, requireAuth, requireRole, z, notFound, HttpError }) {
  const adminOnly = [requireAuth, ...(requireRole ? [requireRole('admin')] : [])]; // sales staff can read, not edit, the catalogue
  const products = collection('products');
  const router = Router();
  // Live data: browsers and proxies must never keep an old copy of the catalogue.
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // Only these fields can be written (no mass assignment). Image links must be http(s) or a site path.
  const imageUrl = z.string().trim().max(500).refine((u) => /^(https?:\/\/|\/)/.test(u), { error: 'Image must be an http(s) link or a /path' });
  // Fields WITHOUT defaults: zod 4 `.partial()` keeps `.default()`, which would silently reset price, tags, etc. on every PATCH.
  const fields = z.object({
    name: z.string().trim().min(2).max(120),
    category: z.enum(CATEGORIES),
    description: z.string().trim().max(2000),
    tags: z.array(z.string().trim().min(1).max(30)).max(10),
    images: z.array(imageUrl).max(6),
    price: z.number().min(0).max(100000),
    unit: z.string().trim().min(1).max(20),
    moq: z.number().int().min(1).max(1_000_000),
    inStock: z.boolean(),
    isActive: z.boolean(),
    isFeatured: z.boolean(),
    // used by the website's 3D showroom and product cards
    colorHex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, { error: 'Use a colour like #2b3f7a' }),
    colorName: z.string().trim().max(30),
    sizes: z.array(z.string().trim().min(1).max(8)).max(12),
    // extra colour choices the visitor can pick in the bucket (the main colour above is used when this is empty)
    colors: z.array(z.object({ name: z.string().trim().min(1).max(30), hex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, { error: 'Use a colour like #2b3f7a' }) })).max(8),
    sortOrder: z.number().int().min(0).max(100000),
  });
  const createSchema = fields.extend({
    description: fields.shape.description.default(''), tags: fields.shape.tags.default([]), images: fields.shape.images.default([]),
    price: fields.shape.price.default(0), unit: fields.shape.unit.default('piece'), moq: fields.shape.moq.default(1),
    inStock: fields.shape.inStock.default(true), isActive: fields.shape.isActive.default(true), isFeatured: fields.shape.isFeatured.default(false),
    colorHex: fields.shape.colorHex.default('#2b3f7a'), colorName: fields.shape.colorName.default(''), sizes: fields.shape.sizes.default([]), colors: fields.shape.colors.default([]), sortOrder: fields.shape.sortOrder.default(100),
  }).strict();
  const updateSchema = fields.partial().strict();

  let seeded;
  const ensureSeed = () => (seeded ??= (async () => {
    if (config.seedDemo && (await products.count()) === 0) await products.insertMany(seed());
  })());

  const bySort = (a, b) => b.isFeatured - a.isFeatured || (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.name.localeCompare(b.name);
  // Older records may lack the newer fields: fill them so the website never sees undefined.
  const view = (p) => ({ ...p, sizes: p.sizes ?? [], colors: Array.isArray(p.colors) && p.colors.length ? p.colors : p.colorName ? [{ name: p.colorName, hex: p.colorHex }] : [], colorName: p.colorName ?? '', sortOrder: p.sortOrder ?? 100, isDemo: !!p.isDemo, availability: p.inStock ? 'in_stock' : 'out_of_stock' });
  // Change marker: the website skips re-rendering when it has not changed.
  const versionOf = (items) => `${items.length}#${items.reduce((m, p) => (p.updatedAt > m ? p.updatedAt : m), '')}`;
  const publicView = view;

  router.get('/', async (req, res) => {
    await ensureSeed();
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase().slice(0, 60) : '';
    const cat = typeof req.query.category === 'string' ? req.query.category : '';
    // plain substring match: user input is never turned into a RegExp
    const items = (await products.all())
      .filter((p) => p.isActive && (!cat || p.category === cat) && (!q || `${p.name} ${p.description} ${p.tags.join(' ')}`.toLowerCase().includes(q)))
      .sort(bySort).map(publicView);
    res.json({ data: items, meta: { total: items.length, version: versionOf(items) } });
  });
  router.get('/admin/all', requireAuth, async (_req, res) => {
    await ensureSeed();
    const items = (await products.all()).sort(bySort).map(view);
    res.json({ data: items, meta: { total: items.length } });
  });
  router.get('/:id', async (req, res) => {
    const p = await products.get(req.params.id);
    if (!p || !p.isActive) throw notFound('Product');
    res.json({ data: publicView(p) });
  });
  router.post('/', ...adminOnly, async (req, res) => {
    await ensureSeed();
    const body = createSchema.parse(req.body);
    const now = new Date().toISOString();
    const p = await products.insert({ ...body, slug: slugify(body.name), currency: 'USD', isDemo: false, createdAt: now, updatedAt: now });
    res.status(201).json({ data: view(p) });
  });
  router.patch('/:id', ...adminOnly, async (req, res) => {
    const cur = await products.get(req.params.id);
    if (!cur) throw notFound('Product');
    const body = updateSchema.parse(req.body);
    if (!Object.keys(body).length) throw new HttpError(400, 'VALIDATION_ERROR', 'Nothing to update.');
    const next = { ...cur, ...body, slug: body.name ? slugify(body.name) : cur.slug, updatedAt: new Date().toISOString() };
    res.json({ data: view(await products.save(next)) });
  });
  // Photos: raw image body (PUT), admin only. JPEG, PNG or WebP, up to 3 MB, up to 6 per product.
  router.put('/:id/images', ...adminOnly, express.raw({ type: Object.values(MIME), limit: MAX_BYTES }), async (req, res) => {
    const p = await products.get(req.params.id);
    if (!p) throw notFound('Product');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(415, 'UNSUPPORTED_MEDIA', 'Send a JPEG, PNG or WebP image.');
    const ext = sniff(req.body);
    if (!ext) throw new HttpError(415, 'UNSUPPORTED_MEDIA', 'This file is not a JPEG, PNG or WebP image.');
    if (p.images.length >= MAX_IMAGES) throw new HttpError(400, 'TOO_MANY_IMAGES', `A product can have at most ${MAX_IMAGES} photos.`);
    const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOAD_DIR, name), req.body);
    p.images.push(URL_PREFIX + name); p.updatedAt = new Date().toISOString();
    res.status(201).json({ data: view(await products.save(p)) });
  });
  router.delete('/:id/images/:name', ...adminOnly, async (req, res) => {
    const p = await products.get(req.params.id);
    if (!p) throw notFound('Product');
    const url = URL_PREFIX + req.params.name;
    if (!p.images.includes(url)) throw notFound('Image');
    p.images = p.images.filter((x) => x !== url); p.updatedAt = new Date().toISOString();
    removeFile(url);
    res.json({ data: view(await products.save(p)) });
  });
  router.get('/files/:name', (req, res, next) => {
    const m = FILE_RE.exec(req.params.name);
    if (!m) return next(notFound('Image'));
    res.set({ 'Content-Type': MIME[m[1]], 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.sendFile(path.join(UPLOAD_DIR, req.params.name), (err) => { if (err && !res.headersSent) next(notFound('Image')); });
  });

  router.delete('/:id', ...adminOnly, async (req, res) => {
    const cur = await products.get(req.params.id);
    if (!(await products.remove(req.params.id))) throw notFound('Product');
    (cur?.images ?? []).forEach(removeFile);
    res.json({ data: { id: req.params.id } });
  });

  return { path: '/api/products', router };
}
