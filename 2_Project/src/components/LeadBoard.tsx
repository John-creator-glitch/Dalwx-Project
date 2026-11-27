// Board (kanban) view of the pipeline: one column per stage. Moving a lead to "Converted" or "Lost" needs a reason, so
// those moves are made on the lead page; the board only moves leads between the stages that need no reason.
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { STATUSES, type LeadStatus, type LeadSummary, type Staff } from '@/lib/types';
import { STATUS_LABEL, dueLabel } from '@/lib/format';

const FREE: LeadStatus[] = ['new', 'contacted', 'qualified'];

type Props = { rows: LeadSummary[]; staff: Staff[]; canEdit: boolean; onMoved: () => void; onError: (m: string) => void; truncated: boolean };

export default function LeadBoard({ rows, staff, canEdit, onMoved, onError, truncated }: Props) {
  const name = (id: string | null) => staff.find((s) => s.id === id)?.name ?? 'Unassigned';
  const move = async (l: LeadSummary, to: LeadStatus) => {
    try { await api.setStatus(l.id, to); onMoved(); } catch (e) { onError(e instanceof Error ? e.message : 'Could not move the lead.'); }
  };
  return (
    <div className="board-wrap">
      {truncated && <p className="banner">Showing the 100 most recently updated leads. Use the filters to narrow down.</p>}
      {canEdit && <p className="muted small">Cards move between New, Contacted and Qualified here. To mark a lead Converted or Lost, open it and give a short reason.</p>}
      <div className="board" role="list" aria-label="Pipeline board">
        {STATUSES.map((s) => {
          const col = rows.filter((l) => l.status === s);
          return (
            <section key={s} className="board-col" role="listitem" aria-label={`${STATUS_LABEL[s]}, ${col.length} leads`}>
              <h3>{STATUS_LABEL[s]} <em>{col.length}</em></h3>
              {col.map((l) => (
                <article key={l.id} className="board-card">
                  <Link to={`/admin/leads/${l.id}`}><b>{l.name}</b></Link>
                  <small>{l.productInterest ?? l.company ?? l.email}{l.quantity ? ` × ${l.quantity}` : ''}</small>
                  <small><span className={`tag tag-${l.type}`}>{l.type === 'wholesale' ? 'Wholesale' : 'Retail'}</span> {name(l.assignee)}</small>
                  {l.nextFollowUp && <small className={`due due-${dueLabel(l.nextFollowUp).tone}`}>{dueLabel(l.nextFollowUp).text}</small>}
                  {canEdit && FREE.includes(s) && (
                    <select aria-label={`Move ${l.name} to`} value="" onChange={(e) => { if (e.target.value) void move(l, e.target.value as LeadStatus); }}>
                      <option value="">Move to…</option>
                      {FREE.filter((x) => x !== s).map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}
                    </select>
                  )}
                </article>
              ))}
              {col.length === 0 && <p className="muted small">None</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
