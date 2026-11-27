import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Trash2, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { CONTENT_STATUSES, FORMATS, PLATFORMS, type ContentInput, type ContentItem, type ContentStatus } from '@/lib/types';
import { CONTENT_STATUS_LABEL, PLATFORM_LABEL } from '@/lib/format';
import { useToast } from '@/components/Toast';

type Props = { item: ContentItem | null; defaultDate: string; onClose: () => void; onChanged: () => void };
const LIMIT: Record<string, number> = { instagram: 2200, facebook: 3000, linkedin: 3000 };

// Native <dialog>: focus trap, Esc to close and backdrop come from the browser.
export default function ContentEditor({ item, defaultDate, onClose, onChanged }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const [cur, setCur] = useState<ContentItem | null>(item);
  const [f, setF] = useState({
    date: item?.date ?? defaultDate, platform: item?.platform ?? 'instagram', format: item?.format ?? 'post', pillar: item?.pillar ?? '',
    title: item?.title ?? '', caption: item?.caption ?? '', cta: item?.cta ?? '', campaign: item?.campaign ?? '',
    goal: item?.goal ?? 'enquiries', aiAssisted: item?.aiAssisted ?? false, reviewNote: item?.reviewNote ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => { ref.current?.showModal(); }, []);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setError(''); setF((s) => ({ ...s, [k]: v })); };
  const body = (): ContentInput => ({ ...f, pillar: f.pillar.trim(), cta: f.cta.trim(), campaign: f.campaign.trim().toLowerCase(), title: f.title.trim() });
  const fail = (e: unknown) => setError(e instanceof ApiError ? (e.details?.[0] ? `${e.details[0].field}: ${e.details[0].message}` : e.message) : 'Something went wrong');

  const save = async () => {
    setBusy(true); setError('');
    try {
      const r = cur ? await api.contentUpdate(cur.id, body()) : await api.contentCreate(body());
      setCur(r.data); toast(cur ? 'Post saved' : 'Post added'); onChanged();
      if (!cur) onClose();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const setStatus = async (s: ContentStatus) => {
    if (!cur || s === cur.status) return;
    setBusy(true); setError('');
    try {
      const r = await api.contentUpdate(cur.id, { ...body(), status: s });
      setCur(r.data); toast(`Moved to ${CONTENT_STATUS_LABEL[s].toLowerCase()}`); onChanged();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const del = async () => {
    if (!cur) return;
    setBusy(true);
    try { await api.contentDelete(cur.id); toast('Post deleted'); onChanged(); onClose(); } catch (e) { fail(e); setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(cur?.trackingUrl ?? ''); toast('Tracking link copied'); } catch { toast('Could not copy. Select the link manually.', 'error'); }
  };
  const max = LIMIT[f.platform] ?? 3000;

  return (
    <dialog ref={ref} className="editor" onClose={onClose} aria-labelledby="ed-title" onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="ed-in">
        <header className="ed-head">
          <h2 id="ed-title">{cur ? 'Edit post' : 'New post'}</h2>
          <button className="icon-btn" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} /></button>
        </header>
        {cur?.isDemo && <p className="banner">Sample post from the 30-day plan.</p>}

        {cur && (
          <div className="ed-status">
            <span className="small muted">Status. Approved means a person checked the facts, claims and tone.</span>
            <div className="stages" role="group" aria-label="Post status">
              {CONTENT_STATUSES.map((s) => (
                <button key={s} type="button" disabled={busy} aria-pressed={cur.status === s} className={cur.status === s ? `stage on cs-${s}` : 'stage'} onClick={() => setStatus(s)}>{CONTENT_STATUS_LABEL[s]}</button>
              ))}
            </div>
            {cur.approvedBy && <span className="small muted">Approved by {cur.approvedBy}</span>}
          </div>
        )}

        <div className="ed-grid">
          <label className="field"><span>Date</span><input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} /></label>
          <label className="field"><span>Platform</span><select value={f.platform} onChange={(e) => set('platform', e.target.value as typeof f.platform)}>{PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}</select></label>
          <label className="field"><span>Format</span><select value={f.format} onChange={(e) => set('format', e.target.value as typeof f.format)}>{FORMATS.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="field"><span>Pillar</span><input value={f.pillar} maxLength={40} onChange={(e) => set('pillar', e.target.value)} placeholder="Product, Wholesale…" /></label>
        </div>
        <label className="field"><span>Post idea</span><input value={f.title} maxLength={160} onChange={(e) => set('title', e.target.value)} /></label>
        <label className="field"><span>Caption draft <em className={f.caption.length > max ? 'over' : 'muted'}>{f.caption.length}/{max}</em></span>
          <textarea rows={4} value={f.caption} onChange={(e) => set('caption', e.target.value)} placeholder="Write or paste the draft. Use only facts you can prove." /></label>
        {f.pillar.toLowerCase() === 'social proof' && <p className="banner">Social proof must be real and permitted. No invented reviews or testimonials.</p>}
        <div className="ed-grid ed-grid2">
          <label className="field"><span>Call to action</span><input value={f.cta} maxLength={120} onChange={(e) => set('cta', e.target.value)} /></label>
          <label className="field"><span>Campaign (for the tracking link)</span><input value={f.campaign} maxLength={40} onChange={(e) => set('campaign', e.target.value)} placeholder="winter-hoodie" /></label>
        </div>
        <label className="check"><input type="checkbox" checked={f.aiAssisted} onChange={(e) => set('aiAssisted', e.target.checked)} />This draft was written with AI. A person must review it before approval.</label>
        {f.aiAssisted && (
          <label className="field"><span>Reviewer note (what did you check?)</span><input value={f.reviewNote} maxLength={300} onChange={(e) => set('reviewNote', e.target.value)} placeholder="Facts, numbers and tone checked against…" /></label>
        )}

        {cur?.trackingUrl ? (
          <div className="ed-link">
            <span className="small muted">Tracking link for this post. Leads who arrive through it are tagged with the campaign.</span>
            <div className="row"><input readOnly value={cur.trackingUrl} aria-label="Tracking link" onFocus={(e) => e.currentTarget.select()} /><button type="button" className="btn" onClick={copy}><Copy size={14} />Copy</button></div>
            <span className="small">{cur.campaignLeads} {cur.campaignLeads === 1 ? 'lead' : 'leads'} so far from campaign “{cur.campaign}”</span>
          </div>
        ) : <p className="small muted">{cur ? 'Add a campaign name to get a tracking link.' : 'Save the post, then the tracking link appears here.'}</p>}

        {error && <p className="form-error" role="alert">{error}</p>}
        <footer className="ed-foot">
          {cur && (confirmDel
            ? <span className="row"><button className="btn danger" disabled={busy} onClick={del}><Trash2 size={14} />Yes, delete</button><button className="btn ghost" onClick={() => setConfirmDel(false)}>Keep</button></span>
            : <button className="btn ghost" onClick={() => setConfirmDel(true)}><Trash2 size={14} />Delete</button>)}
          <span className="spacer" />
          <button className="btn ghost" onClick={() => ref.current?.close()}>Close</button>
          <button className="btn primary" disabled={busy || f.title.trim().length < 3} onClick={save}><Check size={14} />{cur ? 'Save changes' : 'Add post'}</button>
        </footer>
      </div>
    </dialog>
  );
}
