import { useEffect, useState } from 'react';
import { apiRequest, ApiError } from '@/lib/api';
import { Bar, Kpi } from './Bits';

type Mk = {
  funnel: { steps: { key: string; label: string; visitors: number }[]; websiteConversionRate: number | null; definition: string };
  bySource: { source: string; leads: number; converted: number; hot: number; avgScore: number; conversionRate: number | null }[];
  campaigns: { campaign: string; leads: number; converted: number }[];
  content: { total: number; byStatus: Record<string, number>; byPlatform: Record<string, number>; aiAssisted: number; awaitingReview: number };
  weeklyLeads: { weekStart: string; leads: number }[]; metricDefinitions: { name: string; formula: string; source: string }[];
  marketingOptInRate: number | null; totalLeads: number; hasDemoData: boolean;
};

export default function MarketingDashboard() {
  const [d, setD] = useState<Mk | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { apiRequest<{ data: Mk }>('/api/insights/marketing').then((r) => setD(r.data)).catch((e: ApiError) => setErr(e.message)); }, []);
  if (err) return <p className="banner" role="alert">{err}</p>;
  if (!d) return <p className="muted">Loading…</p>;
  const top = Math.max(1, ...d.funnel.steps.map((s) => s.visitors));
  const best = [...d.bySource].filter((s) => s.leads >= 2).sort((a, b) => b.avgScore - a.avgScore)[0];
  return (
    <>
      <header className="page-head"><div><h1>Marketing dashboard</h1><p className="muted">Which channels bring leads, and which bring good leads.</p></div></header>
      {d.hasDemoData && <p className="banner">Sample leads and visits are included for demonstration. They are not real traffic.</p>}
      <div className="kpis">
        <Kpi label="Total leads" value={d.totalLeads} /><Kpi label="Website conversion" value={d.funnel.websiteConversionRate == null ? '—' : `${d.funnel.websiteConversionRate}%`} />
        <Kpi label="Marketing opt-in" value={d.marketingOptInRate == null ? '—' : `${d.marketingOptInRate}%`} /><Kpi label="Posts awaiting review" value={d.content.awaitingReview} /><Kpi label="AI-assisted posts" value={d.content.aiAssisted} />
      </div>
      {best && <p className="banner">Highest-quality channel so far: <b style={{ textTransform: 'capitalize' }}>{best.source}</b> (average score {best.avgScore}, {best.leads} leads). Small numbers: treat as a hint, not proof.</p>}
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))' }}>
        <section className="card"><h2>Website funnel</h2>{d.funnel.steps.map((s) => <Bar key={s.key} label={s.label.split(' ').slice(0, 2).join(' ')} value={s.visitors} max={top} />)}<p className="muted small">{d.funnel.definition}</p></section>
        <section className="card"><h2>Lead quality by channel</h2>
          <div className="table-wrap"><table><thead><tr><th>Channel</th><th>Leads</th><th>Hot</th><th>Avg score</th><th>Converted</th></tr></thead>
            <tbody>{d.bySource.map((s) => <tr key={s.source}><td style={{ textTransform: 'capitalize' }}>{s.source}</td><td>{s.leads}</td><td>{s.hot}</td><td>{s.avgScore}</td><td>{s.converted}{s.conversionRate != null ? ` (${s.conversionRate}%)` : ''}</td></tr>)}</tbody></table></div>
        </section>
        <section className="card"><h2>Campaigns</h2>{d.campaigns.length === 0 ? <p className="muted">No tracked campaigns yet.</p> : d.campaigns.map((c) => <Bar key={c.campaign} label={c.campaign} value={c.leads} max={Math.max(...d.campaigns.map((x) => x.leads))} right={`${c.leads} leads`} />)}</section>
        <section className="card"><h2>Content</h2><p>{d.content.total} posts planned.</p>{Object.entries(d.content.byPlatform).map(([k, v]) => <Bar key={k} label={k} value={v} max={d.content.total} />)}</section>
      <section className="card"><h2>Leads per week (last 8 weeks)</h2>
        <div role="img" aria-label={`Leads per week: ${d.weeklyLeads.map((w) => `${w.weekStart} ${w.leads}`).join(', ')}`} style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 120 }}>
          {d.weeklyLeads.map((w) => { const m = Math.max(1, ...d.weeklyLeads.map((x) => x.leads)); return (
            <div key={w.weekStart} style={{ flex: 1, textAlign: 'center' }} title={`Week of ${w.weekStart}: ${w.leads}`}>
              <small>{w.leads}</small><div style={{ height: Math.max(3, (w.leads / m) * 80), background: '#1f3a5f', borderRadius: 3 }} /><small className="muted">{w.weekStart.slice(5)}</small>
            </div>); })}
        </div>
        <p className="muted small">Real counts of enquiries received. Sample leads, if shown above, are included.</p>
      </section>
      <section className="card"><h2>How each number is calculated</h2>
        <div className="table-wrap"><table><thead><tr><th>Metric</th><th>Formula</th><th>Source</th></tr></thead>
          <tbody>{d.metricDefinitions.map((m) => <tr key={m.name}><td><b>{m.name}</b></td><td>{m.formula}</td><td>{m.source}</td></tr>)}</tbody></table></div>
      </section>
      </div>
    </>
  );
}
