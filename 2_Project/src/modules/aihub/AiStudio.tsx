import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest, ApiError } from '@/lib/api';

type Product = { id: string; name: string; description: string };
type Result = { text: string; label: string; isMock: boolean; brandVoiceIssues: string[] };
type Status = { live: boolean; hint: string };
const KINDS: [string, string][] = [['caption', 'Caption'], ['social_post', 'Social post'], ['product_description', 'Product description'], ['email', 'Marketing email'], ['video_script', 'Video script'], ['press_release', 'Press release'], ['campaign_ideas', 'Campaign ideas']];
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

export default function AiStudio() {
  const [products, setProducts] = useState<Product[]>([]);
  const [kind, setKind] = useState('caption');
  const [productId, setProductId] = useState('');
  const [topic, setTopic] = useState('');
  const [platform, setPlatform] = useState('Instagram');
  const [tone, setTone] = useState('casual');
  const [facts, setFacts] = useState('');
  const [res, setRes] = useState<Result | null>(null);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => { apiRequest<{ data: Status }>('/api/insights/ai/status').then((r) => setStatus(r.data)).catch(() => {}); }, []);
  useEffect(() => { apiRequest<{ data: Product[] }>('/api/products/admin/all').then((r) => setProducts(r.data)).catch(() => {}); }, []);

  const go = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    const p = products.find((x) => x.id === productId);
    try {
      const r = await apiRequest<{ data: Result }>('/api/insights/ai/generate', { method: 'POST', body: {
        kind, topic: topic || p?.name || '', platform, tone, ...(p ? { productName: p.name, productDescription: p.description } : {}),
        facts: facts.split('\n').map((x) => x.trim()).filter(Boolean) } });
      setRes(r.data); setText(r.data.text);
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : 'Failed.'); } finally { setBusy(false); }
  };
  const saveToCalendar = async () => {
    setErr(''); setMsg('');
    const plat = platform.toLowerCase();
    if (!['instagram', 'facebook', 'linkedin'].includes(plat)) { setErr('The content calendar supports Instagram, Facebook and LinkedIn.'); return; }
    try {
      await apiRequest('/api/content', { method: 'POST', body: { date: tomorrow(), platform: plat, title: (topic || products.find((x) => x.id === productId)?.name || 'AI draft').slice(0, 150), caption: text, aiAssisted: true } });
      setMsg('Saved as a draft in the content calendar (marked AI-assisted, needs review before approval).');
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : 'Could not save.'); }
  };
  const canSave = res && (kind === 'caption' || kind === 'social_post');

  return (
    <>
      <header className="page-head"><div><h1>AI studio</h1><p className="muted">Draft captions, posts, descriptions, emails, video scripts, press releases and campaign ideas. A person always reviews before anything is used.</p></div></header>
      <section className="card">
        <h2>How AI is used to get leads</h2>
        <ol className="small">
          <li><b>Attract:</b> AI drafts posts, captions and descriptions with a tracking link per campaign.</li>
          <li><b>Review:</b> brand-voice checks flag risky claims; a person edits and approves. AI drafts need a reviewer note.</li>
          <li><b>Capture:</b> the enquiry form records consent; the lead is scored automatically by transparent rules.</li>
          <li><b>Prioritise:</b> hot leads rise to the top of the Sales dashboard with a suggested next step.</li>
          <li><b>Follow up:</b> AI drafts the reply email; a person sends it. Promotional emails only go to people who agreed.</li>
          <li><b>Learn:</b> the Marketing dashboard shows which channels bring good leads, to plan next month's content.</li>
        </ol>
      </section>
      <section className="card">
        {status && <p className={status.live ? 'small' : 'banner'} role="status">{status.live ? '● ' : '○ '}{status.hint}</p>}
        <div className="row" role="tablist" aria-label="What to write" style={{ gap: 8, marginBottom: 12 }}>
          {KINDS.map(([k, l]) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'btn primary' : 'btn'} onClick={() => setKind(k)}>{l}</button>)}
        </div>
        <form onSubmit={go} className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <label>Product<select value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">(none: use topic)</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>Topic<input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Winter hoodie drop" /></label>
          <label>Platform<select value={platform} onChange={(e) => setPlatform(e.target.value)}>{['Instagram', 'Facebook', 'LinkedIn', 'Email'].map((p) => <option key={p}>{p}</option>)}</select></label>
          <label>Tone<select value={tone} onChange={(e) => setTone(e.target.value)}>{['casual', 'minimal', 'wholesale'].map((p) => <option key={p}>{p}</option>)}</select></label>
          <label style={{ flexBasis: '100%' }}>Facts the draft may use (one per line; nothing else is invented)<textarea rows={2} style={{ width: '100%' }} value={facts} onChange={(e) => setFacts(e.target.value)} /></label>
          <button className="btn primary" disabled={busy || (!productId && !topic)}>{busy ? 'Drafting…' : 'Draft'}</button>
        </form>
        {err && <p className="banner" role="alert">{err}</p>}
      </section>
      {res && (
        <section className="card">
          <p className="banner">{res.label}</p>
          <textarea rows={9} style={{ width: '100%' }} value={text} onChange={(e) => setText(e.target.value)} aria-label="Draft (edit before use)" />
          {res.brandVoiceIssues.length > 0 && <ul aria-label="Brand voice issues">{res.brandVoiceIssues.map((i) => <li key={i}>⚠ {i}</li>)}</ul>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" onClick={() => navigator.clipboard?.writeText(text)}>Copy</button>
            {canSave && <button className="btn primary" onClick={saveToCalendar}>Save to content calendar as draft</button>}
          </div>
          {msg && <p role="status">{msg}</p>}
        </section>
      )}
    </>
  );
}
