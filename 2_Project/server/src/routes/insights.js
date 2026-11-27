// Sales and marketing dashboards + AI drafting for leads. Signed-in staff (admin and sales). Read-only except AI drafts (nothing is sent).
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { scoreLead } from '../scoringService.js';
import { computeFunnel } from '../analyticsService.js';
import { generate, draftLeadEmail, aiStatus, KINDS } from '../aiService.js';
import { getOrThrow } from '../leadService.js';
import { HttpError, notFound } from '../errors.js';
import { seesOwnOnly } from '../permissions.js';

const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
const tally = (xs, f) => xs.reduce((m, x) => { const k = f(x) ?? 'unknown'; m[k] = (m[k] || 0) + 1; return m; }, {});
const WEEK = 7 * 86400_000;
/** Leads received per week for the last 8 weeks (oldest first). Real counts only. */
const weeklyCounts = (leads, weeks = 8) => {
  const end = Date.now(); const out = Array.from({ length: weeks }, (_, i) => ({ weekStart: new Date(end - (weeks - i) * WEEK).toISOString().slice(0, 10), leads: 0 }));
  for (const l of leads) { const age = Math.floor((end - new Date(l.createdAt).getTime()) / WEEK); if (age >= 0 && age < weeks) out[weeks - 1 - age].leads++; }
  return out;
};
const METRICS = [
  { name: 'Total leads', formula: 'Count of enquiries received', source: 'Lead database' },
  { name: 'Conversion rate (leads)', formula: 'Converted leads / all leads', source: 'Lead status set by staff' },
  { name: 'Website conversion', formula: 'Visitors who sent an enquiry / visitors', source: 'First-party events (only visitors who allowed statistics)' },
  { name: 'Lead score', formula: 'Sum of rule points 0 to 100 (reasons shown per lead)', source: 'Rules-based scoring, no model' },
  { name: 'Quality by channel', formula: 'Average score and conversion per lead source', source: 'Lead source and score' },
  { name: 'Marketing opt-in rate', formula: 'Leads who ticked marketing consent / all leads', source: 'Consent records' },
];
const scored = (leads) => leads.map((l) => ({ lead: l, ...scoreLead(l) }));
const brief = ({ lead: l, score, tier, reasons, nextAction }) => ({ id: l.id, name: l.name, company: l.company, type: l.type, country: l.country, source: l.source, status: l.status, assignee: l.assignee ?? null, quantity: l.quantity ?? null, productInterest: l.productInterest ?? null, createdAt: l.createdAt, score, tier, reasons, nextAction });

const generateSchema = z.object({
  kind: z.enum(KINDS),
  topic: z.string().trim().min(1).max(200),
  platform: z.string().trim().min(1).max(30).default('Instagram'),
  tone: z.enum(['casual', 'minimal', 'wholesale']).default('casual'),
  productName: z.string().trim().max(120).optional(),
  productDescription: z.string().trim().max(500).optional(),
  facts: z.array(z.string().trim().max(200)).max(10).default([]),
}).strict();

export function insightsRouter({ store, config }) {
  const router = Router();
  router.use(requireAuth(config));
  const mine = (req) => (seesOwnOnly(req.user) ? { assignee: req.user.id } : {}); // sales staff: only their own leads
  const mayOpen = (req, lead) => { if (seesOwnOnly(req.user) && lead.assignee !== req.user.id) throw notFound('Lead'); return lead; };

  // SALES TEAM: who to call first, what is overdue, how the pipeline looks.
  router.get('/sales', async (req, res) => {
    const all = scored(await store.all(mine(req)));
    const open = all.filter((x) => x.tier !== 'closed');
    const today = new Date().toISOString().slice(0, 10);
    const followUps = all.flatMap(({ lead }) => (lead.followUps || []).filter((f) => f.status === 'open').map((f) => ({ leadId: lead.id, name: lead.name, note: f.note, dueAt: f.dueAt, overdue: f.dueAt < today })))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    const workload = {};
    for (const x of open) { const k = x.lead.assignee ?? 'unassigned'; workload[k] = (workload[k] || 0) + 1; }
    res.json({ data: {
      tiers: { hot: open.filter((x) => x.tier === 'hot').length, warm: open.filter((x) => x.tier === 'warm').length, cold: open.filter((x) => x.tier === 'cold').length },
      priority: open.sort((a, b) => b.score - a.score).slice(0, 8).map(brief),
      followUps: followUps.slice(0, 10), overdueCount: followUps.filter((f) => f.overdue).length,
      pipeline: tally(all.map((x) => x.lead), (l) => l.status), workload,
      unassigned: open.filter((x) => !x.lead.assignee).length,
      method: 'Rules-based score from 0 to 100 (see each lead for the reasons). Hot is 65 or more, warm 35 to 64.',
      hasDemoData: all.some((x) => x.lead.isDemo),
    } });
  });

  // DIGITAL MARKETING TEAM: which channels bring leads, and which bring GOOD leads.
  router.get('/marketing', async (req, res) => {
    const leads = scored(await store.all(mine(req)));
    const [funnel, content] = await Promise.all([computeFunnel(store, {}), store.allContent()]);
    const sources = {};
    for (const x of leads) {
      const s = (sources[x.lead.source ?? 'unknown'] ??= { source: x.lead.source ?? 'unknown', leads: 0, converted: 0, hot: 0, scoreSum: 0 });
      s.leads++; s.scoreSum += x.score; if (x.lead.status === 'converted') s.converted++; if (x.tier === 'hot') s.hot++;
    }
    const bySource = Object.values(sources).map(({ scoreSum, ...s }) => ({ ...s, avgScore: Math.round(scoreSum / s.leads), conversionRate: pct(s.converted, s.leads) })).sort((a, b) => b.leads - a.leads);
    const campaigns = {};
    for (const x of leads) { const c = x.lead.utm?.campaign; if (c) { campaigns[c] ??= { campaign: c, leads: 0, converted: 0 }; campaigns[c].leads++; if (x.lead.status === 'converted') campaigns[c].converted++; } }
    res.json({ data: {
      weeklyLeads: weeklyCounts(leads.map((x) => x.lead)),
      metricDefinitions: METRICS,
      funnel, bySource, campaigns: Object.values(campaigns).sort((a, b) => b.leads - a.leads),
      content: { total: content.length, byStatus: tally(content, (c) => c.status), byPlatform: tally(content, (c) => c.platform), aiAssisted: content.filter((c) => c.aiAssisted).length, awaitingReview: content.filter((c) => c.status === 'review').length },
      marketingOptInRate: pct(leads.filter((x) => x.lead.consent?.marketing).length, leads.length),
      totalLeads: leads.length,
      hasDemoData: funnel.hasDemoData || leads.some((x) => x.lead.isDemo),
    } });
  });

  router.get('/leads/:id/score', async (req, res) => {
    const lead = mayOpen(req, await getOrThrow(store, req.params.id));
    res.json({ data: scoreLead(lead) });
  });

  // AI drafting. Nothing is sent or posted: the person reviews, edits, then uses it.
  router.get('/ai/status', (req, res) => { res.json({ data: aiStatus() }); });
  router.post('/ai/generate', async (req, res) => { res.json({ data: await generate(generateSchema.parse(req.body)) }); });
  router.post('/leads/:id/draft-email', async (req, res) => {
    const { purpose } = z.object({ purpose: z.enum(['reply', 'promo']).default('reply') }).parse(req.body ?? {});
    const lead = mayOpen(req, await getOrThrow(store, req.params.id));
    if (purpose === 'promo' && !lead.consent?.marketing) throw new HttpError(409, 'NO_MARKETING_CONSENT', 'This person did not agree to marketing emails, so a promotional email cannot be drafted.');
    res.json({ data: await draftLeadEmail(lead, { purpose }) });
  });
  return router;
}
