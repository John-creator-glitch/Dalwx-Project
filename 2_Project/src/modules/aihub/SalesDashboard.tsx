import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, ApiError } from '@/lib/api';
import { Bar, Kpi } from './Bits';

type Row = { id: string; name: string; company?: string; type: string; country?: string; status: string; score: number; tier: string; nextAction: { text: string } | null; reasons: { points: number; text: string }[] };
type Sales = { tiers: Record<string, number>; priority: Row[]; followUps: { leadId: string; name: string; note: string; dueAt: string; overdue: boolean }[]; overdueCount: number; pipeline: Record<string, number>; unassigned: number; method: string; hasDemoData: boolean };

export default function SalesDashboard() {
  const [d, setD] = useState<Sales | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { apiRequest<{ data: Sales }>('/api/insights/sales').then((r) => setD(r.data)).catch((e: ApiError) => setErr(e.message)); }, []);
  if (err) return <p className="banner" role="alert">{err}</p>;
  if (!d) return <p className="muted">Loading…</p>;
  const max = Math.max(1, ...Object.values(d.pipeline));
  return (
    <>
      <header className="page-head"><div><h1>Sales dashboard</h1><p className="muted">Who to contact first, and what is overdue. Scores are rules-based and every point is explained.</p></div></header>
      {d.hasDemoData && <p className="banner">Sample leads are included for demonstration.</p>}
      <div className="kpis">
        <Kpi label="Hot leads" value={d.tiers.hot} /><Kpi label="Warm leads" value={d.tiers.warm} /><Kpi label="Cold leads" value={d.tiers.cold} />
        <Kpi label="Overdue follow-ups" value={d.overdueCount} alert={d.overdueCount > 0} /><Kpi label="Not assigned" value={d.unassigned} alert={d.unassigned > 0} />
      </div>
      <section className="card flush">
        <h2 style={{ padding: '16px 18px 0' }}>Call these first</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Lead</th><th>Score</th><th>Status</th><th>Next step</th></tr></thead>
          <tbody>{d.priority.map((p) => (
            <tr key={p.id}>
              <td><Link to={`/admin/leads/${p.id}`}><b>{p.name}</b></Link><br /><span className="muted small">{p.company ?? 'Retail'} · {p.country ?? ''}</span></td>
              <td title={p.reasons.map((r) => `${r.points > 0 ? '+' : ''}${r.points} ${r.text}`).join('\n')}><b>{p.score}</b> <span className="muted small">{p.tier}</span></td>
              <td style={{ textTransform: 'capitalize' }}>{p.status}</td><td>{p.nextAction?.text}</td>
            </tr>))}</tbody>
        </table></div>
      </section>
      <div className="grid-2" style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
        <section className="card"><h2>Pipeline</h2>{Object.entries(d.pipeline).map(([k, v]) => <Bar key={k} label={k} value={v} max={max} />)}</section>
        <section className="card"><h2>Follow-ups</h2>
          {d.followUps.length === 0 && <p className="muted">Nothing open.</p>}
          <ul>{d.followUps.map((f, i) => <li key={i}><Link to={`/admin/leads/${f.leadId}`}>{f.name}</Link>: {f.note} <span className={f.overdue ? 'muted' : 'muted'}>{f.overdue ? '(overdue) ' : ''}{f.dueAt}</span></li>)}</ul>
        </section>
      </div>
      <p className="muted small">{d.method}</p>
    </>
  );
}
