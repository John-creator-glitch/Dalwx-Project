# How DAWLX uses AI to get and convert leads

Primary goal of the project: use AI and automation to bring in leads and move them to customers, honestly and with a person in control.

| Stage | What is automated | What a person does |
|---|---|---|
| Attract | AI studio drafts captions, social posts, product descriptions and marketing emails (`POST /api/insights/ai/generate`). Brand-voice check flags "guaranteed", "best price", fake urgency, invented discounts | Edits, then saves to the content calendar. AI drafts are marked AI-assisted and need a reviewer note to be approved |
| Capture | Enquiry form stores consent (processing and marketing separately); campaign UTM stored; repeat enquiries flagged | None |
| Score | **Rules-based lead score 0-100**, every point explained (`server/src/scoringService.js`) | Reads the reasons ("Why this score") |
| Prioritise | Sales dashboard: hot / warm / cold, "call these first", overdue follow-ups, unassigned leads, suggested next step | Contacts the hot leads |
| Follow up | AI drafts the reply email for a lead. A promotional email is only drafted when the lead agreed to marketing (otherwise 409) | Reviews and sends. Nothing is sent by the app |
| Learn | Marketing dashboard: funnel, leads and average lead score per channel, campaigns, content status, opt-in rate | Plans the next month of content |

## Why rules and not machine learning
There is no real history of converted and lost leads yet (only labelled demo data). A trained model on that would be fake precision. The scoring function has one interface (`scoreLead(lead)` returns score, tier, reasons, next action), so a model can replace it later once real outcomes exist. Rules are also explainable in a viva.

## Honesty switches
- No `OPENAI_API_KEY`: output is a template, labelled "DEMO template", `isMock: true`. With a key, the same endpoints use the model (optional `OPENAI_MODEL`); labelled "AI draft".
- `needsHumanReview` is always true. Nothing is posted or emailed automatically.
- Demo leads and visits are labelled and shown with a "Sample" banner.

## Where it is
Server: `aiService.js`, `scoringService.js`, `routes/insights.js`, tests `server/test/insights.test.js`.
Admin: Sales dashboard, Marketing dashboard, AI studio (`src/modules/aihub`), AI assistant card on each lead (`src/components/LeadAi.tsx`). Check: `e2e/ai.py`.
