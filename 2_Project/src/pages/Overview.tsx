import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '@/lib/api';
import { STATUSES, type ContentSummary, type Funnel, type Stats } from '@/lib/types';
import { SOURCE_LABEL, STATUS_LABEL, localToday } from '@/lib/format';

// Lead-count overview only. Reach / engagement / cost metrics need connected platforms (deferred, SRS 12).
export default function Overview() {
  const [s, setS] = useState<Stats | null>(null);
  const [fn, setFn] = useState<Funnel | null>(null);
  const [cs, setCs] = useState<ContentSummary | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.contentSummary(localToday()).then((r) => setCs(r.data)).catch(() => {}); }, []);
  useEffect(() => { api.funnel().then((r) => setFn(r.data)).catch(() => {}); }, []);
  useEffect(() => { api.stats({ today: localToday() }).then((r) => setS(r.data)).catch((e: ApiError) => setErr(e.message)); }, []);

  if (err) return <p className="form-error" role="alert">{err}</p>;
  if (!s) return <p className="muted">Loading overview…</p>;
  const maxSrc = Math.max(1, ...Object.values(s.bySource));

  return (
    <>
      <header className="page-head"><div><h1>Overview</h1><p className="muted">Where your enquiries stand today.</p></div></header>
      {s.hasDemoData && <p className="banner">This workspace contains sample leads for demonstration. They are not live traffic or real customers.</p>}

      <section className="kpis">
        <Link to="/admin/leads" className="kpi"><span>Total leads</span><b>{s.total}</b></Link>
        <Link to="/admin/leads?status=new" className="kpi"><span>New, not yet reviewed</span><b>{s.byStatus.new}</b></Link>
        <Link to="/admin/leads?status=qualified" className="kpi"><span>Qualified</span><b>{s.byStatus.qualified}</b></Link>
        <Link to="/admin/leads?status=converted" className="kpi"><span>Converted</span><b>{s.byStatus.converted}</b></Link>
        <Link to="/admin/leads?due=overdue" className={s.followUps.overdue ? 'kpi alert' : 'kpi'}><span>Follow-ups overdue</span><b>{s.followUps.overdue}</b></Link>
        <Link to="/admin/leads?due=today" className="kpi"><span>Follow-ups due today</span><b>{s.followUps.today}</b></Link>
      </section>

      {fn && (
        <section className="card funnel">
          <div className="funnel-head">
            <h2>Website funnel: from visit to enquiry</h2>
            {fn.hasDemoData && <span className="pill pill-contacted">Sample visits</span>}
          </div>
          {fn.visitors === 0 ? (
            <p className="muted">No visits recorded yet. Only visitors who press “Allow” on the website are counted.</p>
          ) : (
            <>
              <div className="cr-pair">
                <div><span className="muted small">Website conversion rate</span><b>{fn.websiteConversionRate === null ? '–' : `${fn.websiteConversionRate}%`}</b><span className="muted small">visitors who sent an enquiry</span></div>
                <div><span className="muted small">Lead conversion rate</span><b>{s.conversionRate === null ? '–' : `${s.conversionRate}%`}</b><span className="muted small">enquiries that became customers</span></div>
              </div>
              <ol className="steps-bars">
                {fn.steps.map((st, i) => (
                  <li key={st.key}>
                    <span>{st.label}</span>
                    <div className="bar"><i className="fill-src" style={{ width: `${(st.visitors / Math.max(1, fn.steps[0].visitors)) * 100}%` }} /></div>
                    <b>{st.visitors}</b>
                    <em className="muted small">{i === 0 ? '' : `${fn.steps[i - 1].visitors ? Math.round((st.visitors / fn.steps[i - 1].visitors) * 100) : 0}% of previous step`}</em>
                  </li>
                ))}
              </ol>
              {Object.keys(fn.byCta).length > 0 && (
                <p className="muted small">Button clicks: {Object.entries(fn.byCta).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.replace('_', ' ')} ${v}`).join(' · ')}</p>
              )}
              <p className="muted small">{fn.definition} Lead conversion rate: {s.conversionDefinition.toLowerCase()}.</p>
            </>
          )}
        </section>
      )}

      {cs && (
        <Link to="/admin/content" className="card content-card">
          <h2>Content calendar</h2>
          <div className="cc-nums">
            <div><b>{cs.awaitingReview}</b><span className="muted small">awaiting review</span></div>
            <div><b>{cs.next7Days}</b><span className="muted small">posts in the next 7 days</span></div>
            <div><b className={cs.overdueUnapproved ? 'warn' : ''}>{cs.overdueUnapproved}</b><span className="muted small">past date, not approved</span></div>
          </div>
        </Link>
      )}

      <div className="grid-2">
        <section className="card">
          <h2>Pipeline</h2>
          <ul className="bars">
            {STATUSES.map((st) => (
              <li key={st}>
                <span>{STATUS_LABEL[st]}</span>
                <div className="bar"><i className={`fill-${st}`} style={{ width: `${s.total ? (s.byStatus[st] / s.total) * 100 : 0}%` }} /></div>
                <b>{s.byStatus[st]}</b>
              </li>
            ))}
          </ul>
          <p className="muted small">Conversion rate: <b>{s.conversionRate === null ? '–' : `${s.conversionRate}%`}</b>. {s.conversionDefinition}.</p>
        </section>
        <section className="card">
          <h2>Where leads come from</h2>
          <ul className="bars">
            {Object.entries(s.bySource).map(([k, v]) => (
              <li key={k}><span>{SOURCE_LABEL[k] ?? k}</span><div className="bar"><i className="fill-src" style={{ width: `${(v / maxSrc) * 100}%` }} /></div><b>{v}</b></li>
            ))}
          </ul>
          <p className="muted small">Retail enquiries: {s.byType.retail}. Wholesale enquiries: {s.byType.wholesale}.</p>
          {s.byCampaign.length > 0 && (
            <>
              <h3 className="sub-h">By campaign link</h3>
              <ul className="camp">
                {s.byCampaign.map((c) => <li key={c.campaign}><span>{c.campaign}</span><b>{c.leads} {c.leads === 1 ? 'lead' : 'leads'}</b><em className="muted small">{c.converted} converted</em></li>)}
              </ul>
            </>
          )}
        </section>
      </div>
    </>
  );
}
