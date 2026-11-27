# What changed in this version

Backend
- Converted and Lost need a short reason; the server refuses without one (UI updated).
- Data retention: admin previews, then anonymises Lost or spam leads untouched for N months (default 12). New endpoints GET /api/leads/retention and POST /api/leads/retention/run, plus a card on the Staff page.
- Spam: DELETE /api/leads/:id marks as spam (hidden, never deleted), POST /api/leads/:id/restore, GET /api/leads?spam=only. "Mark as spam" button on the lead page.
- Endpoints from the first backend module kept as aliases: /api/leads/product-enquiry, /api/leads/wholesale-enquiry, /api/dashboard/stats, /api/content/:id/generate-caption.
- Comment in insights.js corrected (sales role has access, as documented).

Tests
- Server tests: 46 pass (40 earlier + 6 new in server/test/integration.test.js).
- Client tests 6, typecheck, lint (0 errors), build, contract checker 14 pass / 1 skip.
- Browser scripts on fresh data: smoke 25 steps, shop 11/11, integration 13/13, ai 6/6, admin2 8/8.
- Not run: MongoDB mode, a real AI key.

Documents
- Written deliverables corrected: retention is now built, unsubscribe link and login described as they are, test counts updated, legacy endpoints explained.

## Storefront navigation (v3)
- Menu is now Shop, Wardrobe (opens the 3D showroom), Contact. Showroom and Lookbook links replaced by Wardrobe; the Lookbook section stays on the page.
- Wholesale link removed from the top menu. It is still reachable from the hero button, the wholesale strip and the footer.
- "Enquiry list" and "Enquire" are replaced by one "In bucket" button with a count. The bucket is still enquiry-only: it sends one enquiry, nothing is bought.
- Tests updated (shop.py). Server 46/46, shop 11/11, integration 13/13, typecheck and build pass.
- Not yet updated: screenshots 02 to 05 and the wording "enquiry list" in the Word document.

## Ideas ported from the dowlx_share project (v3.1)
Only the useful ideas, rebuilt on this project's honest design. Not ported: checkout and fake "Paid" orders, simulated revenue and traffic figures, open CORS, unauthenticated opt-out.
- Pipeline board (kanban) next to the table on Leads. Cards move between New, Contacted and Qualified; Converted and Lost still need a reason, so they are set on the lead page.
- AI studio: video script, press release and campaign ideas (labelled DEMO templates with placeholders; real AI draft when a key is set; always human review).
- Marketing role: content, AI and dashboards; leads are read-only and cannot be exported.
- Audit log (admin, on the Staff page): staff actions and sign-ins, never the contents of notes or messages. Keeps the latest 2,000.
- Marketing dashboard: leads per week (real counts) and a table of how each metric is calculated.
- Skipped on purpose: a revenue trend chart, because there is no real order value in the data.
- Tests: server 50/50 (4 new), new browser script e2e/features.py (9 checks).

## Real AI wired in (v3.2)
- Finding: the demo output was shown because no AI key was set. dowlx_share never called an AI either: it only returned fixed templates (its "gemini-1.5-flash" label was not a real call).
- aiService now supports Gemini (GEMINI_API_KEY) and OpenAI (OPENAI_API_KEY). Set one key in server/.env and restart. AI_PROVIDER picks one if both are set.
- Brand voice and no-invented-facts rules go into the system prompt; per-platform hashtag lists and per-kind length limits ported from dowlx_share.
- If the provider fails (bad key 403, quota 429, wrong model 404, timeout) the draft falls back to the DEMO template and the banner now says exactly why. The AI studio page shows whether live AI is on (GET /api/insights/ai/status; the key is never returned).
- Tests: server/test/ai_providers.test.js (5, against a fake provider server). Not run: a real Gemini/OpenAI key, full server suite and UI typecheck (no npm install available here).

## Bucket now takes order requests (v3.3)
- Bucket lines have size, colour and quantity (change them inside the bucket), a photo, line total and items total. "+ Bucket" on a card opens the quick view first when there is a size or colour to choose, so the shop always asks. Adding opens the bucket.
- "Place order request" in the bucket asks name, email, phone, country, city, address, payment (cash on delivery or bank transfer after confirmation) and consent, then sends it. Still NO online payment: the order arrives as a lead with an order block; staff confirm stock, delivery and total by email. Ordering uses the existing lead pipeline (status, notes, follow-ups, assign).
- Server re-prices every line from the catalogue and checks size, colour, stock and active status (client prices are ignored). New server/src/orderService.js.
- Products can have colour choices (admin field "Colour choices": Name:#hex, ...); demo products have some. Staff see an Order request card on the lead page; retention removes the delivery address.
- Acknowledgement email lists the order lines and says nothing was charged.
- Tests: server/test/orders.test.js (3). Not run here: full server suite (needs npm install), client typecheck/build, browser scripts. Please run npm test, npm run build and the e2e scripts.
- Not yet updated: screenshots of the bucket and the wording "enquiry only" in the Word document.

## Roles and routing (v3.4)
- Four roles: super admin (the owner account), admin, manager, staff. Staff belong to the sales or marketing team. Old "sales" and "marketing" accounts keep working (shown as staff in that team). Rules live in server/src/permissions.js and are listed on the Staff page.
- Only managers and admins assign or re-assign leads. Staff cannot assign. A lead can be given to managers and staff only, never up to an admin by someone else.
- Sales staff see only the leads assigned to them (list, board, stats, exports, lead pages, AI drafts and the sales/marketing dashboards are all limited the same way). Another person's lead answers "not found". Marketing staff read leads but cannot change or export them. Managers and admins see everything.
- Admins create and manage managers and staff; only the super admin creates or edits admins. Nobody can disable or demote their own account.
- New enquiries and order requests are assigned automatically to the sales staff member (who can sign in) with the fewest open leads, recorded in the lead history, and that person gets an email (prepared in the outbox when no mail service is connected). With nobody available the lead stays unassigned for the managers.
- Fixed: "Draft reply" on an order request pasted the raw order text inside a question placeholder. Orders now get a proper confirmation draft (pieces, total, delivery address, payment, and placeholders for stock, delivery cost and final total). Replies to normal questions quote up to 400 characters instead of 120.
- Tests: server/test/permissions.test.js (4, run here) and server/test/roles_v2.test.js (5, needs npm install; written but not run here). The owner's role in api.test.js is now super_admin. Please run npm test.

## Shop owner vs service provider (v3.5)
- Correction to v3.4: the account from ADMIN_EMAIL/ADMIN_PASSWORD is the SERVICE PROVIDER (super admin, shown as "Service provider"), not the shop owner. The shop owner is an ADMIN account.
- The owner's admin account is created at start-up from SHOP_OWNER_EMAIL / SHOP_OWNER_PASSWORD / SHOP_OWNER_NAME (production needs a 12+ character password). In development a labelled demo owner is created: owner@dawlx.test / ShopOwner123! (printed in the server log). The super admin can also create more admins on the Staff page.
- The owner (admin) runs the shop: managers, staff, products, retention, audit log, all leads. Only the service provider creates or edits admins.
- Tests: permissions.test.js (5, run here); roles_v2.test.js has one more check (needs npm install). api.test.js now expects approvedBy "Service provider".
