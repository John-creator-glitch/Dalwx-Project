import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { api, ApiError } from '@/lib/api';
import { getAttribution, track } from '@/lib/track';
import type { LiveProduct } from '@/lib/types';

export type Intent = { type: 'retail' | 'wholesale'; product: string; nonce: number; message?: string };

type Values = { name: string; email: string; phone: string; company: string; country: string; quantity: string; productInterest: string; message: string };
const EMPTY: Values = { name: '', email: '', phone: '', company: '', country: '', quantity: '', productInterest: '', message: '' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(v: Values, type: Intent['type'], consent: boolean) {
  const e: Record<string, string> = {};
  if (v.name.trim().length < 2) e.name = 'Please enter your name.';
  if (!EMAIL.test(v.email.trim())) e.email = 'Enter an email address like name@example.com.';
  if (v.message.trim().length < 5) e.message = 'Tell us a little about what you need (at least 5 characters).';
  if (type === 'wholesale') {
    if (!v.company.trim()) e.company = 'Required for wholesale enquiries.';
    if (!v.country.trim()) e.country = 'Required for wholesale enquiries.';
    if (!(Number(v.quantity) >= 1)) e.quantity = 'Enter your estimated order size.';
  }
  if (!consent) e.consentProcessing = 'We need your agreement to reply to your enquiry.';
  return e;
}

// `products` is the live published list from the API, so the dropdown always matches what the website shows.
export default function EnquiryForm({ intent, products }: { intent: Intent; products: LiveProduct[] }) {
  const [type, setType] = useState<Intent['type']>('retail');
  const [v, setV] = useState<Values>(EMPTY);
  const [consent, setConsent] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverErrs, setServerErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const started = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);

  // A product card or the wholesale strip was pressed: preset the form and move focus into it.
  useEffect(() => {
    if (intent.nonce === 0) return;
    setType(intent.type);
    if (intent.product) setV((s) => ({ ...s, productInterest: intent.product }));
    if (intent.message) setV((s) => ({ ...s, message: intent.message ?? '' }));
    setDone(false);
    const t = setTimeout(() => formRef.current?.querySelector<HTMLInputElement>('input[name=name]')?.focus({ preventScroll: true }), 450);
    return () => clearTimeout(t);
  }, [intent]);
  useEffect(() => { if (done) doneRef.current?.focus(); }, [done]);

  const errs = { ...validate(v, type, consent), ...serverErrs };
  const set = (k: keyof Values) => (e: { target: { value: string } }) => { setServerErrs({}); setV((s) => ({ ...s, [k]: e.target.value })); };
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));
  const onFocus = () => { if (!started.current) { started.current = true; track('form_start'); } };
  const show = (k: string) => (touched[k] || touched._all ? errs[k] : undefined);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ _all: true });
    if (Object.keys(validate(v, type, consent)).length) {
      setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(), 0);
      return;
    }
    setBusy(true); setServerErrs({});
    const attr = getAttribution();
    try {
      await api.submitEnquiry({
        type, name: v.name, email: v.email, phone: v.phone, company: v.company, country: v.country,
        quantity: v.quantity ? Number(v.quantity) : undefined, productInterest: v.productInterest, productId: products.find((p) => p.name === v.productInterest)?.id, message: v.message,
        consentProcessing: consent, consentMarketing: marketing, source: attr.source, utm: attr.utm, website_url: '',
      });
      track('form_submit');
      setDone(true); setV(EMPTY); setConsent(false); setMarketing(false); setTouched({}); started.current = false;
    } catch (err) {
      if (err instanceof ApiError) setServerErrs({ ...Object.fromEntries((err.details ?? []).map((d) => [d.field, d.message])), _form: err.message });
    } finally { setBusy(false); }
  };

  if (done) {
    return (
      <div className="form-done" ref={doneRef} tabIndex={-1} role="status">
        <CheckCircle2 size={40} aria-hidden="true" />
        <h3>Thank you, we have your enquiry</h3>
        <p>A member of the DAWLX team will reply to the email address you gave us. We aim to reply within 2 working days.</p>
        <button className="s-btn s-btn-ghost" onClick={() => setDone(false)}>Send another enquiry</button>
      </div>
    );
  }

  const field = (k: keyof Values, label: string, opts: { type?: string; required?: boolean; auto?: string; mode?: 'numeric' | 'tel' | 'email'; hint?: string } = {}) => (
    <div className="f-field">
      <label htmlFor={`f-${k}`}>{label}{opts.required ? '' : <span className="opt"> (optional)</span>}</label>
      <input id={`f-${k}`} name={k} type={opts.type ?? 'text'} value={v[k]} onChange={set(k)} onBlur={blur(k)} onFocus={onFocus}
        autoComplete={opts.auto} inputMode={opts.mode} min={opts.type === 'number' ? 1 : undefined}
        aria-invalid={show(k) ? true : undefined} aria-describedby={show(k) ? `e-${k}` : undefined} />
      {show(k) && <p className="f-err" id={`e-${k}`}>{errs[k]}</p>}
    </div>
  );

  return (
    <form className="enq" ref={formRef} onSubmit={submit} noValidate>
      <div className="seg2" role="group" aria-label="What are you looking for?">
        <button type="button" aria-pressed={type === 'retail'} onClick={() => setType('retail')}>For myself</button>
        <button type="button" aria-pressed={type === 'wholesale'} onClick={() => setType('wholesale')}>Wholesale</button>
      </div>
      <div className="f-row">{field('name', 'Your name', { required: true, auto: 'name' })}{field('email', 'Email', { required: true, type: 'email', auto: 'email', mode: 'email' })}</div>
      {type === 'wholesale' && (
        <div className="f-row f-row3">
          {field('company', 'Business name', { required: true, auto: 'organization' })}
          {field('country', 'Destination country', { required: true, auto: 'country-name' })}
          {field('quantity', 'Estimated order size', { required: true, type: 'number', mode: 'numeric' })}
        </div>
      )}
      <div className="f-row">
        <div className="f-field">
          <label htmlFor="f-product">Product<span className="opt"> (optional)</span></label>
          <select id="f-product" value={v.productInterest} onChange={set('productInterest')} onFocus={onFocus}>
            <option value="">Not sure yet</option>{products.map((p) => <option key={p.id}>{p.name}</option>)}{v.productInterest && !products.some((p) => p.name === v.productInterest) && <option>{v.productInterest}</option>}
          </select>
        </div>
        {type === 'retail' ? field('country', 'Your country', { auto: 'country-name' }) : field('phone', 'Phone', { type: 'tel', auto: 'tel', mode: 'tel' })}
      </div>
      <div className="f-field">
        <label htmlFor="f-message">Message</label>
        <textarea id="f-message" name="message" rows={4} value={v.message} onChange={set('message')} onBlur={blur('message')} onFocus={onFocus}
          placeholder={type === 'wholesale' ? 'Sizes, colours, order size and where it ships to' : 'Sizes, colours or delivery questions'}
          aria-invalid={show('message') ? true : undefined} aria-describedby={show('message') ? 'e-message' : undefined} />
        {show('message') && <p className="f-err" id="e-message">{errs.message}</p>}
      </div>

      <fieldset className="consents">
        <legend>Your choices</legend>
        <label className="f-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} onBlur={blur('consentProcessing')}
          aria-invalid={show('consentProcessing') ? true : undefined} aria-describedby={show('consentProcessing') ? 'e-consent' : undefined} />
          <span>I agree to be contacted about this enquiry. <em>(required)</em></span></label>
        {show('consentProcessing') && <p className="f-err" id="e-consent">{errs.consentProcessing}</p>}
        <label className="f-check"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
          <span>Send me news and offers by email. <em>(optional)</em></span></label>
      </fieldset>

      {errs._form && <p className="f-err f-err-form" role="alert">{errs._form}</p>}
      <button className="s-btn s-btn-primary s-btn-lg" disabled={busy}>{busy ? 'Sending…' : 'Send enquiry'}</button>
      <p className="fine">We use your details only to reply. See the <Link to="/privacy">privacy notice</Link>.</p>
    </form>
  );
}
