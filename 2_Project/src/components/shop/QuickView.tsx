import { useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import ProductArt from './ProductArt';
import { CATEGORY_LABEL, swatchOf, type LiveProduct } from '@/lib/types';
import { formatPrice } from '@/lib/format';

export type Choice = { size?: string; color?: string; qty: number };
type Props = { product: LiveProduct | null; inList: (id: string, size?: string, color?: string) => boolean; onClose: () => void; onAdd: (p: LiveProduct, pick: Choice) => void; onEnquire: (p: LiveProduct, pick: Choice) => void };

// Native <dialog>: focus is trapped, Esc closes, and the page behind is inert. Focus returns to the card that opened it.
const p0Color = (p: LiveProduct) => (p.colors && p.colors.length === 1 ? p.colors[0].name : undefined);
export default function QuickView({ product, inList, onClose, onAdd, onEnquire }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState<string | undefined>();
  const [color, setColor] = useState<string | undefined>();
  const [qty, setQty] = useState(1);
  const [photo, setPhoto] = useState(0);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (product && !d.open) { setSize(undefined); setColor(p0Color(product)); setQty(1); setPhoto(0); d.showModal(); document.documentElement.style.overflow = 'hidden'; }
    if (!product && d.open) d.close();
    return () => { document.documentElement.style.overflow = ''; };
  }, [product]);
  const p = product;
  const needSize = !!p?.sizes && p.sizes.length > 1 && !size;
  const needColor = !!p?.colors && p.colors.length > 1 && !color;
  const need = needSize ? 'size' : needColor ? 'colour' : '';
  const pick = { size, color, qty };
  const added = !!p && inList(p.id, size, color);
  return (
    <dialog ref={ref} className="qv" aria-labelledby="qv-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {p && (
        <div className="qv-in">
          <button className="qv-x" onClick={onClose} aria-label="Close"><X size={20} /></button>
          <div className="qv-art"><ProductArt p={p} eager src={p.images[photo]} />{p.images.length > 1 && <div className="qv-thumbs">{p.images.map((u, i) => <button key={u} type="button" aria-label={`Photo ${i + 1}`} aria-pressed={photo === i} className={photo === i ? 'on' : ''} onClick={() => setPhoto(i)}><img src={u} alt="" /></button>)}</div>}</div>
          <div className="qv-info">
            <p className="eyebrow">{CATEGORY_LABEL[p.category] ?? p.category}{p.isDemo && <span className="tag-sample">Sample item</span>}</p>
            <h2 id="qv-title">{p.name}</h2>
            <p className="qv-price">{formatPrice(p.price, p.currency)}{p.price ? <small> / {p.unit} · indicative</small> : null}</p>
            {p.description && <p className="qv-desc">{p.description}</p>}
            <dl className="qv-facts">
              {!(p.colors && p.colors.length > 1) && <div><dt>Colour</dt><dd><i className="sw" style={{ background: swatchOf(p) }} />{p.colorName ?? 'See photo'}</dd></div>}
              <div><dt>Availability</dt><dd>{p.inStock ? 'In stock' : 'Out of stock'}</dd></div>
              {p.moq > 1 && <div><dt>Wholesale minimum</dt><dd>{p.moq} pieces</dd></div>}
            </dl>
            {p.sizes && p.sizes.length > 1 && (
              <fieldset className="sizes"><legend>Size</legend>
                {p.sizes.map((s) => <button key={s} type="button" aria-pressed={size === s} className={size === s ? 'size on' : 'size'} onClick={() => setSize(s)}>{s}</button>)}
              </fieldset>
            )}
            {p.colors && p.colors.length > 1 && (
              <fieldset className="sizes"><legend>Colour{color ? `: ${color}` : ''}</legend>
                {p.colors.map((c) => <button key={c.name} type="button" aria-label={c.name} title={c.name} aria-pressed={color === c.name} className={color === c.name ? 'cswatch on' : 'cswatch'} style={{ background: c.hex }} onClick={() => setColor(c.name)} />)}
              </fieldset>
            )}
            <div className="qv-qty"><span>Quantity</span>
              <div className="dr-step" role="group" aria-label="Quantity">
                <button type="button" onClick={() => setQty((n) => Math.max(1, n - 1))} disabled={qty <= 1} aria-label="One fewer"><Minus size={14} /></button>
                <output aria-live="polite">{qty}</output>
                <button type="button" onClick={() => setQty((n) => Math.min(99, n + 1))} disabled={qty >= 99} aria-label="One more"><Plus size={14} /></button>
              </div>
              {p.price ? <b>{formatPrice(p.price * qty, p.currency)}</b> : null}
            </div>
            <div className="qv-cta">
              <button className="lx-btn lx-btn-solid" disabled={!!need || !p.inStock} onClick={() => onAdd(p, pick)}>{added ? <><Check size={16} /> In bucket · add {qty} more</> : <><Plus size={16} /> Add to bucket</>}</button>
              <button className="lx-btn lx-btn-line" disabled={!!need} onClick={() => onEnquire(p, pick)}>Ask a question about this piece</button>
            </div>
            {need && <p className="hint" role="status">Choose a {need} first.</p>}
            <p className="hint">Add to bucket, then place an order request from your bucket. No payment is taken online: we confirm stock, delivery and total by email, and you pay on delivery or by bank transfer.</p>
          </div>
        </div>
      )}
    </dialog>
  );
}
