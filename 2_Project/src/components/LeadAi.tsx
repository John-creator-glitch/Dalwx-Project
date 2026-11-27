// AI help on one lead: explainable score + a draft reply. Nothing is sent: a person reviews and copies it.
import { useEffect, useState } from 'react';
import { apiRequest, ApiError } from '@/lib/api';

type Score = { score: number; tier: string; reasons: { points: number; text: string }[]; nextAction: { text: string } | null };
type Draft = { text: string; label: string; brandVoiceIssues: string[] };

export default function LeadAi({ leadId, marketingConsent }: { leadId: string; marketingConsent: boolean }) {
  const [s, setS] = useState<Score | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { apiRequest<{ data: Score }>(`/api/insights/leads/${leadId}/score`).then((r) => setS(r.data)).catch(() => {}); }, [leadId]);

  const make = async (purpose: 'reply' | 'promo') => {
    setErr(''); setBusy(true);
    try { const r = await apiRequest<{ data: Draft }>(`/api/insights/leads/${leadId}/draft-email`, { method: 'POST', body: { purpose } }); setDraft(r.data); setText(r.data.text); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not draft.'); } finally { setBusy(false); }
  };
  return (
    <section className="card">
      <h2>AI assistant</h2>
      {s && <>
        <p><b>Lead score {s.score}/100</b> · <span style={{ textTransform: 'capitalize' }}>{s.tier}</span></p>
        {s.nextAction && <p className="muted">Next step: {s.nextAction.text}</p>}
        <details><summary>Why this score</summary><ul>{s.reasons.map((r) => <li key={r.text}>{r.points > 0 ? '+' : ''}{r.points} {r.text}</li>)}</ul></details>
      </>}
      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        <button className="btn" disabled={busy} onClick={() => make('reply')}>Draft reply</button>
        <button className="btn ghost" disabled={busy || !marketingConsent} title={marketingConsent ? '' : 'This person did not agree to marketing emails'} onClick={() => make('promo')}>Draft promo email</button>
      </div>
      {err && <p className="banner" role="alert">{err}</p>}
      {draft && <>
        <p className="banner">{draft.label}. Email is not sent from here.</p>
        <textarea rows={10} style={{ width: '100%' }} value={text} onChange={(e) => setText(e.target.value)} aria-label="Draft email" />
        {draft.brandVoiceIssues.map((i) => <p key={i} className="muted small">⚠ {i}</p>)}
        <button className="btn" onClick={() => navigator.clipboard?.writeText(text)}>Copy</button>
      </>}
    </section>
  );
}
