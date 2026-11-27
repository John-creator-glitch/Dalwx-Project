import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Mail, Phone, RotateCcw, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { STATUSES, type Lead, type LeadStatus, type Staff } from '@/lib/types';
import { SOURCE_LABEL, STATUS_LABEL, dueLabel, fullDate, initials, localToday, timeAgo } from '@/lib/format';
import StatusPill from '@/components/StatusPill';
import { useToast } from '@/components/Toast';
import LeadAi from '@/components/LeadAi';
import { useAuth } from '@/auth/AuthContext';

const NEEDS_REASON: LeadStatus[] = ['converted', 'lost'];
// SRS 8.1: only mark Converted once the outcome is verified; record a reason where appropriate.
const REASON_HELP: Record<string, string> = {
  converted: 'Converted means a verified outcome, such as a confirmed order or signed wholesale agreement. A short reference is required.',
  lost: 'Add a short reason so the team can learn from it (required, at least 3 characters).',
};

export default function LeadDetail() {
  const { user } = useAuth();
  const canAssign = user?.role === 'super_admin' || user?.role === 'admin' || user?.role === 'manager';
  const { id = '' } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [lead, setLead] = useState<Lead | null>(null);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<LeadStatus | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [fuDate, setFuDate] = useState('');
  const [fuNote, setFuNote] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [wNote, setWNote] = useState('');

  useEffect(() => {
    setLead(null); setError('');
    api.get(id).then((r) => setLead(r.data)).catch((e: ApiError) => setError(e.status === 404 ? 'This lead no longer exists.' : e.message));
    api.staff().then((r) => setStaff(r.data)).catch(() => {});
  }, [id]);

  // run a mutation, replace the lead with the server's copy, report success/failure
  const run = async (fn: () => Promise<{ data: Lead }>, ok: string) => {
    setBusy(true);
    try { setLead((await fn()).data); toast(ok); return true; }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Something went wrong', 'error'); return false; }
    finally { setBusy(false); }
  };

  const pickStatus = (s: LeadStatus) => {
    if (!lead || s === lead.status) return;
    if (NEEDS_REASON.includes(s)) { setPending(s); setReason(''); return; }
    setPending(null);
    void run(() => api.setStatus(lead.id, s), `Moved to ${STATUS_LABEL[s]}`);
  };
  const confirmStatus = async () => {
    if (!lead || !pending) return;
    if (await run(() => api.setStatus(lead.id, pending, reason.trim() || undefined), `Moved to ${STATUS_LABEL[pending]}`)) setPending(null);
  };
  const markSpam = async () => {
    if (!lead || !window.confirm('Mark this enquiry as spam? It is hidden from lists and dashboards (it is not deleted).')) return;
    setBusy(true);
    try { await api.markSpam(lead.id); toast('Marked as spam'); navigate('/admin/leads'); }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Something went wrong', 'error'); setBusy(false); }
  };
  const submitNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!lead || !note.trim()) return;
    if (await run(() => api.addNote(lead.id, note.trim()), 'Note added')) setNote('');
  };

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(lead?.unsubscribeUrl ?? ''); toast('Unsubscribe link copied'); }
    catch { toast('Could not copy. Select the link manually.', 'error'); }
  };
  const confirmWithdraw = async () => {
    if (!lead) return;
    if (await run(() => api.withdrawMarketing(lead.id, wNote.trim() || undefined), 'Marketing consent withdrawn')) { setWithdrawing(false); setWNote(''); }
  };
  const submitFollowUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!lead || !fuDate) return;
    if (await run(() => api.addFollowUp(lead.id, fuDate, fuNote.trim() || undefined), 'Follow-up scheduled')) { setFuDate(''); setFuNote(''); }
  };

  if (error) return <div className="empty"><p role="alert">{error}</p><Link className="btn" to="/admin/leads">Back to leads</Link></div>;
  if (!lead) return <p className="muted">Loading lead…</p>;
  const history = [...lead.activities].reverse();
  const today = localToday();
  const followUps = [...lead.followUps].sort((a, b) => (a.status === b.status ? a.dueAt.localeCompare(b.dueAt) : a.status === 'open' ? -1 : 1));

  return (
    <>
      <Link to="/admin/leads" className="back"><ArrowLeft size={16} />All leads</Link>
      <header className="detail-head">
        <span className="avatar big">{initials(lead.name)}</span>
        <div>
          <h1>{lead.name}</h1>
          <p className="muted">{lead.company ? `${lead.company} · ` : ''}<span className={`tag tag-${lead.type}`}>{lead.type === 'wholesale' ? 'Wholesale' : 'Retail'}</span> · received {timeAgo(lead.createdAt)}</p>
        </div>
        <StatusPill status={lead.status} />
      </header>
      {lead.isDemo && <p className="banner">Sample lead for demonstration.</p>}
      {lead.duplicateOf && <p className="banner">Possible duplicate: this email also enquired recently. <Link to={`/admin/leads/${lead.duplicateOf}`}>Open the earlier enquiry</Link>.</p>}

      <div className="detail">
        <div className="stack">
          <section className="card">
            <h2>Enquiry</h2>
            <p className="quote">{lead.message}</p>
            <dl className="facts">
              <div><dt>Product</dt><dd>{lead.productInterest ?? '—'}</dd></div>
              <div><dt>Quantity</dt><dd>{lead.quantity ?? '—'}</dd></div>
              <div><dt>Country</dt><dd>{lead.country ?? '—'}</dd></div>
              <div><dt>Source</dt><dd>{SOURCE_LABEL[lead.source]}{lead.utm?.campaign ? ` (${lead.utm.campaign})` : ''}</dd></div>
            </dl>
          </section>

          {lead.order && (
            <section className="card">
              <h2>Order request <span className="tag">Not paid · confirm before shipping</span></h2>
              <table className="tbl"><thead><tr><th>Piece</th><th>Size</th><th>Colour</th><th>Qty</th><th>Line total</th></tr></thead>
                <tbody>{lead.order.items.map((i, n) => <tr key={n}><td>{i.name}</td><td>{i.size ?? '—'}</td><td>{i.color ?? '—'}</td><td>{i.quantity}</td><td>{i.unitPrice ? `${i.currency} ${i.lineTotal.toFixed(2)}` : 'price to confirm'}</td></tr>)}</tbody></table>
              <dl className="facts">
                <div><dt>Items total</dt><dd>{lead.order.priceOnRequest ? 'To be confirmed' : `${lead.order.currency} ${lead.order.subtotal.toFixed(2)} (delivery extra)`}</dd></div>
                <div><dt>Deliver to</dt><dd>{[lead.order.address, lead.order.city, lead.order.postcode].filter(Boolean).join(', ') || 'Removed (retention policy)'}</dd></div>
                <div><dt>Payment</dt><dd>{lead.order.payment === 'bank_transfer' ? 'Bank transfer after confirmation' : 'Cash on delivery'}</dd></div>
              </dl>
            </section>
          )}

          <LeadAi leadId={lead.id} marketingConsent={!!lead.consent?.marketing} />

          <section className="card">
            <h2>Follow-ups</h2>
            <form className="fu-form" onSubmit={submitFollowUp}>
              <label className="field"><span>Due date</span><input type="date" required value={fuDate} min={today} onChange={(e) => setFuDate(e.target.value)} /></label>
              <label className="field grow"><span>Reminder note (optional)</span><input value={fuNote} maxLength={300} onChange={(e) => setFuNote(e.target.value)} placeholder="e.g. Send price list" /></label>
              <button className="btn primary" disabled={busy || !fuDate}>Add follow-up</button>
            </form>
            {followUps.length === 0 ? <p className="muted small">No follow-ups yet. Add a date so this lead is not forgotten.</p> : (
              <ul className="fu-list">
                {followUps.map((f) => {
                  const d = dueLabel(f.dueAt, today);
                  return (
                    <li key={f.id} className={f.status === 'done' ? 'done' : ''}>
                      <span className={f.status === 'done' ? 'due due-later' : `due due-${d.tone}`}>{f.status === 'done' ? `Done · ${f.dueAt}` : d.text}</span>
                      <span className="fu-note">{f.note ?? 'Follow up'}</span>
                      <button className="btn ghost" disabled={busy} onClick={() => void run(() => api.setFollowUp(lead.id, f.id, f.status === 'open' ? 'done' : 'open'), f.status === 'open' ? 'Follow-up completed' : 'Follow-up reopened')}>
                        {f.status === 'open' ? <><Check size={14} />Mark done</> : <><RotateCcw size={14} />Reopen</>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card">
            <h2>Activity and notes</h2>
            <form className="note-form" onSubmit={submitNote}>
              <label className="sr" htmlFor="note">Add an internal note</label>
              <textarea id="note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Add an internal note. Customers never see these." />
              <button className="btn primary" disabled={busy || !note.trim()}>Save note</button>
            </form>
            <ol className="timeline">
              {history.map((a) => (
                <li key={a.id} className={`t-${a.type}`}>
                  <p>{a.text}</p>
                  <small title={fullDate(a.at)}>{a.actor} · {timeAgo(a.at)}</small>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="rail" aria-label="Lead actions">
          <section className="card stitch">
            <h2>Pipeline stage</h2>
            <div className="stages" role="group" aria-label="Pipeline stage">
              {STATUSES.map((s) => (
                <button key={s} disabled={busy} aria-pressed={lead.status === s} className={lead.status === s ? `stage on pill-${s}` : 'stage'} onClick={() => pickStatus(s)}>{STATUS_LABEL[s]}</button>
              ))}
            </div>
            {pending && (
              <div className="confirm">
                <p className="small">{REASON_HELP[pending]}</p>
                <textarea aria-label="Reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Reason or reference" />
                <div className="row"><button className="btn primary" disabled={busy || reason.trim().length < 3} onClick={confirmStatus}>Mark {STATUS_LABEL[pending].toLowerCase()}</button><button className="btn ghost" onClick={() => setPending(null)}>Cancel</button></div>
              </div>
            )}
          </section>

          <section className="card">
            <h2>Assigned to</h2>
            {canAssign ? (
              <>
                <select aria-label="Assigned to" disabled={busy} value={lead.assignee ?? ''} onChange={(e) => void run(() => api.assign(lead.id, e.target.value || null), 'Assignment updated')}>
                  <option value="">Unassigned</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.team ? ` (${s.team})` : ''}</option>)}
                </select>
                {!lead.assignee && <p className="small muted">Nobody has this lead yet. Pick the person who should answer it.</p>}
              </>
            ) : (
              <p>{lead.assignee ? (staff.find((s) => s.id === lead.assignee)?.name ?? 'A colleague') : 'Unassigned'}<span className="small muted"> · Only managers and admins can assign or re-assign leads.</span></p>
            )}
          </section>

          <section className="card">
            <h2>Contact</h2>
            <p className="line"><Mail size={15} /><a href={`mailto:${lead.email}`}>{lead.email}</a></p>
            {lead.phone && <p className="line"><Phone size={15} /><a href={`tel:${lead.phone.replace(/\s/g, '')}`}>{lead.phone}</a></p>}
          </section>

          <section className="card">
            <h2>Consent</h2>
            <p className="small">Enquiry processing: <b>{lead.consent.processing ? 'Agreed' : 'No'}</b></p>
            <p className="small">Marketing emails: <b>{lead.consent.marketing ? 'Opted in' : 'Not opted in'}</b></p>
            <p className="muted small">Recorded {fullDate(lead.consent.at)} · wording {lead.consent.wordingVersion}</p>
            {lead.consent.marketing ? (
              <>
                {!withdrawing ? (
                  <button className="btn" disabled={busy} onClick={() => setWithdrawing(true)}>Withdraw marketing consent</button>
                ) : (
                  <div className="confirm">
                    <p className="small">Use this when the person asked to stop marketing (for example they replied STOP).</p>
                    <textarea aria-label="Reason" value={wNote} maxLength={300} onChange={(e) => setWNote(e.target.value)} placeholder="How did they ask? (optional)" />
                    <div className="row"><button className="btn primary" disabled={busy} onClick={confirmWithdraw}>Confirm withdrawal</button><button className="btn ghost" onClick={() => setWithdrawing(false)}>Cancel</button></div>
                  </div>
                )}
                {lead.unsubscribeUrl && <button className="btn ghost" onClick={copyLink}><Copy size={14} />Copy unsubscribe link for emails</button>}
              </>
            ) : (
              <p className="muted small">Do not send promotional email to this contact.{lead.consent.marketingWithdrawnAt ? ` Withdrawn ${fullDate(lead.consent.marketingWithdrawnAt)}.` : ''}</p>
            )}
          </section>

          <section className="card">
            <button className="btn ghost" disabled={busy} onClick={() => void markSpam()}><ShieldAlert size={14} />Mark as spam</button>
          </section>
        </aside>
      </div>
    </>
  );
}
