import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { publicLeadSchema, listQuerySchema, statusSchema, noteSchema, assignSchema, followUpSchema, followUpStatusSchema, consentWithdrawSchema, retentionQuerySchema, retentionRunSchema } from '../schemas.js';
import { leadsToCsv } from '../csv.js';
import { autoAssign, buildLead, getOrThrow, changeStatus, addNote, assign, flagDuplicate, withdrawMarketing, addFollowUp, setFollowUpStatus, computeStats, markSpam, restoreSpam, retentionCandidates, retentionCutoff, anonymiseOld } from '../leadService.js';
import { STAFF } from '../constants.js';
import { HttpError, notFound } from '../errors.js';
import { canWriteLeads, canAssign, canReceiveLead, seesOwnOnly } from '../permissions.js';
import { resolveOrder, orderQuantity, orderMessage, orderLine, PAYMENT_LABEL } from '../orderService.js';

const FILTER_KEYS = ['status', 'type', 'source', 'country', 'assignee', 'q', 'from', 'to', 'due', 'today', 'spam'];
const EXPORT_LIMIT = 5000;
const pickFilter = (q) => Object.fromEntries(FILTER_KEYS.filter((k) => q[k] !== undefined).map((k) => [k, q[k]]));

// List rows omit the heavy activity history; the detail endpoint returns everything.
const summary = ({ activities, followUps = [], unsubscribeToken: _t, ...rest }) => ({
  ...rest,
  activityCount: activities.length,
  nextFollowUp: followUps.filter((x) => x.status === 'open').map((x) => x.dueAt).sort()[0] ?? null,
});

export function leadsRouter({ store, config, rateLimits = true, logger = console, mailer, products = null, users = null }) {
  const router = Router();
  // Staff-only view of a lead: the raw token never leaves the server, only the ready-made unsubscribe link.
  const present = ({ unsubscribeToken, ...rest }) => ({ ...rest, unsubscribeUrl: unsubscribeToken ? `${config.publicUrl}/unsubscribe?token=${unsubscribeToken}` : undefined });
  const auth = requireAuth(config);

  // ---- PUBLIC: visitor enquiry (Module C forms post here) ----
  const publicLimiter = rateLimits
    ? rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false,
        message: { error: { code: 'RATE_LIMITED', message: 'Too many enquiries. Please try again later.' } } })
    : (_req, _res, next) => next();

  // One handler for all three public entry points. The two legacy URLs (product-enquiry, wholesale-enquiry) come from the
  // team's first backend module: they force the enquiry type and accept its old field names (productRef, productName).
  const legacyBody = (b, forceType) => {
    const body = { ...(b && typeof b === 'object' ? b : {}) };
    if (body.productId === undefined && body.productRef !== undefined) body.productId = body.productRef;
    if (body.productInterest === undefined && body.productName !== undefined) body.productInterest = body.productName;
    if (forceType) body.type = forceType;
    return body;
  };
  const submitEnquiry = (forceType) => async (req, res) => {
    const input = publicLeadSchema.parse(legacyBody(req.body, forceType));
    if (input.website_url) return res.status(201).json({ data: { id: 'ok' } }); // honeypot: pretend success, store nothing
    if (input.order) {
      if (!products) throw new HttpError(503, 'ORDERS_UNAVAILABLE', 'Orders are not available right now. Please send an enquiry instead.');
      const order = resolveOrder(input.order, await products.all());
      input.productInterest = order.items.length === 1 ? order.items[0].name : `${order.items.length} pieces (order)`;
      input.productId = order.items.length === 1 ? order.items[0].productId : undefined;
      input.quantity = orderQuantity(order);
      input.message = orderMessage(order, input.message);
      input.order = order;
    }
    // Route it to the concerned person: sales staff with the fewest open leads (needs a staff account that can sign in).
    const fresh = await flagDuplicate(store, buildLead(input));
    const picked = users ? await autoAssign(store, fresh, users.assignPool('sales')) : null;
    const lead = await store.insert(fresh);
    if (picked) {
      try {
        await mailer.send({ to: picked.email, subject: `${lead.order ? 'New order request' : 'New enquiry'} assigned to you: ${lead.name}`,
          text: `Hi ${picked.name.split(' ')[0]},\n\n${lead.order ? 'An order request' : 'An enquiry'} from ${lead.name}${lead.country ? ` (${lead.country})` : ''} was assigned to you${lead.productInterest ? ` about ${lead.productInterest}` : ''}${lead.quantity ? `, ${lead.quantity} piece(s)` : ''}.\n\nOpen it: ${config.publicUrl}/admin/leads/${lead.id}\nPlease reply within 2 working days.` });
      } catch (e) { logger.error?.('Assignee notification failed:', e); }
    }
    // Acknowledgement email. A mail failure must never lose or fail the enquiry.
    try {
      const out = await mailer.send({
        to: lead.email, subject: lead.order ? 'We received your DAWLX order request' : 'We received your DAWLX enquiry',
        text: lead.order
          ? `Hi ${lead.name},\n\nThank you. We received your order request:\n${lead.order.items.map((i) => `- ${orderLine(i)}`).join('\n')}\n\nNothing has been charged. We will confirm stock, delivery cost and total by email within 2 working days. Payment: ${PAYMENT_LABEL[lead.order.payment]}.\n\nWe use your details only to process this order.`
          : `Hi ${lead.name},\n\nThank you for your enquiry. A member of the DAWLX team will reply within 2 working days.\n\nWe use your details only to reply to you.`,
      });
      const full = await store.get(lead.id);
      full.activities.push({ id: crypto.randomUUID(), type: 'note', text: out.delivered ? 'Acknowledgement email sent' : 'Acknowledgement email prepared (not delivered: no mail service connected)', actor: 'System', at: new Date().toISOString() });
      await store.save(full);
    } catch (e) { logger.error?.('Acknowledgement email failed:', e); }
    res.status(201).json({ data: { id: lead.id } });
  };
  router.post('/public', publicLimiter, submitEnquiry());
  router.post('/product-enquiry', publicLimiter, submitEnquiry('retail'));
  router.post('/wholesale-enquiry', publicLimiter, submitEnquiry('wholesale'));

  // ---- PRIVATE: everything below requires a signed-in admin ----
  router.use(auth);
  // Marketing-team staff can read leads but not change or export them. Everyone else works the leads they can see.
  router.use((req, _res, next) => (req.method === 'GET' && !req.path.endsWith('/export.csv')) || canWriteLeads(req.user) ? next() : next(new HttpError(403, 'FORBIDDEN', 'Your role can view leads but not change or export them.')));

  // Sales staff only ever see the leads assigned to them (an id that is not theirs answers "not found").
  const scope = (req) => (seesOwnOnly(req.user) ? { assignee: req.user.id } : {});
  router.param('id', async (req, _res, next, id) => {
    if (!seesOwnOnly(req.user)) return next();
    const l = await store.get(id);
    return next(l && l.assignee !== req.user.id ? notFound('Lead') : undefined);
  });

  // Who a lead can be given to: managers and staff (never an admin), shown with their team.
  router.get('/staff', async (req, res) => {
    const list = users ? (await users.list()).filter((u) => u.active !== false) : STAFF;
    res.json({ data: list.filter((s) => canReceiveLead(req.user, s)) });
  });

  // Data retention (admin only). Preview first; anonymising cannot be undone.
  const adminOnly = requireRole('admin');
  router.get('/retention', adminOnly, async (req, res) => {
    const { months } = retentionQuerySchema.parse(req.query);
    const list = await retentionCandidates(store, months);
    res.json({ data: { months, cutoff: retentionCutoff(months), count: list.length,
      leads: list.map((l) => ({ id: l.id, name: l.name, status: l.status, isSpam: !!l.isSpam, lastChange: l.updatedAt })) } });
  });
  router.post('/retention/run', adminOnly, async (req, res) => {
    const { months } = retentionRunSchema.parse(req.body ?? {});
    const anonymised = await anonymiseOld(store, months, req.user);
    logger.info?.(`Retention: ${req.user.email} anonymised ${anonymised} lead(s) older than ${months} months`);
    res.json({ data: { months, anonymised } });
  });

  router.get('/stats', async (req, res) => {
    const q = listQuerySchema.parse(req.query);
    res.json({ data: await computeStats(store, { ...pickFilter(q), ...scope(req) }) });
  });

  router.get('/', async (req, res) => {
    const q = listQuerySchema.parse(req.query);
    const { items, total } = await store.find({ ...pickFilter(q), ...scope(req) }, { sort: q.sort, page: q.page, limit: q.limit });
    res.json({
      data: items.map(summary),
      meta: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
    });
  });

  // Declared before '/:id'. Honours the same filters as the list; audit-logged (SRS 10.1).
  router.get('/export.csv', async (req, res) => {
    const q = listQuerySchema.parse(req.query);
    const leads = (await store.all({ ...pickFilter(q), ...scope(req) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, EXPORT_LIMIT);
    logger.info?.(`[audit] ${req.user.email} exported ${leads.length} leads`);
    res.type('text/csv; charset=utf-8')
      .attachment(`dawlx-leads-${new Date().toISOString().slice(0, 10)}.csv`)
      .send(leadsToCsv(leads));
  });

  router.get('/:id', async (req, res) => res.json({ data: present(await getOrThrow(store, req.params.id)) }));

  router.patch('/:id/status', async (req, res) =>
    res.json({ data: present(await changeStatus(store, req.params.id, statusSchema.parse(req.body), req.user)) }));

  // Only managers and admins hand leads out. Staff cannot assign, and nobody can hand a lead up to an admin.
  router.patch('/:id/assignee', async (req, res) => {
    if (!canAssign(req.user)) throw new HttpError(403, 'FORBIDDEN', 'Only managers and admins can assign leads.');
    const body = assignSchema.parse(req.body);
    const pool = users ? (await users.list()) : STAFF;
    const target = pool.find((s) => s.id === body.assignee) ?? STAFF.find((s) => s.id === body.assignee);
    if (body.assignee && !canReceiveLead(req.user, target)) throw new HttpError(400, 'VALIDATION_ERROR', 'Leads can be assigned to managers and staff only.');
    res.json({ data: present(await assign(store, req.params.id, body, req.user)) });
  });

  router.delete('/:id', async (req, res) => res.json({ data: present(await markSpam(store, req.params.id, req.user)) })); // marks as spam, never deletes
  router.post('/:id/restore', async (req, res) => res.json({ data: present(await restoreSpam(store, req.params.id, req.user)) }));
  router.post('/:id/notes', async (req, res) =>
    res.status(201).json({ data: present(await addNote(store, req.params.id, noteSchema.parse(req.body), req.user)) }));

  router.post('/:id/followups', async (req, res) =>
    res.status(201).json({ data: present(await addFollowUp(store, req.params.id, followUpSchema.parse(req.body), req.user)) }));

  router.patch('/:id/followups/:fid', async (req, res) =>
    res.json({ data: present(await setFollowUpStatus(store, req.params.id, req.params.fid, followUpStatusSchema.parse(req.body), req.user)) }));

  // Staff can record that a person withdrew marketing consent (opt-in can only come from the person).
  router.patch('/:id/consent', async (req, res) =>
    res.json({ data: present(await withdrawMarketing(store, req.params.id, consentWithdrawSchema.parse(req.body), req.user)) }));

  return router;
}
