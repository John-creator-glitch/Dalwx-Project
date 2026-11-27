// Filter semantics shared by both stores. Filter keys:
// status,type,source,country,assignee('unassigned'|staffId),q,from,to(ISO dates)
export const utcToday = () => new Date().toISOString().slice(0, 10);
export const openFollowUps = (lead) => (lead.followUps || []).filter((x) => x.status === 'open');
// 'overdue' = open follow-up due before today, 'today' = due today, 'open' = any open follow-up
export function followUpMatches(lead, due, today = utcToday()) {
  const open = openFollowUps(lead);
  if (due === 'open') return open.length > 0;
  if (due === 'today') return open.some((x) => x.dueAt === today);
  return open.some((x) => x.dueAt < today);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SEARCH_FIELDS = ['name', 'email', 'company', 'productInterest', 'message'];
const endOfDay = (d) => (d.length <= 10 ? `${d}T23:59:59.999Z` : d);

export function matchesFilter(lead, f = {}) {
  if (f.spam === 'only' ? !lead.isSpam : lead.isSpam) return false; // spam is hidden unless asked for
  if (f.status && lead.status !== f.status) return false;
  if (f.type && lead.type !== f.type) return false;
  if (f.source && lead.source !== f.source) return false;
  if (f.country && (lead.country || '').toLowerCase() !== f.country.toLowerCase()) return false;
  if (f.assignee) {
    if (f.assignee === 'unassigned' ? lead.assignee : lead.assignee !== f.assignee) return false;
  }
  if (f.due && !followUpMatches(lead, f.due, f.today)) return false;
  if (f.from && lead.createdAt < f.from) return false;
  if (f.to && lead.createdAt > endOfDay(f.to)) return false;
  if (f.q) {
    const needle = f.q.toLowerCase();
    if (!SEARCH_FIELDS.some((k) => String(lead[k] || '').toLowerCase().includes(needle))) return false;
  }
  return true;
}

export function toMongoQuery(f = {}) {
  const q = { isSpam: f.spam === 'only' ? true : { $ne: true } };
  if (f.status) q.status = f.status;
  if (f.type) q.type = f.type;
  if (f.source) q.source = f.source;
  if (f.country) q.country = { $regex: `^${esc(f.country)}$`, $options: 'i' };
  if (f.assignee) q.assignee = f.assignee === 'unassigned' ? null : f.assignee;
  if (f.due) {
    const today = f.today || utcToday();
    const cond = { status: 'open', ...(f.due === 'today' && { dueAt: today }), ...(f.due === 'overdue' && { dueAt: { $lt: today } }) };
    q.followUps = { $elemMatch: cond };
  }
  if (f.from || f.to) q.createdAt = { ...(f.from && { $gte: f.from }), ...(f.to && { $lte: endOfDay(f.to) }) };
  if (f.q) q.$or = SEARCH_FIELDS.map((k) => ({ [k]: { $regex: esc(f.q), $options: 'i' } }));
  return q;
}

export const SORTS = {
  newest: { field: 'createdAt', dir: -1 },
  oldest: { field: 'createdAt', dir: 1 },
  updated: { field: 'updatedAt', dir: -1 },
  name: { field: 'name', dir: 1 },
};

export function compareBy(sortKey = 'newest') {
  const { field, dir } = SORTS[sortKey] || SORTS.newest;
  return (a, b) => String(a[field]).localeCompare(String(b[field]), undefined, { sensitivity: 'base' }) * dir;
}
