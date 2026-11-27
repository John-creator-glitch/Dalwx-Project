import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, Search, X } from 'lucide-react';
import { api, ApiError, type LeadFilters } from '@/lib/api';
import { SOURCES, STATUSES, type LeadSummary, type ListMeta, type Staff, type Stats } from '@/lib/types';
import { SOURCE_LABEL, STATUS_LABEL, dueLabel, initials, localToday, timeAgo } from '@/lib/format';
import { useToast } from '@/components/Toast';
import StatusPill from '@/components/StatusPill';
import LeadBoard from '@/components/LeadBoard';
import { useAuth } from '@/auth/AuthContext';

const KEYS = ['q', 'status', 'type', 'source', 'country', 'assignee', 'from', 'to', 'due', 'sort', 'page'] as const;

export default function Leads() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const [rows, setRows] = useState<LeadSummary[]>([]);
  const [meta, setMeta] = useState<ListMeta | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [exporting, setExporting] = useState(false);
  const toast = useToast();
  const { user } = useAuth();
  const board = params.get('view') === 'board';
  const canEdit = !(user?.role === 'staff' && user.team === 'marketing');
  const [boardErr, setBoardErr] = useState('');
  const reqId = useRef(0);

  const filters: LeadFilters = { ...Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? undefined])), today: localToday() };
  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page'); // any filter change returns to page 1
    setParams(next, { replace: true });
  };
  const staffName = (id: string | null) => staff.find((s) => s.id === id)?.name ?? 'Unassigned';

  // debounce search box -> URL
  useEffect(() => {
    if (search === (params.get('q') ?? '')) return;
    const t = setTimeout(() => setParam({ q: search.trim() }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => { api.staff().then((r) => setStaff(r.data)).catch(() => {}); }, []);

  const qs = params.toString();
  useEffect(() => {
    const id = ++reqId.current; // ignore out-of-order responses
    setLoading(true); setError('');
    const forTabs = { ...filters, status: undefined, page: undefined, sort: undefined }; // tab counts ignore stage/page/sort
    const listFilters = board ? { ...filters, status: undefined, page: undefined, sort: 'updated' } : filters;
    Promise.all([api.list({ ...listFilters, limit: board ? 100 : 15 }), api.stats(forTabs)])
      .then(([l, st]) => { if (id !== reqId.current) return; setRows(l.data); setMeta(l.meta); setStats(st.data); })
      .catch((e: ApiError) => { if (id === reqId.current) setError(e.message); })
      .finally(() => { if (id === reqId.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qs, retry]);

  const active = ['q', 'type', 'source', 'country', 'assignee', 'from', 'to', 'due'].filter((k) => params.get(k));
  const clear = () => { setSearch(''); setParams(new URLSearchParams(params.get('status') ? { status: params.get('status')! } : {}), { replace: true }); };
  const exportCsv = async () => {
    setExporting(true);
    try { await api.exportCsv(filters); toast('Export downloaded'); }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Export failed', 'error'); }
    finally { setExporting(false); }
  };
  const tab = (value: string, label: string, count?: number) => (
    <button key={value} aria-pressed={(params.get('status') ?? '') === value} className={(params.get('status') ?? '') === value ? 'tab on' : 'tab'} onClick={() => setParam({ status: value })}>
      {label}<em>{count ?? '–'}</em>
    </button>
  );

  return (
    <>
      <header className="page-head"><div><h1>Leads</h1><p className="muted">Review enquiries, move them through the pipeline and keep notes.</p></div>
        <div className="row" style={{ gap: 8 }}>
          <div className="view-toggle" role="group" aria-label="View"><button aria-pressed={!board} onClick={() => setParam({ view: '' })}>Table</button><button aria-pressed={board} onClick={() => setParam({ view: 'board' })}>Board</button></div>
        {canEdit && <button className="btn" onClick={exportCsv} disabled={exporting || !meta?.total} title="Downloads the leads matching the current filters"><Download size={15} />{exporting ? 'Exporting…' : 'Export CSV'}</button>}
        </div></header>
      {stats?.hasDemoData && <p className="banner">Sample leads are included for demonstration.</p>}

      <div className="tabs" role="group" aria-label="Filter by pipeline stage">
        {!board && tab('', 'All', stats?.total)}
        {!board && STATUSES.map((s) => tab(s, STATUS_LABEL[s], stats?.byStatus[s]))}
      </div>

      <section className="card flush">
        <div className="toolbar">
          <label className="search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, company or product" aria-label="Search leads" /></label>
          <select aria-label="Lead type" value={params.get('type') ?? ''} onChange={(e) => setParam({ type: e.target.value })}>
            <option value="">All types</option><option value="retail">Retail</option><option value="wholesale">Wholesale</option>
          </select>
          <select aria-label="Source" value={params.get('source') ?? ''} onChange={(e) => setParam({ source: e.target.value })}>
            <option value="">All sources</option>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
          </select>
          <select aria-label="Country" value={params.get('country') ?? ''} onChange={(e) => setParam({ country: e.target.value })}>
            <option value="">All countries</option>{Object.keys(stats?.byCountry ?? {}).sort().map((c) => <option key={c}>{c}</option>)}
          </select>
          <select aria-label="Assigned to" value={params.get('assignee') ?? ''} onChange={(e) => setParam({ assignee: e.target.value })}>
            <option value="">Anyone</option><option value="unassigned">Unassigned</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label className="date"><span>From</span><input type="date" value={params.get('from') ?? ''} onChange={(e) => setParam({ from: e.target.value })} /></label>
          <label className="date"><span>To</span><input type="date" value={params.get('to') ?? ''} onChange={(e) => setParam({ to: e.target.value })} /></label>
          <select aria-label="Follow-up" value={params.get('due') ?? ''} onChange={(e) => setParam({ due: e.target.value })}>
            <option value="">Any follow-up</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="open">Has open follow-up</option>
          </select>
          <select aria-label="Sort" value={params.get('sort') ?? 'newest'} onChange={(e) => setParam({ sort: e.target.value })}>
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="updated">Recently updated</option><option value="name">Name A–Z</option>
          </select>
          {active.length > 0 && <button className="btn ghost" onClick={clear}><X size={14} />Clear filters</button>}
        </div>

        {error ? (
          <div className="empty" role="alert"><p>{error}</p><button className="btn" onClick={() => setRetry((r) => r + 1)}>Try again</button></div>
        ) : (
          board ? <>{boardErr && <p className="banner" role="alert">{boardErr}</p>}<LeadBoard rows={rows} staff={staff} canEdit={canEdit} truncated={(meta?.total ?? 0) > rows.length} onError={setBoardErr} onMoved={() => { setBoardErr(''); setRetry((r) => r + 1); }} /></> : (
          <div className="table-wrap" aria-busy={loading}>
            <table>
              <thead><tr><th>Lead</th><th>Enquiry</th><th>Source</th><th>Status</th><th>Assigned to</th><th>Next follow-up</th><th>Received</th></tr></thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id} onClick={() => nav(`/admin/leads/${l.id}`)}>
                    <td><div className="person"><span className="avatar">{initials(l.name)}</span><span><Link to={`/admin/leads/${l.id}`} onClick={(e) => e.stopPropagation()}>{l.name}</Link><small>{l.company ?? l.email}</small>{l.duplicateOf && <small className="dup">Possible duplicate</small>}</span></div></td>
                    <td><span className={`tag tag-${l.type}`}>{l.type === 'wholesale' ? 'Wholesale' : 'Retail'}</span><small className="block">{l.productInterest ?? '—'}{l.quantity ? ` × ${l.quantity}` : ''}</small></td>
                    <td>{SOURCE_LABEL[l.source]}<small className="block">{l.country ?? ''}</small></td>
                    <td><StatusPill status={l.status} /></td>
                    <td className={l.assignee ? '' : 'muted'}>{staffName(l.assignee)}</td>
                    <td>{l.nextFollowUp ? <span className={`due due-${dueLabel(l.nextFollowUp).tone}`}>{dueLabel(l.nextFollowUp).text}</span> : <span className="muted">—</span>}</td>
                    <td className="muted" title={l.createdAt}>{timeAgo(l.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && rows.length === 0 && <div className="empty"><p>No leads match these filters.</p>{active.length > 0 && <button className="btn" onClick={clear}>Clear filters</button>}</div>}
            {loading && rows.length === 0 && <div className="empty"><p>Loading leads…</p></div>}
          </div>)
        )}

        {!board && meta && meta.total > 0 && (
          <div className="pager">
            <span className="muted">{(meta.page - 1) * meta.limit + 1}–{Math.min(meta.page * meta.limit, meta.total)} of {meta.total}</span>
            <div>
              <button className="icon-btn" disabled={meta.page <= 1} onClick={() => setParam({ page: String(meta.page - 1) })} aria-label="Previous page"><ChevronLeft size={18} /></button>
              <button className="icon-btn" disabled={meta.page >= meta.totalPages} onClick={() => setParam({ page: String(meta.page + 1) })} aria-label="Next page"><ChevronRight size={18} /></button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
