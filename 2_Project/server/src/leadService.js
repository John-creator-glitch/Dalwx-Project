import crypto from 'node:crypto';
import { STATUSES, TYPES, SOURCES, staffName } from './constants.js';
import { notFound } from './errors.js';
import { openFollowUps, utcToday } from './store/query.js';

export const WORDING_VERSION = 'enquiry-v1';
const DUP_WINDOW_DAYS = 30;
export const newToken = () => crypto.randomBytes(24).toString('hex');
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const activity = (type, text, actor, extra = {}) => ({ id: uid(), type, text, actor, at: now(), ...extra });

export function buildLead(input, { isDemo = false } = {}) {
  const at = now();
  return {
    id: uid(),
    type: input.type,
    name: input.name,
    email: input.email,
    phone: input.phone,
    company: input.company,
    country: input.country,
    productId: input.productId,
    productInterest: input.productInterest,
    quantity: input.quantity,
    order: input.order,
    message: input.message,
    source: input.source,
    utm: input.utm,
    status: 'new',
    assignee: null,
    consent: { processing: true, marketing: !!input.consentMarketing, wordingVersion: WORDING_VERSION, at },
    followUps: [],
    unsubscribeToken: newToken(),
    activities: [{ id: uid(), type: 'created', text: input.order ? 'Order request received' : 'Enquiry received', actor: 'System', at }],
    isDemo,
    createdAt: at,
    updatedAt: at,
  };
}

export async function getOrThrow(store, id) {
  const lead = await store.get(id);
  if (!lead) throw notFound('Lead');
  lead.followUps ??= []; // leads stored before follow-ups existed
  if (!lead.unsubscribeToken) { lead.unsubscribeToken = newToken(); await store.save(lead); } // leads stored before unsubscribe links
  return lead;
}

const OPEN = ['new', 'contacted', 'qualified'];
/** New enquiries and orders go straight to the sales-team member with the fewest open leads (ties: first by name).
 *  pool = [{id, name}]. With nobody to give it to, the lead stays unassigned in the managers' queue. */
export async function autoAssign(store, lead, pool) {
  if (!pool?.length || lead.assignee) return null;
  const load = Object.fromEntries(pool.map((m) => [m.id, 0]));
  for (const l of await store.all({})) if (l.assignee in load && OPEN.includes(l.status) && !l.isSpam) load[l.assignee]++;
  const pick = [...pool].sort((a, b) => load[a.id] - load[b.id] || a.name.localeCompare(b.name))[0];
  lead.assignee = pick.id;
  lead.activities.push(activity('assignment', `Automatically assigned to ${pick.name} (sales team member with the fewest open leads)`, 'System'));
  return pick;
}

async function commit(store, lead) {
  lead.updatedAt = now();
  const saved = await store.save(lead);
  if (!saved) throw notFound('Lead');
  return saved;
}

export async function changeStatus(store, id, { status, note }, user) {
  const lead = await getOrThrow(store, id);
  if (lead.status === status) return lead; // no-op, no noisy history
  const from = lead.status;
  lead.status = status;
  const text = `Status changed from ${from} to ${status}${note ? ` — ${note}` : ''}`;
  lead.activities.push(activity('status', text, user.name, { from, to: status }));
  return commit(store, lead);
}

export async function addNote(store, id, { text }, user) {
  const lead = await getOrThrow(store, id);
  lead.activities.push(activity('note', text, user.name));
  return commit(store, lead);
}

export async function assign(store, id, { assignee }, user) {
  const lead = await getOrThrow(store, id);
  if ((lead.assignee ?? null) === assignee) return lead;
  lead.assignee = assignee;
  const text = assignee ? `Assigned to ${staffName(assignee)}` : 'Unassigned';
  lead.activities.push(activity('assignment', text, user.name));
  return commit(store, lead);
}

const tally = (items, keyFn) => items.reduce((acc, x) => { const k = keyFn(x); if (k) acc[k] = (acc[k] || 0) + 1; return acc; }, {});

export async function addFollowUp(store, id, { dueAt, note }, user) {
  const lead = await getOrThrow(store, id);
  lead.followUps.push({ id: uid(), dueAt, note, status: 'open', createdAt: now() });
  lead.activities.push(activity('followup', `Follow-up scheduled for ${dueAt}${note ? ` — ${note}` : ''}`, user.name));
  return commit(store, lead);
}

export async function setFollowUpStatus(store, id, fid, { status }, user) {
  const lead = await getOrThrow(store, id);
  const fu = lead.followUps.find((x) => x.id === fid);
  if (!fu) throw notFound('Follow-up');
  if (fu.status === status) return lead;
  fu.status = status;
  if (status === 'done') fu.completedAt = now(); else delete fu.completedAt;
  lead.activities.push(activity('followup', `Follow-up for ${fu.dueAt} ${status === 'done' ? 'completed' : 'reopened'}`, user.name));
  return commit(store, lead);
}

// Same email already enquired in the last 30 days? Flag it, never discard it (SRS FR-LEAD-007).
export async function flagDuplicate(store, lead) {
  const cutoff = Date.parse(lead.createdAt) - DUP_WINDOW_DAYS * 86_400_000;
  const prev = (await store.findByEmail(lead.email)).find((l) => l.id !== lead.id && Date.parse(l.createdAt) >= cutoff);
  if (!prev) return lead;
  lead.duplicateOf = prev.id;
  lead.activities.push(activity('note', `Possible duplicate: ${prev.email} also enquired on ${prev.createdAt.slice(0, 10)} (${prev.name})`, 'System'));
  return lead;
}

function withdraw(lead, text, actor) {
  if (!lead.consent.marketing) return false;
  lead.consent.marketing = false;
  lead.consent.marketingWithdrawnAt = now();
  lead.activities.push(activity('consent', text, actor));
  return true;
}
export async function withdrawMarketing(store, id, { note }, user) {
  const lead = await getOrThrow(store, id);
  if (withdraw(lead, `Marketing consent withdrawn (recorded by staff)${note ? ` — ${note}` : ''}`, user.name)) return commit(store, lead);
  return lead;
}
export async function unsubscribeByToken(store, token) {
  const lead = await store.getByToken(token);
  if (!lead) throw notFound('Unsubscribe link');
  if (withdraw(lead, 'Marketing consent withdrawn by the contact (unsubscribe link)', lead.name)) await commit(store, lead);
  return true;
}

// Counts for the dashboard / pipeline tabs. Computed in JS for MVP (fine to a few thousand leads;
// swap for a Mongo aggregation if volume grows).
export async function computeStats(store, filter) {
  const today = filter?.today || utcToday();
  const leads = await store.all(filter);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  Object.assign(byStatus, tally(leads, (l) => l.status));
  const total = leads.length;
  return {
    total,
    byStatus,
    byType: { ...Object.fromEntries(TYPES.map((t) => [t, 0])), ...tally(leads, (l) => l.type) },
    bySource: { ...Object.fromEntries(SOURCES.map((s) => [s, 0])), ...tally(leads, (l) => l.source) },
    byCountry: tally(leads, (l) => l.country),
    conversionRate: total ? Math.round((byStatus.converted / total) * 1000) / 10 : null,
    conversionDefinition: 'Converted leads ÷ all leads in the selected range × 100',
    byCampaign: Object.values(leads.reduce((acc, l) => {
      const c = l.utm?.campaign;
      if (c) { acc[c] ??= { campaign: c, leads: 0, converted: 0 }; acc[c].leads++; if (l.status === 'converted') acc[c].converted++; }
      return acc;
    }, {})).sort((a, b) => b.leads - a.leads),
    followUps: {
      overdue: leads.filter((l) => openFollowUps(l).some((x) => x.dueAt < today)).length,
      today: leads.filter((l) => openFollowUps(l).some((x) => x.dueAt === today)).length,
      open: leads.filter((l) => openFollowUps(l).length > 0).length,
    },
    hasDemoData: leads.some((l) => l.isDemo),
  };
}

// ---- Spam: hidden from lists, stats and dashboards, but kept (and restorable) so nothing is lost by mistake.
export async function markSpam(store, id, user) {
  const lead = await getOrThrow(store, id);
  if (lead.isSpam) return lead;
  lead.isSpam = true;
  lead.activities.push(activity('note', 'Marked as spam', user.name));
  return commit(store, lead);
}
export async function restoreSpam(store, id, user) {
  const lead = await getOrThrow(store, id);
  if (!lead.isSpam) return lead;
  delete lead.isSpam;
  lead.activities.push(activity('note', 'Restored from spam', user.name));
  return commit(store, lead);
}

// ---- Data retention: Lost or spam leads untouched for N months. Preview first, then anonymise on request.
// Anonymising removes who the person is (name, email, phone, company, message, notes) and keeps only what the
// statistics need (type, source, country, quantity, campaign, final status). It cannot be undone.
const MONTH_MS = 30.44 * 86_400_000;
export const retentionCutoff = (months, at = Date.now()) => new Date(at - months * MONTH_MS).toISOString();
export async function retentionCandidates(store, months, at = Date.now()) {
  const cutoff = retentionCutoff(months, at);
  const pool = [...(await store.all({ status: 'lost' })), ...(await store.all({ spam: 'only' }))];
  const seen = new Set();
  return pool.filter((l) => !seen.has(l.id) && seen.add(l.id) && !l.anonymisedAt && l.updatedAt < cutoff);
}
export function anonymise(lead, actor = 'System') {
  const at = now();
  Object.assign(lead, { name: 'Anonymised', email: `anonymised-${lead.id.slice(0, 8)}@removed.invalid`, message: '[removed under the retention policy]' });
  for (const k of ['phone', 'company', 'productInterest', 'duplicateOf', 'assignee']) delete lead[k];
  lead.assignee = null;
  lead.consent = { ...lead.consent, marketing: false };
  if (lead.order) { const { address: _a, city: _c, postcode: _p, ...keep } = lead.order; lead.order = keep; } // no delivery address kept
  lead.unsubscribeToken = newToken();
  lead.followUps = [];
  lead.anonymisedAt = at;
  lead.activities = [
    { ...lead.activities.find((a) => a.type === 'created'), text: 'Enquiry received' },
    activity('retention', 'Personal data removed under the retention policy', actor),
  ].filter((a) => a.id);
  return lead;
}
export async function anonymiseOld(store, months, user) {
  const list = await retentionCandidates(store, months);
  for (const lead of list) { anonymise(lead, user.name); await commit(store, lead); }
  return list.length;
}
