# DAWLX API

Base URL: `http://localhost:4000` (in dev the client proxies `/api/*`). JSON in/out.
Success: `{ "data": ..., "meta"?: ... }`. Error: `{ "error": { "code", "message", "details"? } }`.
Codes: `VALIDATION_ERROR` 400 (details = `[{field,message}]`), `UNAUTHENTICATED` 401, `INVALID_CREDENTIALS` 401,
`NOT_FOUND` 404, `RATE_LIMITED` 429, `TOO_LARGE` 413, `BAD_JSON` 400, `INTERNAL` 500.
Private routes need `Authorization: Bearer <token>`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | no | `{ok, store}` |
| POST | `/api/auth/login` | no (10/15min) | `{email,password}` -> `{token,user}` |
| GET | `/api/auth/me` | yes | current user |
| POST | `/api/leads/public` | no (30/15min) | visitor enquiry (Module C) -> `201 {data:{id}}` |
| POST | `/api/events` | no (120/min) | anonymous visit event `{visitorId,event: page_view\|cta_click\|form_start\|form_submit, cta?, path?}` -> 204. Send only after the visitor allowed statistics |
| GET | `/api/analytics/funnel` | yes | `?from&to` -> `{steps[], visitors, enquiries, websiteConversionRate, byCta, definition, hasDemoData}` |
| GET | `/api/leads/export.csv` | yes | CSV of current filters (max 5000, formula-injection safe) |
| POST | `/api/leads/:id/followups` | yes | `{dueAt:'YYYY-MM-DD', note?}` |
| PATCH | `/api/leads/:id/followups/:fid` | yes | `{status:'open'\|'done'}` |
| PATCH | `/api/leads/:id/consent` | yes | `{marketing:false, note?}` staff records a withdrawal (opt-in is rejected 400) |
| POST | `/api/unsubscribe` | no (20/15min) | `{token}` from the lead's `unsubscribeUrl`; idempotent; unknown token 404 |
| GET | `/api/content` | yes | posts `?from&to&platform&status`, each with `trackingUrl` and `campaignLeads` |
| GET | `/api/content/summary` | yes | `?today=` -> counts, `awaitingReview`, `next7Days`, `overdueUnapproved` |
| POST | `/api/content` | yes | create (always starts as `draft`) |
| GET/PATCH/DELETE | `/api/content/:id` | yes | PATCH may include `status`; review rules return `409 REVIEW_REQUIRED` |
| GET | `/api/leads` | yes | list (see filters) -> `{data:LeadSummary[], meta:{page,limit,total,totalPages}}` |
| GET | `/api/leads/stats` | yes | counts, same filters as list (ignores page/sort) |
| GET | `/api/leads/staff` | yes | assignable staff `[{id,name}]` |
| GET | `/api/leads/:id` | yes | full lead incl. `activities[]` |
| PATCH | `/api/leads/:id/status` | yes | `{status, note?}`; same status = no-op |
| PATCH | `/api/leads/:id/assignee` | yes | `{assignee: staffId \| null}` |
| POST | `/api/leads/:id/notes` | yes | `{text}` (1-1000 chars) -> full lead |

## List/stats filters (query string)
`status` new\|contacted\|qualified\|converted\|lost, `type` retail\|wholesale, `source` website\|instagram\|facebook\|linkedin\|referral\|other,
`country` (case-insensitive exact), `assignee` staffId or `unassigned`, `q` (name/email/company/product/message contains),
`due` overdue\|today\|open (open follow-ups), `today` (viewer's local YYYY-MM-DD, used by `due` and stats), `from`,`to` (YYYY-MM-DD, `to` inclusive), `sort` newest\|oldest\|updated\|name, `page` (>=1), `limit` (1-100, default 20).
Unknown/invalid values return 400 (never silently ignored).

## POST /api/leads/public body (Module C contract)
```json
{
  "type": "retail | wholesale",         // default retail
  "name": "2-100 chars", "email": "valid email",
  "phone": "optional", "message": "5-2000 chars",
  "company": "required if wholesale", "country": "required if wholesale", "quantity": "int >=1, required if wholesale",
  "productId": "optional", "productInterest": "optional",
  "source": "website|instagram|...",     // default website
  "utm": { "source": "", "medium": "", "campaign": "" },
  "consentProcessing": true,            // MUST be true
  "consentMarketing": false,            // never pre-tick in the UI (SRS 8.5)
  "website_url": ""                     // honeypot: hidden field, must stay empty
}
```
Lead detail (staff only) includes `unsubscribeUrl` (the raw token is never returned). `duplicateOf` is set when the same email enquired within 30 days. An acknowledgement email is attempted after save; a mail failure never fails the enquiry.
Server lowercases email, stores consent `{processing, marketing, wordingVersion, at}`, creates status `new`.

## Lead object
`id, type, name, email, phone?, company?, country?, productId?, productInterest?, quantity?, message, source, utm?, status, assignee (staffId|null),
consent{processing,marketing,wordingVersion,at}, activities[{id,type: created|status|note|assignment, text, actor, at}], isDemo, createdAt, updatedAt` (ISO UTC strings).
`isDemo: true` marks seeded sample data; the UI must label it (SRS FR-AN-005).

## Stats object
`total, byStatus, byType, bySource, byCountry, conversionRate (converted/total*100, 1dp, null if empty), conversionDefinition, hasDemoData`.

## Roles, staff, products and AI (added)
Roles: `admin` (everything), `sales` (leads, content, dashboards, AI) and `marketing` (content, dashboards, AI; leads are read-only, no lead export). Role failures return `403 FORBIDDEN`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET / POST | `/api/staff` | admin | list staff / create `{name,email,role,password}` (password min 10) |
| PATCH | `/api/staff/:id` | admin | change role, name, password or `active` (the owner account cannot be changed) |
| GET | `/api/products` | no | public catalogue `?category&q&sort` |
| POST / PATCH / DELETE | `/api/products[/:id]` | admin | strict field whitelist |
| PUT | `/api/products/:id/images` | admin | raw JPEG/PNG/WebP body, max 3 MB, 6 per product |
| DELETE | `/api/products/:id/images/:name` | admin | remove one photo |
| GET | `/api/insights/sales` | yes | hot/warm/cold leads, overdue follow-ups |
| GET | `/api/insights/marketing` | yes | funnel, quality by channel, content status |
| GET | `/api/insights/leads/:id/score` | yes | rules-based score 0-100 with reasons and next action |
| POST | `/api/insights/ai/generate` | yes | `{kind: caption\|social_post\|product_description\|email, topic, tone, ...}` -> labelled draft |
| POST | `/api/insights/leads/:id/draft-email` | yes | `{purpose: reply\|promo}`; promo needs marketing consent (else 409) |

## Added in the final integration
`Status` rule: `PATCH /api/leads/:id/status` with `converted` or `lost` needs `note` (at least 3 characters), else `400 VALIDATION_ERROR` on `note`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/leads/product-enquiry` | no | alias of `/api/leads/public` with `type: retail` forced. Also accepts the old field names `productRef`, `productName`. Consent still required |
| POST | `/api/leads/wholesale-enquiry` | no | alias with `type: wholesale` forced (company, country, quantity required) |
| DELETE | `/api/leads/:id` | yes | marks the lead as spam. Never deletes. Spam is hidden from lists, stats, CSV and dashboards |
| POST | `/api/leads/:id/restore` | yes | takes a lead out of spam |
| GET | `/api/leads?spam=only` | yes | list only spam leads (also works on stats and CSV) |
| GET | `/api/leads/retention` | admin | `?months=12` preview: Lost or spam leads untouched for that long `{months,cutoff,count,leads[]}`. Changes nothing |
| POST | `/api/leads/retention/run` | admin | `{months?:12, confirm:true}` removes name, email, phone, company, message, notes and follow-ups from those leads; keeps type, source, country, quantity, campaign and final status. Cannot be undone |
| GET | `/api/dashboard/stats` | yes | one-call summary `{leads{total,new,contacted,qualified,converted,lost,conversionRate,overdueFollowUps,dueToday}, products{total,active}\|null, content{total,upcoming,awaitingReview}, recentLeads[5], hasDemoData}` |
| POST | `/api/content/:id/generate-caption` | yes | drafts a caption for a draft or in-review post, saves it, marks it AI-assisted and moves it to review. `409` for approved, scheduled or published posts |
| GET | `/api/audit` | admin | `?limit` (max 500): who did what and when. Actions and people only, never note or message contents |
| GET | `/api/insights/marketing` | yes | also returns `weeklyLeads` (8 weeks, real counts) and `metricDefinitions` |

`kind` for `/api/insights/ai/generate` also accepts `video_script`, `press_release` and `campaign_ideas`. Lead write routes and `/api/leads/export.csv` return `403` for the marketing role.
