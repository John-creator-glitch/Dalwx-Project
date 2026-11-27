// Module B (admin): product catalogue. Public page: /shop. Data: /api/products (server/src/modules/products).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Shirt } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { apiRequest, ApiError, tokenStore } from '@/lib/api';
import { announceProductsChanged } from '@/lib/liveProducts';
import type { DawlxModule } from '../types';

type Product = { id: string; name: string; category: string; description: string; price: number; moq: number; images: string[]; inStock: boolean; isActive: boolean; isFeatured: boolean; isDemo: boolean; colorHex?: string; colorName?: string; colors?: { name: string; hex: string }[]; sizes?: string[]; sortOrder?: number };
const CATS = ['hoodies', 'tees', 'jeans', 'jackets', 'accessories'];
const blank = { name: '', category: 'hoodies', description: '', price: '', moq: '1', image: '', colorHex: '#2b3f7a', colorName: '', colors: '', sizes: '', sortOrder: '100' };
const toForm = (p: Product) => ({ name: p.name, category: p.category, description: p.description, price: String(p.price), moq: String(p.moq), image: p.images[0] ?? '', colorHex: p.colorHex ?? '#2b3f7a', colorName: p.colorName ?? '', colors: (p.colors ?? []).map((c) => `${c.name}:${c.hex}`).join(', '), sizes: (p.sizes ?? []).join(', '), sortOrder: String(p.sortOrder ?? 100) });

function AdminProducts() {
  const [items, setItems] = useState<Product[]>([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<Product | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => { apiRequest<{ data: Product[] }>('/api/products/admin/all').then((r) => setItems(r.data)).catch((e: ApiError) => setError(e.message)); }, []);
  useEffect(load, [load]);
  // Every successful write tells open website tabs to refresh straight away.
  const done = () => { announceProductsChanged(); load(); };

  const save = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true);
    const body = {
      name: form.name, category: form.category, description: form.description, price: Number(form.price) || 0, moq: Number(form.moq) || 1,
      images: form.image ? [form.image] : [], colorHex: form.colorHex, colorName: form.colorName,
      colors: form.colors.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [n, h] = x.split(':'); return { name: (n ?? '').trim(), hex: (h ?? '').trim() }; }),
      sizes: form.sizes.split(',').map((x) => x.trim()).filter(Boolean), sortOrder: Number(form.sortOrder) || 0,
    };
    try {
      if (editing) await apiRequest(`/api/products/${editing.id}`, { method: 'PATCH', body });
      else await apiRequest('/api/products', { method: 'POST', body });
      setForm(blank); setEditing(null); done();
    } catch (err) { setError(err instanceof ApiError ? (err.details?.[0] ? `${err.details[0].field}: ${err.details[0].message}` : err.message) : 'Could not save.'); } finally { setSaving(false); }
  };
  const patch = (p: Product, body: Partial<Product>) => apiRequest(`/api/products/${p.id}`, { method: 'PATCH', body }).then(done).catch((e: ApiError) => setError(e.message));
  const upload = async (p: Product, file: File | undefined) => {
    if (!file) return;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Choose a JPEG, PNG or WebP image.'); return; }
    if (file.size > 3 * 1024 * 1024) { setError('That image is over 3 MB. Please use a smaller one.'); return; }
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/products/${p.id}/images`, { method: 'PUT', headers: { 'Content-Type': file.type, Authorization: `Bearer ${tokenStore.get()}` }, body: file });
      if (!res.ok) throw new ApiError(res.status, 'UPLOAD', (await res.json().catch(() => ({})))?.error?.message ?? 'Upload failed');
      load();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Upload failed.'); }
  };
  const removePhoto = (p: Product, url: string) => apiRequest(`/api/products/${p.id}/images/${url.split('/').pop()}`, { method: 'DELETE' }).then(load).catch((e: ApiError) => setError(e.message));
  const del = (p: Product) => { if (window.confirm(`Delete "${p.name}"?`)) apiRequest(`/api/products/${p.id}`, { method: 'DELETE' }).then(done).catch((e: ApiError) => setError(e.message)); };
  const edit = (p: Product) => { setEditing(p); setForm(toForm(p)); setError(''); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const live = items.filter((p) => p.isActive).length;

  return (
    <>
      <header className="page-head"><div><h1>Products</h1><p className="muted">What you change here appears on the website within seconds. The 3D showroom uses each product’s category and colour.</p></div>
        <a className="btn" href="/" target="_blank" rel="noopener noreferrer">View website</a></header>
      <p className="banner">{live} of {items.length} products are visible on the website.{items.some((p) => p.isDemo) && ' Sample products are marked “Sample”.'}</p>
      {error && <p className="banner" role="alert">{error}</p>}
      <section className="card">
        <h2>{editing ? `Edit “${editing.name}”` : 'Add product'}</h2>
        <form onSubmit={save} className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <label>Name<input required minLength={2} value={form.name} onChange={set('name')} /></label>
          <label>Category (hoodies, tees and jeans get a 3D model)<select value={form.category} onChange={set('category')}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Price (USD, 0 = “Ask for price”)<input type="number" min={0} step="0.01" value={form.price} onChange={set('price')} /></label>
          <label>Min. order qty<input type="number" min={1} value={form.moq} onChange={set('moq')} /></label>
          <label>Colour (3D model)<input type="color" value={form.colorHex} onChange={set('colorHex')} style={{ minHeight: 44, padding: 3 }} /></label>
          <label>Colour name<input maxLength={30} value={form.colorName} onChange={set('colorName')} /></label>
          <label>Colour choices (Name:#hex, comma separated)<input placeholder="Black:#1c1c1f, Sand:#cdbfa6" value={form.colors} onChange={set('colors')} /></label>
          <label>Sizes (comma separated)<input placeholder="S, M, L, XL" value={form.sizes} onChange={set('sizes')} /></label>
          <label>Order (small = first)<input type="number" min={0} value={form.sortOrder} onChange={set('sortOrder')} /></label>
          <label>Image link (optional)<input type="url" placeholder="https://…" value={form.image} onChange={set('image')} /></label>
          <label style={{ flexBasis: '100%' }}>Description<input value={form.description} onChange={set('description')} /></label>
          <button className="btn primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add product'}</button>
          {editing && <button type="button" className="btn ghost" onClick={() => { setEditing(null); setForm(blank); }}>Cancel</button>}
        </form>
      </section>
      <section className="card flush">
        <div className="table-wrap"><table>
          <thead><tr><th>Product</th><th>Photos</th><th>Category</th><th>Price</th><th>MOQ</th><th>Visible</th><th></th></tr></thead>
          <tbody>{items.map((p) => (
            <tr key={p.id}>
              <td><i aria-hidden="true" style={{ display: 'inline-block', width: 18, height: 18, borderRadius: 5, border: '1px solid #0003', background: p.colorHex ?? '#2b3f7a', verticalAlign: 'middle', marginRight: 8 }} /><b>{p.name}</b>{p.isDemo && <em> · Sample</em>}<br /><span className="muted small">{p.description}</span></td>
              <td>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {p.images.map((u) => (
                    <span key={u} style={{ position: 'relative' }}>
                      <img src={u} alt="" width={40} height={40} style={{ objectFit: 'cover', borderRadius: 4 }} />
                      {u.startsWith('/api/products/files/') && <button type="button" aria-label={`Remove photo from ${p.name}`} onClick={() => removePhoto(p, u)} style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: 9, border: 0, background: '#111', color: '#fff', cursor: 'pointer', lineHeight: 1 }}>×</button>}
                    </span>))}
                  {p.images.length < 6 && <label className="btn ghost" style={{ cursor: 'pointer' }}>Add photo<input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Upload photo for ${p.name}`} hidden onChange={(e) => { void upload(p, e.target.files?.[0]); e.target.value = ''; }} /></label>}
                </div>
              </td>
              <td>{p.category}</td><td>${p.price}</td><td>{p.moq}</td>
              <td><input type="checkbox" checked={p.isActive} aria-label={`${p.name} visible`} onChange={(e) => patch(p, { isActive: e.target.checked })} /></td>
              <td><button className="btn ghost" onClick={() => edit(p)}>Edit<span className="sr"> {p.name}</span></button> <button className="btn ghost" onClick={() => del(p)}>Delete</button></td>
            </tr>))}
            {!items.length && <tr><td colSpan={7} className="muted">No products yet.</td></tr>}
          </tbody>
        </table></div>
      </section>
    </>
  );
}

const wrap = { maxWidth: 1000, margin: '0 auto', padding: '48px 16px', fontFamily: 'inherit' } as const;

function ProductPage() {
  const { id = '' } = useParams();
  const [p, setP] = useState<Product | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { apiRequest<{ data: Product }>(`/api/products/${id}`, { auth: false }).then((r) => setP(r.data)).catch(() => setError('This product is not available.')); }, [id]);
  if (error) return <main style={wrap}><p role="alert">{error}</p><p><Link to="/shop">← Back to catalogue</Link></p></main>;
  if (!p) return <main style={wrap}><p>Loading…</p></main>;
  return (
    <main style={wrap}>
      <p><Link to="/shop">← Back to catalogue</Link></p>
      <h1>{p.name}{p.isDemo && <small> (sample)</small>}</h1>
      {p.images[0] && <img src={p.images[0]} alt={p.name} style={{ maxWidth: 420, width: '100%' }} />}
      <p>{p.description}</p>
      <dl><dt>Category</dt><dd>{p.category}</dd><dt>Indicative price</dt><dd>${p.price} / piece</dd><dt>Minimum order</dt><dd>{p.moq} pieces</dd><dt>Availability</dt><dd>{p.inStock ? 'In stock' : 'Out of stock'}</dd></dl>
      <p><a href="/#enquire">Enquire about this product</a></p>
    </main>
  );
}

const mod: DawlxModule = {
  name: 'products',
  publicRoutes: [{ path: '/shop', element: <Navigate to="/#shop" replace /> }, { path: '/shop/:id', element: <ProductPage /> }],
  adminRoutes: [{ path: 'products', element: <AdminProducts /> }],
  adminNav: [{ to: '/admin/products', label: 'Products', icon: <Shirt size={18} />, adminOnly: true }],
};
export default mod;
