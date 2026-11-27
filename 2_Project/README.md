# DAWLX: Digital Marketing and Lead Generation Automation

Team 6 project (Dawley Institute of Technology, HCCDA AI). A luxury clothing storefront that turns visitors into leads, and an admin area where the team follows them up, with AI used for drafts and lead scoring.

**Flow:** visitor browses, builds an enquiry list, sends one enquiry with consent, the lead appears in the CRM with a score and a next step, staff draft a reply (AI draft, human review), dashboards update.

## Quick start
Requires Node 20+.
```bash
npm install                                  # installs web and server
cp server/.env.example server/.env           # Windows: copy server\.env.example server\.env
npm run dev                                  # web http://localhost:5173, API http://localhost:4000
```
Roles: admin, sales, marketing (read-only on leads). Sign in at `/admin` with `admin@dawlx.test` / `ChangeMe123!` (development only; set real values in `server/.env` before any deployment).
Storage is a JSON file by default; set `MONGODB_URI` to use MongoDB. AI works as labelled DEMO templates; set `OPENAI_API_KEY` for real drafts.

## Structure
```
src/            React app: public storefront, admin pages, modules/ (drop-in)
server/src/     Express API: routes, services, store (file or MongoDB), modules/
server/test/    server tests (node:test)
e2e/            browser tests (Playwright) and client tests
scripts/        module and contract checkers
docs/           documentation (start with docs/README.md)
public/media/   demo brand film and images (samples, replace with real DAWLX assets)
```

## Commands
`npm run dev` start both · `npm run check` tests, types, lint, build · `npm run verify:modules` · `npm run verify:contract` · see [docs/TESTING.md](docs/TESTING.md).

## What the API covers
Public enquiry (retail and wholesale, with consent), CRM (stages with a required reason for Converted/Lost, notes, follow-ups, assignment, duplicates, spam, CSV), opt-out (staff button and public unsubscribe link), data retention (admin previews then anonymises), staff accounts and roles, products with photos, content calendar with review rules, rules-based lead score, AI drafts (DEMO unless a key is set), sales and marketing dashboards and a one-call summary. Full list: [docs/API.md](docs/API.md). The team's first backend module (Mongoose) is retired; its endpoints remain as aliases.

## Honesty notes
Products, prices, photos and the brand film are samples (marked "sample" in the UI). Anonymising old leads cannot be undone and only runs when an admin presses the button. MongoDB mode and a real AI key have not been tested here. AI output is never sent or posted automatically and always needs human review. Enquiry-only shop: no checkout or payments.
