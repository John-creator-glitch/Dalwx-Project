// Module D: staff accounts. Super admin and admin only (the server enforces it; the page also explains it).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/auth/AuthContext';

type Member = { id: string; name: string; email: string; role: 'admin' | 'manager' | 'staff'; team?: 'sales' | 'marketing'; active: boolean; hasPassword: boolean };
type AuditRow = { id: string; at: string; actor: string; role: string; action: string };
type Retention = { months: number; cutoff: string; count: number; leads: { id: string; name: string; status: string; isSpam: boolean; lastChange: string }[] };
const blank = { name: '', email: '', role: 'staff', team: 'sales', password: '' };

export default function Staff() {
  const { user } = useAuth();
  const [items, setItems] = useState<Member[]>([]);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [ret, setRet] = useState<Retention | null>(null);
  const [months, setMonths] = useState(12);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const load = useCallback(() => { apiRequest<{ data: Member[] }>('/api/staff').then((r) => setItems(r.data)).catch((e: ApiError) => setError(e.message)); }, []);
  const loadAudit = useCallback(() => { apiRequest<{ data: AuditRow[] }>('/api/audit', { query: { limit: 50 } }).then((r) => setAudit(r.data)).catch(() => {}); }, []);
  useEffect(load, [load]);
  useEffect(loadAudit, [loadAudit]);
  if (user && user.role !== 'admin' && user.role !== 'super_admin') return <p className="banner" role="alert">Only admins can manage staff.</p>;
  const isSuper = user?.role === 'super_admin';
  const canEditRow = (m: Member) => m.id !== user?.id && (isSuper || m.role !== 'admin');

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setError(''); setNote('');
    try { await fn(); setNote(ok); load(); } catch (e) { setError(e instanceof ApiError ? e.message : 'Failed.'); }
  };
  const add = (e: FormEvent) => { e.preventDefault(); void act(async () => { await apiRequest('/api/staff', { method: 'POST', body: { name: form.name, email: form.email, role: form.role, password: form.password, ...(form.role === 'staff' ? { team: form.team } : {}) } }); setForm(blank); }, 'Staff member added.'); };
  const patch = (m: Member, body: object, ok: string) => act(() => apiRequest(`/api/staff/${m.id}`, { method: 'PATCH', body }), ok);
  const previewRetention = () => act(async () => { setRet((await apiRequest<{ data: Retention }>('/api/leads/retention', { query: { months } })).data); }, 'Preview ready. Nothing has been changed.');
  const runRetention = () => {
    if (!ret || ret.count === 0 || !window.confirm(`Remove personal data from ${ret.count} lead(s)? This cannot be undone.`)) return;
    void act(async () => { const r = await apiRequest<{ data: { anonymised: number } }>('/api/leads/retention/run', { method: 'POST', body: { months, confirm: true } }); setRet(null); setNote(`${r.data.anonymised} lead(s) anonymised.`); }, 'Done.');
  };
  const setPw = (m: Member) => { const pw = window.prompt(`New password for ${m.name} (at least 10 characters)`); if (pw) void patch(m, { password: pw }, 'Password set.'); };

  return (
    <>
      <header className="page-head"><div><h1>Staff</h1><p className="muted">Who can do what:</p>
        <ul className="small">
          <li><b>Super admin</b> (the service provider's technical account, not the shop owner): can do everything, and is the only one who creates or edits admins.</li>
          <li><b>Admin</b> (the shop owner): creates and manages managers and staff, edits products, runs data retention, reads the audit log, and sees everything in the shop.</li>
          <li><b>Manager</b>: sees all leads, assigns and re-assigns them to managers and staff, exports leads, reads both dashboards.</li>
          <li><b>Staff, sales team</b>: works only the leads assigned to them (notes, follow-ups, status). New enquiries and orders go to the sales staff member with the fewest open leads.</li>
          <li><b>Staff, marketing team</b>: content calendar, AI studio and dashboards; can read leads but not change or export them.</li>
          <li>Staff can never assign leads, and nobody can hand a lead up to an admin.</li>
        </ul></div></header>
      {error && <p className="banner" role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      <section className="card">
        <h2>Add staff member</h2>
        <form onSubmit={add} className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <label>Name<input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label>Role<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="staff">Staff</option><option value="manager">Manager</option>{isSuper && <option value="admin">Admin (shop owner)</option>}</select></label>
          {form.role === 'staff' && <label>Team<select value={form.team} onChange={(e) => setForm({ ...form, team: e.target.value })}><option value="sales">Sales</option><option value="marketing">Marketing</option></select></label>}
          <label>Password (10+ characters)<input required type="password" minLength={10} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          <button className="btn primary">Add</button>
        </form>
      </section>
      <section className="card flush">
        <div className="table-wrap"><table>
          <thead><tr><th>Name</th><th>Role</th><th>Status</th><th></th></tr></thead>
          <tbody>
            <tr><td><b>Service provider</b><br /><span className="muted small">Technical account (set in the server settings)</span></td><td>Super admin</td><td>Active</td><td></td></tr>
            {items.map((m) => (
              <tr key={m.id}>
                <td><b>{m.name}</b><br /><span className="muted small">{m.email}</span></td>
                <td className="row" style={{ gap: 6 }}>
                  <select aria-label={`Role for ${m.name}`} value={m.role} disabled={!canEditRow(m)} onChange={(e) => void patch(m, { role: e.target.value }, 'Role updated.')}><option value="staff">Staff</option><option value="manager">Manager</option>{(isSuper || m.role === 'admin') && <option value="admin">Admin</option>}</select>
                  {m.role === 'staff' && <select aria-label={`Team for ${m.name}`} value={m.team ?? 'sales'} disabled={!canEditRow(m)} onChange={(e) => void patch(m, { team: e.target.value }, 'Team updated.')}><option value="sales">Sales</option><option value="marketing">Marketing</option></select>}
                </td>
                <td>{m.active ? (m.hasPassword ? 'Active' : 'Active, no password (cannot sign in)') : 'Disabled'}</td>
                <td className="row" style={{ gap: 6 }}>
                  {canEditRow(m) && <button className="btn ghost" onClick={() => setPw(m)}>Set password</button>}
                  {canEditRow(m) && <button className="btn ghost" onClick={() => void patch(m, { active: !m.active }, m.active ? 'Disabled.' : 'Enabled.')}>{m.active ? 'Disable' : 'Enable'}</button>}
                </td>
              </tr>))}
          </tbody>
        </table></div>
      </section>
      <section className="card">
        <h2>Data retention</h2>
        <p className="muted small">Lost or spam leads that nobody has touched for a while keep personal data without a reason. Preview them, then remove the personal data (name, email, phone, company, message, notes). Counts by source, country and stage stay. This cannot be undone.</p>
        <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <label>Older than (months)<input type="number" min={1} max={120} value={months} onChange={(e) => { setMonths(Math.max(1, Number(e.target.value) || 12)); setRet(null); }} /></label>
          <button className="btn ghost" onClick={() => void previewRetention()}>Preview</button>
          {ret && <button className="btn primary" disabled={ret.count === 0} onClick={runRetention}>Anonymise {ret.count} lead(s)</button>}
        </div>
        {ret && <p className="small" role="status">{ret.count === 0 ? 'No leads are due for removal.' : `${ret.count} lead(s) last changed before ${ret.cutoff.slice(0, 10)}: ${ret.leads.slice(0, 5).map((l) => l.name).join(', ')}${ret.count > 5 ? '…' : ''}`}</p>}
      </section>
      <section className="card flush">
        <div className="row" style={{ justifyContent: 'space-between', padding: '12px 16px 0' }}><h2>Audit log</h2><button className="btn ghost" onClick={loadAudit}>Refresh</button></div>
        <p className="muted small" style={{ padding: '0 16px' }}>Who changed or exported what, and when. It records the action and the person, never the contents of notes or messages. The latest 50 are shown.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>When</th><th>Who</th><th>Action</th></tr></thead>
          <tbody>{audit.map((a) => <tr key={a.id}><td className="muted small">{new Date(a.at).toLocaleString()}</td><td>{a.actor}<br /><span className="muted small">{a.role}</span></td><td><code>{a.action}</code></td></tr>)}
            {audit.length === 0 && <tr><td colSpan={3} className="muted">Nothing recorded yet.</td></tr>}</tbody>
        </table></div>
      </section>
    </>
  );
}
