# Live products + 3D showroom (added 26 Nov 2026, on top of v7_final)

## What changed
- **Module B extended** (`server/src/modules/products`, `src/modules/products`): new optional fields `colorHex`, `colorName`, `sizes`, `sortOrder`; every response is `Cache-Control: no-store`; the public list returns `meta.version`. Old records still work (the API fills defaults).
- **Bug fixed in Module B:** PATCH used a zod 4 `.partial()` schema that kept `.default()`, so editing one field (e.g. hiding a product) silently reset price, description, tags, MOQ... The update schema is now built from fields without defaults. Regression test in `server/test/modules.test.js`.
- **Website is live:** `src/lib/liveProducts.ts` loads `/api/products` (no hard-coded products). It refreshes when staff save in another tab (BroadcastChannel), on tab focus, on reconnect, and every 15 s while visible. Admin calls `announceProductsChanged()` after each write. The enquiry dropdown also comes from the API and sends `productId`.
- **3D showroom** (`src/components/site/stage/`): `three` is loaded by `React.lazy` only when the section is near the viewport. Geometry is procedural (no model files): `garments.ts` (hoodie, tee, jeans from smoothed pattern outlines, puffed bevel, wrinkles, stitching, fabric bump), `showroom.ts` (scene, lights, dolly camera), `rig.ts` (pure camera maths, unit-tested), `ProductStage.tsx` (scroll progress, captions, buttons, fallbacks).
- Colour and category from the admin form drive the 3D model. Hoodies, tees and jeans get a model; jackets/accessories appear only as normal cards.

## Fallbacks (the page never depends on WebGL)
No WebGL, data-saver on, chunk download fails, render error, or WebGL context lost -> the showroom section disappears and the normal product cards + form remain. `prefers-reduced-motion` -> a flat (not scroll-driven) showroom with Previous/Next buttons, no idle motion, renders only when something changes.

## How to run
`npm run install:all` (installs `three` now), `npm run dev`. Staff: `/admin/login`, then Products. Edit a colour, tick/untick Visible, watch `/` in another tab.

## Verified vs NOT verified
Verified here (sandbox has no npm network): rig maths (6 Node tests), module checker, `node --check`, and a Playwright run of the real React code with **mocked three.js and mocked API** (36 checks: live updates via focus / BroadcastChannel / 15 s poll, lazy chunk timing, reduced motion, WebGL failure/loss, API down, mobile overflow, admin form payloads).
**Not verified:** the real three.js rendering (shape quality, lighting, framing, performance), `npm test`, typecheck, lint, `vite build`, and `npm install` of `three@^0.169` / `@types/three` (package-lock.json is stale until you run `npm install`). Run `npm run check` and look at the showroom in a real browser; expect to tune garment proportions/camera in `garments.ts` and `rig.ts` constants.

## Storefront redesign (26 Nov 2026, "luxury shop")
`src/pages/Home.tsx` + `src/shop.css` (scoped to `.lux`) + `src/components/shop/*`. Full shop, not one product:
video hero, marquee, scroll-lit brand statement, category tiles, filterable/searchable/sortable collection (live from `/api/products`),
quick-view dialog with size choice, **enquiry list** (collect pieces + sizes, send ONE enquiry; no checkout by design), 3D showroom, lookbook,
wholesale steps, consent-aware enquiry form, mobile menu. Sample catalogue is now 10 pieces over 5 categories (all `isDemo`).
Media in `public/media` (brand film and stills supplied by the team; replace with DAWLX photography). Fonts: self-hosted Cormorant Garamond.
Check: `python3 e2e/shop.py` (11 checks, API + web running).
