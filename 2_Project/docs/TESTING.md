# Testing

| Command | What it checks | Needs |
|---|---|---|
| `npm run check` | 46 server tests, 6 client tests, type check, lint, production build | Node 20+ |
| `npm run verify:modules` | module conflicts (routes, paths, collections, imports, CSS) | Node |
| `npm run verify:contract` | API contract between modules (14 checks) | API running |
| `python3 e2e/smoke.py` | admin flow on desktop and 390 px phone | API + web running, Playwright |
| `python3 e2e/shop.py` | storefront: filter, search, quick view, enquiry list, lead saved | same |
| `python3 e2e/integration.py` | visitor to lead to dashboard, every admin link | same |
| `python3 e2e/ai.py` | dashboards, AI studio, lead score, draft reply | same |
| `python3 e2e/features.py` | pipeline board, marketing role, audit log, new AI formats, dashboard additions | same |
| `python3 e2e/admin2.py` | staff roles and product photos through the UI | same |

Setup for browser tests: `pip install playwright && playwright install chromium`. Start with fresh data (delete `server/data`) and restart the API before EACH script: sign-in is rate limited, and one script can leave data (for example an AI-assisted post) that changes the next one.

MongoDB: `MONGODB_URI=mongodb://127.0.0.1:27017/dawlx_test npm --prefix server test` runs the same server tests against a real database. This has not been run yet.
