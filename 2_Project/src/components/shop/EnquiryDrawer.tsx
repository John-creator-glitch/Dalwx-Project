import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Minus, Plus, Trash2, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { getAttribution, track } from '@/lib/track';
import { itemCount, itemTotal, type ItemKey, type ListItem } from '@/lib/enquiryList';
import type { LiveProduct } from '@/lib/types';

type Props = {
  open: boolean; items: ListItem[]; products: LiveProduct[];
  onClose: () => void; onRemove: (k: ItemKey) => void; onQty: (k: ItemKey, qty: number) => void;
  onChange: (k: ItemKey, patch: { size?: string; color?: string }) => void; onClear: () => void; onAsk: () => void;
};
type F = { name: string; email: string; phone: string; country: string; city: string; address: string; postcode: string; note: string; payment: 'cash_on_delivery' | 'bank_transfer' };
const EMPTY: F = { name: '', email: '', phone: '', country: '', city: '', address: '', postcode: '', note: '', payment: 'cash_on_delivery' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const money = (n: number, cur = 'USD') => (cur === 'USD' ? '$' : `${cur} `) + n.toFixed(2);

function check(f: F, consent: boolean) {
  const e: Record<string, string> = {};
  if (f.name.trim().length < 2) e.name = 'Enter your name.';
  if (!EMAIL.test(f.email.trim())) e.email = 'Enter an email like name@example.com.';
  if (f.phone.trim().length < 6) e.phone = 'Enter a phone number so the courier can reach you.';
  if (!f.country.trim()) e.country = 'Enter your country.';
  if (f.city.trim().length < 2) e.city = 'Enter your city.';
  if (f.address.trim().length < 8) e.address = 'Enter your full street address.';
  if (!consent) e.consent = 'We need your agreement to process this order request.';
  return e;
}

export default function EnquiryDrawer({ open, items, products, onClose, onRemove, onQty, onChange, onClear, onAsk }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<'bucket' | 'details' | 'done'>('bucket');
  const [f, setF] = useState<F>(EMPTY);
  const [consent, setConsent] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [touched, setTouched] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState<{ id: string; total: number; cur: string; count: number } | null>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  useEffect(() => { if (open && step === 'done' && items.length) setStep('bucket'); }, [open, step, items.length]);

  const errs = check(f, consent);
  const set = (k: keyof F) => (e: { target: { value: string } }) => { setErr(''); setF((s) => ({ ...s, [k]: e.target.value })); };
  const total = itemTotal(items);
  const cur = items.find((i) => i.currency)?.currency ?? 'USD';
  const unpriced = items.some((i) => !i.price);
  const productOf = (i: ListItem) => products.find((p) => p.id === i.id);

  const place = async (e: FormEvent) => {
    e.preventDefault(); setTouched(true);
    if (Object.keys(errs).length) { setTimeout(() => ref.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(), 0); return; }
    setBusy(true); setErr('');
    const attr = getAttribution();
    try {
      const r = await api.submitEnquiry({
        type: 'retail', name: f.name, email: f.email, phone: f.phone, country: f.country,
        message: f.note.trim() || 'Order request from the website bucket.',
        order: { items: items.map((i) => ({ productId: i.id, size: i.size, color: i.color, quantity: i.qty })), address: f.address, city: f.city, postcode: f.postcode || undefined, payment: f.payment },
        consentProcessing: consent, consentMarketing: marketing, source: attr.source, utm: attr.utm, website_url: '',
      });
      track('form_submit');
      setPlaced({ id: r.data.id, total, cur, count: itemCount(items) });
      onClear(); setF(EMPTY); setConsent(false); setMarketing(false); setTouched(false); setStep('done');
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : 'Could not send your order. Please try again.'); } finally { setBusy(false); }
  };

  const fld = (k: keyof F, label: string, o: { type?: string; auto?: string; opt?: boolean } = {}) => (
    <div className="f-field dr-f">
      <label htmlFor={`o-${k}`}>{label}{o.opt && <span className="opt"> (optional)</span>}</label>
      <input id={`o-${k}`} name={k} type={o.type ?? 'text'} autoComplete={o.auto} value={f[k]} onChange={set(k)} aria-invalid={touched && errs[k] ? true : undefined} aria-describedby={touched && errs[k] ? `oe-${k}` : undefined} />
      {touched && errs[k] && <p className="f-err" id={`oe-${k}`}>{errs[k]}</p>}
    </div>
  );

  return (
    <dialog ref={ref} className="drawer" aria-labelledby="dr-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="drawer-in">
        <header><h2 id="dr-title">{step === 'details' ? 'Delivery details' : step === 'done' ? 'Order request sent' : 'Your bucket'}</h2><button className="qv-x static" onClick={onClose} aria-label="Close"><X size={20} /></button></header>

        {step === 'done' && placed && (
          <div className="dr-done" role="status">
            <CheckCircle2 size={40} aria-hidden="true" />
            <p><b>Thank you. We have your order request.</b></p>
            <p>{placed.count} {placed.count === 1 ? 'piece' : 'pieces'}{placed.total ? ` · ${money(placed.total, placed.cur)} before delivery` : ''}</p>
            <p className="hint">Reference <b>DWLX-{placed.id.slice(0, 8).toUpperCase()}</b>. Nothing has been charged. We email you within 2 working days to confirm stock, delivery cost and the final total.</p>
            <button className="lx-btn lx-btn-solid" onClick={onClose}>Keep browsing</button>
          </div>
        )}

        {step === 'bucket' && (items.length === 0 ? <p className="hint">Nothing here yet. Open a piece, choose size and colour, and add it to your bucket. You can then place an order request right here. No payment is taken online.</p> : (
          <ul className="dr-list">{items.map((i) => {
            const p = productOf(i); const k = { id: i.id, size: i.size, color: i.color };
            const sizes = p?.sizes ?? []; const colors = p?.colors ?? [];
            return (
              <li key={`${i.id}|${i.size}|${i.color}`} className="dr-item">
                {i.image ? <img src={i.image} alt="" className="dr-img" /> : <span className="dr-img dr-sw" style={{ background: colors.find((c) => c.name === i.color)?.hex ?? p?.colorHex ?? '#d9d2c5' }} />}
                <div className="dr-body">
                  <div className="dr-top"><b>{i.name}</b><button onClick={() => onRemove(k)} aria-label={`Remove ${i.name}`}><Trash2 size={16} /></button></div>
                  <div className="dr-opts">
                    {sizes.length > 1 && <label>Size<select value={i.size ?? ''} onChange={(e) => onChange(k, { size: e.target.value || undefined })}>{!i.size && <option value="">Choose</option>}{sizes.map((s) => <option key={s}>{s}</option>)}</select></label>}
                    {colors.length > 1 && <label>Colour<select value={i.color ?? ''} onChange={(e) => onChange(k, { color: e.target.value || undefined })}>{!i.color && <option value="">Choose</option>}{colors.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>}
                    {sizes.length <= 1 && i.size && <small>Size {i.size}</small>}
                    {colors.length <= 1 && i.color && <small>{i.color}</small>}
                  </div>
                  <div className="dr-qty">
                    <div className="dr-step" role="group" aria-label={`Quantity of ${i.name}`}>
                      <button onClick={() => onQty(k, i.qty - 1)} disabled={i.qty <= 1} aria-label="One fewer"><Minus size={14} /></button>
                      <output aria-live="polite">{i.qty}</output>
                      <button onClick={() => onQty(k, i.qty + 1)} disabled={i.qty >= 99} aria-label="One more"><Plus size={14} /></button>
                    </div>
                    <span className="dr-line">{i.price ? money(i.price * i.qty, i.currency) : 'Price on request'}{i.price && i.qty > 1 ? <small> {money(i.price, i.currency)} each</small> : null}</span>
                  </div>
                  {p && p.moq > 1 && i.qty >= p.moq && <small className="dr-note">Wholesale-size quantity: we will confirm wholesale pricing.</small>}
                </div>
              </li>);
          })}</ul>
        ))}

        {step === 'details' && (
          <form className="dr-form" onSubmit={place} noValidate>
            {fld('name', 'Full name', { auto: 'name' })}
            {fld('email', 'Email', { type: 'email', auto: 'email' })}
            {fld('phone', 'Phone', { type: 'tel', auto: 'tel' })}
            {fld('country', 'Country', { auto: 'country-name' })}
            {fld('city', 'City', { auto: 'address-level2' })}
            {fld('address', 'Street address', { auto: 'street-address' })}
            {fld('postcode', 'Postcode', { auto: 'postal-code', opt: true })}
            <fieldset className="dr-pay"><legend>How will you pay?</legend>
              <label><input type="radio" name="pay" checked={f.payment === 'cash_on_delivery'} onChange={() => setF((s) => ({ ...s, payment: 'cash_on_delivery' }))} /> Cash on delivery</label>
              <label><input type="radio" name="pay" checked={f.payment === 'bank_transfer'} onChange={() => setF((s) => ({ ...s, payment: 'bank_transfer' }))} /> Bank transfer (we send details after we confirm)</label>
              <p className="hint">Nothing is charged on this site.</p>
            </fieldset>
            <div className="f-field dr-f"><label htmlFor="o-note">Note<span className="opt"> (optional)</span></label><textarea id="o-note" rows={2} value={f.note} onChange={set('note')} placeholder="Delivery time, gift note, questions" /></div>
            <label className="f-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={touched && errs.consent ? true : undefined} /><span>I agree that DAWLX uses these details to process and deliver this order. <em>(required)</em></span></label>
            {touched && errs.consent && <p className="f-err">{errs.consent}</p>}
            <label className="f-check"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} /><span>Send me news and offers by email. <em>(optional)</em></span></label>
            {err && <p className="f-err f-err-form" role="alert">{err}</p>}
          </form>
        )}

        {step !== 'done' && (
          <footer>
            {items.length > 0 && (
              <div className="dr-total"><span>Items total{unpriced ? ' (some prices to be confirmed)' : ''}</span><b>{total ? money(total, cur) : '—'}</b></div>
            )}
            {items.length > 0 && <p className="hint dr-hint">Delivery cost is added when we confirm. Nothing is charged online.</p>}
            {step === 'bucket' ? (
              <>
                <button className="lx-btn lx-btn-solid" disabled={!items.length || items.some((i) => { const p = productOf(i); return ((p?.sizes?.length ?? 0) > 1 && !i.size) || ((p?.colors?.length ?? 0) > 1 && !i.color); })} onClick={() => { track('cta_click', 'order_checkout'); setStep('details'); }}>Place order request · {itemCount(items) || ''} {itemCount(items) === 1 ? 'piece' : 'pieces'}</button>
                {items.length > 0 && <button className="linklike dark" onClick={onAsk}>Ask a question about these pieces instead</button>}
                {items.length > 0 && <button className="linklike dark" onClick={onClear}>Empty bucket</button>}
              </>
            ) : (
              <>
                <button className="lx-btn lx-btn-solid" disabled={busy || !items.length} onClick={(e) => place(e as unknown as FormEvent)}>{busy ? 'Sending…' : 'Send order request'}</button>
                <button className="linklike dark" onClick={() => setStep('bucket')}>Back to bucket</button>
              </>
            )}
          </footer>
        )}
      </div>
    </dialog>
  );
}
