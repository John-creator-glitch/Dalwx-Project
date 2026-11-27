# DAWLX security self-audit (26 Nov 2026)

Method: black-box tests against a local server (about 90 checks) plus code review. Re-run with `npm --prefix server test` (includes test/security.test.js).

## Held up (tested)
- Every private route returns 401 without a token; sales role gets 403 on staff and product writes.
- Forged tokens (alg none, wrong signature, wrong algorithm) are rejected; a disabled account's token dies at once.
- Login: same error for unknown user and wrong password, NoSQL-operator login rejected, 10 tries per 15 min.
- Input: unknown fields, deep JSON, oversize bodies, malformed JSON, prototype keys, path tricks (../, %2e, %00) all rejected with no stack trace.
- Uploads: HTML and SVG refused, type decided by magic bytes, 3 MB cap, served with nosniff and a strict CSP.
- CSV export neutralises =, +, -, @ cells. CORS only allows the configured origin. X-Forwarded-For does not bypass limits.
- AI: promo draft without marketing consent returns 409; injected text in a topic or lead message is flagged by the brand-voice check and always needs human review.

## Fixed in this audit
1. JWT algorithm is now pinned to HS256 on sign and verify.
2. Production refuses JWT_SECRET shorter than 32 characters and ADMIN_PASSWORD shorter than 12.
3. TRUST_PROXY setting added so rate limits work behind a reverse proxy (otherwise all visitors share one limit).

## Open / accepted (be honest about these in the viva)
- react-router-dom 6 has 2 moderate advisories (open redirect via Link with user-controlled URL; SSR hydration). We have no SSR and no user-controlled redirect target, so the risk is low. Fix needs react-router 7 (breaking change).
- Dev defaults (admin@dawlx.test / ChangeMe123!, dev JWT secret) work when NODE_ENV is not production. Never deploy that way.
- Marketing users are read-only on leads (no changes, no CSV export). The audit log (admin only) records staff actions, never contents.
- Sales users can read hidden products and export all leads (by design for the team; an admin may want to limit export to admins).
- Token lives in browser session storage (an XSS bug would expose it). No dangerouslySetInnerHTML or eval is used, and CSP blocks inline scripts.
- No password reset, no 2-step login, no account lockout beyond the IP rate limit.
- Not tested: MongoDB mode, real AI provider (prompt injection against a live model), HTTPS deployment, DoS at scale.
