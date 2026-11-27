import { useMemo, useState } from 'react';
import { Eye, Plus, Search } from 'lucide-react';
import ProductArt from './ProductArt';
import { CATEGORY_LABEL, swatchOf, type LiveProduct } from '@/lib/types';
import { formatPrice } from '@/lib/format';

type Sort = 'featured' | 'price-asc' | 'price-desc' | 'name';
type Props = {
  products: LiveProduct[]; status: 'loading' | 'ready' | 'error'; category: string; setCategory: (c: string) => void;
  onOpen: (p: LiveProduct) => void; onQuickAdd: (p: LiveProduct) => void; onRetry: () => void; onEnquire: () => void;
};

export default function Collection({ products, status, category, setCategory, onOpen, onQuickAdd, onRetry, onEnquire }: Props) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('featured');
  const cats = useMemo(() => [...new Set(products.map((p) => p.category))], [products]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const xs = products.filter((p) => (!category || p.category === category) && (!t || `${p.name} ${p.description} ${p.colorName ?? ''} ${p.category}`.toLowerCase().includes(t)));
    const by: Record<Sort, (a: LiveProduct, b: LiveProduct) => number> = {
      featured: (a, b) => Number(b.isFeatured) - Number(a.isFeatured) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
      'price-asc': (a, b) => a.price - b.price, 'price-desc': (a, b) => b.price - a.price, name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...xs].sort(by[sort]);
  }, [products, q, category, sort]);

  return (
    <section className="section lx-collection" id="shop" aria-labelledby="shop-h">
      <div className="lx-wrap">
        <div className="lx-head reveal"><p className="eyebrow">The collection</p><h2 id="shop-h">Everything we make</h2></div>
        <div className="lx-toolbar reveal">
          <div className="lx-chips" role="group" aria-label="Filter by category">
            <button className={!category ? 'chip-f on' : 'chip-f'} aria-pressed={!category} onClick={() => setCategory('')}>All <i>{products.length}</i></button>
            {cats.map((c) => <button key={c} className={category === c ? 'chip-f on' : 'chip-f'} aria-pressed={category === c} onClick={() => setCategory(c)}>{CATEGORY_LABEL[c] ?? c} <i>{products.filter((p) => p.category === c).length}</i></button>)}
          </div>
          <div className="lx-tools">
            <label className="lx-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Search products</span><input type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <label className="lx-sort"><span className="sr-only">Sort</span><select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="featured">Featured</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="name">Name</option></select></label>
          </div>
        </div>
        <p className="lx-count" role="status">{status === 'ready' ? `${shown.length} ${shown.length === 1 ? 'piece' : 'pieces'}` : ''}</p>
        {status === 'loading' && <ul className="lx-grid">{[0, 1, 2, 3].map((i) => <li key={i} className="skeleton" aria-hidden="true" />)}</ul>}
        {status === 'error' && products.length === 0 && <p role="alert">We could not load the products right now. <button className="linklike dark" onClick={onRetry}>Try again</button> or <button className="linklike dark" onClick={onEnquire}>send an enquiry</button>.</p>}
        {status === 'ready' && shown.length === 0 && <p>No pieces match. <button className="linklike dark" onClick={() => { setQ(''); setCategory(''); }}>Clear filters</button></p>}
        <ul className="lx-grid">
          {shown.map((p, i) => (
            <li key={p.id} className="pcard reveal" style={{ transitionDelay: `${(i % 4) * 60}ms` }}>
              <button className="pcard-open" onClick={() => onOpen(p)} aria-label={`View ${p.name}`}>
                <span className="pcard-art"><ProductArt p={p} />{!p.inStock && <em className="oos">Out of stock</em>}{p.isFeatured && <em className="feat">Featured</em>}</span>
                <span className="pcard-meta">
                  <span className="pcard-name">{p.name}</span>
                  <span className="pcard-price">{formatPrice(p.price, p.currency)}</span>
                  <span className="pcard-sub"><i className="sw" style={{ background: swatchOf(p) }} />{p.colorName ?? CATEGORY_LABEL[p.category]}{p.isDemo ? ' · sample' : ''}</span>
                </span>
              </button>
              <div className="pcard-actions"><button onClick={() => onOpen(p)} aria-label={`Quick view ${p.name}`}><Eye size={16} /> Quick view</button><button onClick={() => onQuickAdd(p)} aria-label={`Add ${p.name} to bucket`}><Plus size={16} /> Bucket</button></div>
            </li>))}
        </ul>
      </div>
    </section>
  );
}
