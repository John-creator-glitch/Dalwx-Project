import { z } from 'zod';
import { STATUSES, TYPES, SOURCES, STAFF } from './constants.js';
import { PAYMENTS } from './orderService.js';

const trimmed = (max, min = 0) => z.string().trim().min(min).max(max);
const optionalText = (max) => z.string().trim().max(max).optional().transform((v) => v || undefined);

// Order request from the website bucket (no online payment). The server re-prices every line from the catalogue.
export const orderSchema = z.object({
  items: z.array(z.object({
    productId: trimmed(64, 1), size: optionalText(12), color: optionalText(40),
    quantity: z.coerce.number().int().min(1).max(1000),
  })).min(1).max(20),
  address: trimmed(300, 8), city: trimmed(80, 2), postcode: optionalText(20),
  payment: z.enum(PAYMENTS),
});

// Public enquiry (Module C posts this). Wholesale needs company + quantity + country (FR-LEAD-002).
export const publicLeadSchema = z
  .object({
    type: z.enum(TYPES).default('retail'),
    name: trimmed(100, 2),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(160),
    phone: optionalText(30),
    company: optionalText(120),
    country: optionalText(60),
    productId: optionalText(64),
    productInterest: optionalText(120),
    quantity: z.coerce.number().int().min(1).max(1_000_000).optional(),
    message: trimmed(2000, 5),
    source: z.enum(SOURCES).default('website'),
    utm: z
      .object({ source: optionalText(80), medium: optionalText(80), campaign: optionalText(80) })
      .optional(),
    consentProcessing: z.literal(true, { error: 'Consent to process your enquiry is required' }),
    consentMarketing: z.boolean().default(false), // never pre-selected (SRS 8.5)
    order: orderSchema.optional(),
    website_url: z.string().max(200).optional(), // honeypot: real users leave this empty
  })
  .superRefine((v, ctx) => {
    if (v.order) for (const f of ['phone', 'country']) if (v[f] === undefined) ctx.addIssue({ code: 'custom', path: [f], message: 'Required so we can deliver your order' });
    if (v.type !== 'wholesale') return;
    for (const f of ['company', 'country', 'quantity']) {
      if (v[f] === undefined) ctx.addIssue({ code: 'custom', path: [f], message: 'Required for wholesale enquiries' });
    }
  });

const flag = (v) => v || undefined;
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((v) => { const t = Date.parse(`${v}T00:00:00Z`); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v; }, 'Not a real date');
export const listQuerySchema = z.object({
  status: z.enum(STATUSES).optional(),
  type: z.enum(TYPES).optional(),
  source: z.enum(SOURCES).optional(),
  country: z.string().trim().max(60).optional().transform(flag),
  assignee: z.string().max(60).refine((v) => v === 'unassigned' || STAFF.some((s) => s.id === v), 'Unknown staff member').optional(),
  q: z.string().trim().max(100).optional().transform(flag),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Use YYYY-MM-DD').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Use YYYY-MM-DD').optional(),
  due: z.enum(['overdue', 'today', 'open']).optional(),
  today: dateOnly.optional(), // the viewer's local date, so 'overdue'/'today' respect their timezone
  spam: z.literal('only').optional(), // spam is hidden everywhere unless asked for
  sort: z.enum(['newest', 'oldest', 'updated', 'name']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// Converted and Lost close a lead, so a short reason is required and kept in the history (Team 6 doc, section 5).
export const REASON_STATUSES = ['converted', 'lost'];
export const statusSchema = z.object({ status: z.enum(STATUSES), note: optionalText(500) })
  .superRefine((v, ctx) => {
    if (REASON_STATUSES.includes(v.status) && (v.note || '').length < 3) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: `Add a short reason (at least 3 characters) before marking a lead ${v.status}` });
    }
  });
export const noteSchema = z.object({ text: trimmed(1000, 1) });
export const followUpSchema = z.object({ dueAt: dateOnly, note: optionalText(300) });
export const followUpStatusSchema = z.object({ status: z.enum(['open', 'done']) });
export const assignSchema = z.object({ assignee: z.string().max(60).refine((v) => STAFF.some((s) => s.id === v), 'Unknown staff member').nullable() });
export const loginSchema = z.object({ email: z.string().trim().max(160), password: z.string().max(200) });

// Anonymous visit events (only sent after the visitor allows statistics). No personal data by design.
export const EVENTS = ['page_view', 'cta_click', 'form_start', 'form_submit'];
export const eventSchema = z.object({
  event: z.enum(EVENTS),
  visitorId: z.string().regex(/^[a-zA-Z0-9-]{8,64}$/, 'Invalid visitor id'),
  cta: z.string().trim().max(30).optional(),
  path: z.string().trim().max(100).optional(),
});
export const funnelQuerySchema = z.object({ from: dateOnly.optional(), to: dateOnly.optional() });

export const consentWithdrawSchema = z.object({ marketing: z.literal(false, { error: 'Staff can only record a withdrawal, never an opt-in' }), note: optionalText(300) });
export const unsubscribeSchema = z.object({ token: z.string().regex(/^[a-f0-9]{48}$/, 'Invalid link') });

// ---- Content calendar (Module F). Planning only: nothing is posted to social platforms from here.
export const PLATFORMS = ['instagram', 'facebook', 'linkedin'];
export const FORMATS = ['post', 'reel', 'carousel', 'story', 'poll', 'article'];
export const CONTENT_STATUSES = ['draft', 'review', 'approved', 'scheduled', 'published'];
// Fields WITHOUT defaults: PATCH must never reset what the request did not mention (zod v4 .partial() keeps defaults).
const contentFields = z.object({
  date: dateOnly,
  platform: z.enum(PLATFORMS),
  format: z.enum(FORMATS),
  pillar: optionalText(40),
  title: trimmed(160, 3),
  caption: z.string().trim().max(3000),
  cta: optionalText(120),
  campaign: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,39}$/, 'Use 2-40 letters, numbers or hyphens').optional().or(z.literal('').transform(() => undefined)),
  goal: z.enum(['awareness', 'traffic', 'enquiries']),
  aiAssisted: z.boolean(),
  reviewNote: optionalText(300),
});
export const contentCreateSchema = contentFields.extend({
  format: contentFields.shape.format.default('post'),
  caption: contentFields.shape.caption.default(''),
  goal: contentFields.shape.goal.default('enquiries'),
  aiAssisted: contentFields.shape.aiAssisted.default(false),
});
export const contentPatchSchema = contentFields.partial().extend({ status: z.enum(CONTENT_STATUSES).optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export const contentListSchema = z.object({
  from: dateOnly.optional(), to: dateOnly.optional(),
  platform: z.enum(PLATFORMS).optional(), status: z.enum(CONTENT_STATUSES).optional(),
});

// ---- Data retention (privacy): leads that are Lost or spam and untouched for N months are anonymised on request.
export const RETENTION_DEFAULT_MONTHS = 12;
export const retentionQuerySchema = z.object({ months: z.coerce.number().int().min(1).max(120).default(RETENTION_DEFAULT_MONTHS) });
export const retentionRunSchema = z.object({
  months: z.coerce.number().int().min(1).max(120).default(RETENTION_DEFAULT_MONTHS),
  confirm: z.literal(true, { error: 'Send confirm: true to anonymise. Use GET /api/leads/retention to preview first.' }),
});
