# DAWLX drop-in modules (shared contract)

Every team member builds ONE module in its own folders. Modules are found automatically; nobody edits `App.tsx`, `app.js` or anyone else's files.

| Module | Owner folder names | What it adds |
|---|---|---|
| A Public storefront | `src/pages/Home.tsx`, `src/components/shop`, `src/shop.css` | `/` (luxury shop, enquiry list), `/privacy`, 3D showroom |
| B Products | `server/src/modules/products`, `src/modules/products` | `/api/products` (with photo upload), `/admin/products`, `/shop/:id` |
| C Enquiry form | `src/components/site/EnquiryForm.tsx`, `server/src/routes/leads.js` | `/enquire`, `POST /api/leads/public` (consent) |
| D Auth, staff, dashboards | `server/src/middleware/auth.js`, `server/src/userService.js`, `src/pages/Staff.tsx` | login, roles (admin, sales), `/admin/staff`, Overview |
| E CRM / lead management | `server/src/routes/leads.js`, `src/pages/Leads*.tsx` | `/api/leads`, `/admin/leads` |
| F Content calendar | `server/src/routes/content.js`, `src/pages/Content*.tsx` | `/api/content`, `/admin/content` |
| G AI and lead scoring | `server/src/aiService.js`, `server/src/scoringService.js`, `src/modules/aihub` | `/api/insights/*`, `/admin/ai`, `/admin/sales`, `/admin/marketing` |
| H Integration and testing | `scripts/`, `e2e/`, `docs/` | module loader, contract checks, browser tests |

Owners are listed in the written deliverables document.

## Backend module
File `server/src/modules/<name>/index.js` (folders starting with `_` are ignored). See `server/src/modules/_example/index.js`.
```js
export default function register(ctx) {   // ctx = { config, collection(name), requireAuth, HttpError, notFound, z }
  const router = Router();
  return { path: '/api/<name>', router };  // path must start with /api/ ; /api/leads and /api/auth are reserved
}
```
- `ctx.collection('products')` -> `{ all(), get(id), insert(doc), insertMany(docs), save(doc), remove(id), count() }`. MongoDB if `MONGODB_URI` is set, else `server/data/products.json`.
- Success `{ data }`, errors `{ error: { code, message, details? } }`. Throw `new ctx.HttpError(404, 'NOT_FOUND', '...')` or `ctx.notFound('Product')`; zod errors become 400 `VALIDATION_ERROR` automatically.
- Admin routes use `ctx.requireAuth`; public reads have none. `req.user = { id, name, email, role }`.

## Frontend module
File `src/modules/<name>/index.tsx` default-exports a `DawlxModule` (see `src/modules/types.ts`, template `src/modules/_example/index.tsx`).
- `publicRoutes`: full paths. A path equal to a built-in route (`/`, `/enquire`) REPLACES it.
- `adminRoutes`: relative to `/admin` (`index: true` replaces Overview). `adminNav`: sidebar links.
- Call the API with `apiRequest` from `@/lib/api` (adds the token, parses errors as `ApiError`). Use relative `/api/...` URLs.
- Styles: CSS Modules or Tailwind utilities only. Never edit `src/index.css`, never style bare elements globally.

## Cross-module links (so modules never import each other)
- Product buttons: `/enquire?type=retail&product=<productId>&name=<product name>`; wholesale: `/enquire?type=wholesale`.
- Campaign links: `/?utm_source=instagram&utm_medium=social&utm_campaign=<name>`; Module C reads `utm_*` and sends `source` + `utm`.
- `POST /api/leads/public` body: see `docs/API.md`.

## Adding or replacing a module (integration steps)
1. Copy the module folders to the same paths. Do not edit shared files.
2. `npm install`, copy `server/.env.example` to `server/.env`, `npm run dev`. The API log prints `Modules loaded: ...`.
3. `npm run check` (tests, type check, lint, build) and `npm run verify:modules` (duplicate routes, paths, collections, cross imports, CSS leaks).
4. With the API running: `npm run verify:contract`. Optional modules show SKIP; any FAIL names the broken rule.
5. Full browser flow on fresh data: `npm run e2e:integration` (see docs/TESTING.md).

## Notes from merging the team's earlier backend
The earlier Express/Mongoose backend was ported to this contract rather than mounted as it was: one shared login instead of two, DAWLX clothing data instead of electronics samples, a strict field whitelist instead of `Model.create(req.body)`, plain substring search instead of `new RegExp(userInput)`, and an optional AI key via plain `fetch`.
