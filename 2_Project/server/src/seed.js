// Labelled DEMO leads (isDemo: true). Never present these as real traffic (SRS FR-AN-005).
import crypto from 'node:crypto';
import { WORDING_VERSION, newToken } from './leadService.js';

const DAY = 86_400_000;
// type, name, company, country, product, qty, source, status, assignee, daysAgo, message, note
const ROWS = [
  ['wholesale', 'Layla Hassan', 'Noor Boutique', 'United Arab Emirates', 'Heavyweight Hoodie', 400, 'instagram', 'qualified', 's-sana', 3, 'We run 3 stores in Dubai and want 400 hoodies for winter. Can you share wholesale pricing and lead time?', 'Sent line sheet. Wants samples in 2 colours.'],
  ['wholesale', 'Thomas Becker', 'Becker Streetwear GmbH', 'Germany', 'Essential Tee', 1200, 'linkedin', 'contacted', 's-bilal', 6, 'Looking for a long-term supplier of blank-quality tees. Need EU shipping details.', null],
  ['wholesale', 'Aisha Rahman', 'Rahman Trading', 'Pakistan', 'Straight Fit Jeans', 600, 'referral', 'converted', 'u-admin', 21, 'Referred by a friend. Interested in bulk denim for Lahore retail outlets.', 'Agreement signed, first PO received.'],
  ['wholesale', 'Daniel Okafor', 'Lagos Threads', 'Nigeria', 'Essential Tee', 300, 'website', 'new', null, 0, 'Please send MOQ and payment terms for 300 tees.', null],
  ['wholesale', 'Priya Nair', 'Kerala Cotton Co', 'India', 'Heavyweight Hoodie', 250, 'facebook', 'lost', 's-sana', 18, 'Need prices delivered to Kochi. Budget is tight.', 'Budget too low for MOQ. Revisit next season.'],
  ['wholesale', 'Marcus Webb', 'Webb & Sons Retail', 'United Kingdom', 'Straight Fit Jeans', 500, 'linkedin', 'qualified', 'u-admin', 9, 'Opening a second shop in Leeds, need 500 pairs of jeans in assorted sizes.', null],
  ['retail', 'Hira Tariq', undefined, 'Pakistan', 'Heavyweight Hoodie', 1, 'instagram', 'new', null, 0, 'Is the black hoodie available in XL? Do you deliver to Lahore?', null],
  ['retail', 'Omar Siddiqui', undefined, 'Saudi Arabia', 'Essential Tee', 3, 'instagram', 'contacted', 's-bilal', 2, 'Can I order 3 white tees in size M to Riyadh?', 'Replied with shipping options.'],
  ['retail', 'Emily Carter', undefined, 'United States', 'Straight Fit Jeans', 1, 'website', 'new', null, 1, 'What is the inseam on the 32 waist? I am 6ft tall.', null],
  ['retail', 'Sara Khan', undefined, 'Pakistan', 'Essential Tee', 2, 'facebook', 'converted', 's-sana', 12, 'Interested in two tees for my brother. How do I order?', 'Order confirmed over phone.'],
  ['retail', 'Jonas Lindqvist', undefined, 'Sweden', 'Heavyweight Hoodie', 1, 'website', 'lost', 'u-admin', 15, 'Do you ship to Sweden and what is the delivery time?', 'No reply after two follow-ups.'],
  ['retail', 'Fatima Zahra', undefined, 'Morocco', 'Straight Fit Jeans', 1, 'other', 'contacted', 's-sana', 4, 'Are the jeans true to size? Considering a first order.', null],
  ['retail', 'Ahmed Raza', undefined, 'Pakistan', 'Heavyweight Hoodie', 2, 'instagram', 'qualified', 'u-admin', 5, 'Want 2 hoodies, one grey and one black, size L. Can you hold stock until Friday?', 'Confirmed stock. Awaiting payment.'],
  ['wholesale', 'Chen Wei', 'Pacific Apparel Ltd', 'Canada', 'Essential Tee', 900, 'website', 'contacted', 's-bilal', 7, 'Seeking a sample pack and tiered pricing for 900+ tees.', null],
];

// index -> [days from today, note, done?]  (negative = overdue)
const FOLLOW_UPS = { 0: [[1, 'Send colour swatches']], 1: [[-2, 'Chase for EU shipping answer']], 3: [[0, 'Reply with MOQ and payment terms']],
  5: [[3, 'Send jeans size run']], 7: [[-1, 'Check if shipping quote was received']], 9: [[-10, 'Confirm delivery', true]], 12: [[0, 'Collect payment']] };

export function buildSeedLeads(nowMs = Date.now()) {
  return ROWS.map(([type, name, company, country, productInterest, quantity, source, status, assignee, daysAgo, message, note], i) => {
    const created = new Date(nowMs - daysAgo * DAY - i * 3_600_000).toISOString();
    const stamp = (hoursLater) => new Date(Math.min(nowMs, Date.parse(created) + hoursLater * 3_600_000)).toISOString();
    const id = crypto.randomUUID();
    const activities = [{ id: crypto.randomUUID(), type: 'created', text: 'Enquiry received', actor: 'System', at: created }];
    if (assignee) activities.push({ id: crypto.randomUUID(), type: 'assignment', text: 'Assigned', actor: 'Admin', at: stamp(2) });
    if (status !== 'new') activities.push({ id: crypto.randomUUID(), type: 'status', text: `Status changed from new to ${status}`, actor: 'Admin', at: stamp(5), from: 'new', to: status });
    if (note) activities.push({ id: crypto.randomUUID(), type: 'note', text: note, actor: 'Admin', at: stamp(6) });
    const slug = name.toLowerCase().replace(/[^a-z]+/g, '.');
    return {
      id, type, name, email: `${slug}@example.com`, company, country, productInterest, quantity, message,
      phone: i % 3 === 0 ? '+971 50 123 4567' : undefined, source, status, assignee, unsubscribeToken: newToken(),
      utm: source === 'instagram' ? { source: 'instagram', medium: 'social', campaign: 'winter-hoodie' } : source === 'linkedin' ? { source: 'linkedin', medium: 'social', campaign: 'wholesale-outreach' } : undefined,
      consent: { processing: true, marketing: i % 2 === 0, wordingVersion: WORDING_VERSION, at: created },
      followUps: (FOLLOW_UPS[i] || []).map(([d, note, done]) => ({ id: crypto.randomUUID(), dueAt: new Date(nowMs + d * DAY).toISOString().slice(0, 10), note, status: done ? 'done' : 'open', createdAt: created })),
      activities, isDemo: true, createdAt: created, updatedAt: activities.at(-1).at,
    };
  });
}

// Sample website visits so the Overview funnel can be demonstrated. Labelled isDemo: they are NOT real traffic.
export function buildSeedEvents(nowMs = Date.now(), visitors = 180) {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const ctas = ['hero', 'hero', 'product', 'product', 'wholesale', 'sticky'];
  const out = [];
  for (let i = 0; i < visitors; i++) {
    const visitorId = `demo-visitor-${String(i).padStart(4, '0')}`;
    const t0 = nowMs - Math.floor(rnd() * 14 * DAY);
    const add = (event, plus, extra = {}) => out.push({ id: crypto.randomUUID(), at: new Date(t0 + plus).toISOString(), event, visitorId, path: '/', isDemo: true, ...extra });
    add('page_view', 0);
    const r = rnd();
    if (r < 0.38) add('cta_click', 20_000, { cta: ctas[Math.floor(rnd() * ctas.length)] });
    if (r < 0.2) add('form_start', 40_000);
    if (r < 0.09) add('form_submit', 120_000);
  }
  return out;
}

// The 30-day plan from the Team 6 written deliverables, section 7 (21 Instagram + 9 LinkedIn). Day 1 = the Monday of this week.
// Demo statuses are derived from the dates. All rows are sample data (isDemo).
const PLAN = [
  [1,'instagram','Brand','Reel (15 s): the DAWLX story and what we make','Follow us'],
  [2,'instagram','Product','Carousel: heavyweight hoodie close-ups','Enquire via link in bio'],
  [2,'linkedin','Brand','Company introduction: who we are and who we supply','Visit the website'],
  [4,'instagram','Behind the scenes','Photo set: fabric and stitching','Comment your favourite colour'],
  [4,'linkedin','Wholesale','What wholesale buyers get: order size, lead time, samples','Send a wholesale enquiry'],
  [5,'instagram','Product','Reel: one tee styled three ways','Save this post'],
  [6,'instagram','Community','Story poll: hoodie or tee?','Vote'],
  [8,'instagram','Product','Carousel: size guide','Ask a size question'],
  [9,'instagram','Behind the scenes','Reel: packing an order','Follow us'],
  [9,'linkedin','Industry','Short checklist: how to choose a clothing supplier','Comment your own tip'],
  [11,'instagram','Product','Reel: how the denim fits','Enquire via link in bio'],
  [11,'linkedin','Behind the scenes','Photo story: quality checks before shipping','Visit the website'],
  [12,'instagram','Education','Carousel: care and washing tips','Save this post'],
  [13,'instagram','Community','Story: open question box','Ask us anything'],
  [15,'instagram','Wholesale','Carousel: stocking a boutique, what to ask a supplier','Enquire via link in bio'],
  [16,'instagram','Product','Reel: teaser of the next colours','Turn on notifications'],
  [16,'linkedin','Wholesale','How the sample process works, step by step','Request samples'],
  [18,'instagram','Social proof','Repost a customer photo, only with written permission','Tag us in yours'],
  [18,'linkedin','Wholesale','Poll: biggest problem when sourcing apparel overseas','Vote'],
  [19,'instagram','Behind the scenes','Reel: a day at the studio','Follow us'],
  [20,'instagram','Product','Carousel: most requested items','Enquire via link in bio'],
  [22,'instagram','How to order','Reel: how to enquire in three steps','Enquire via link in bio'],
  [23,'instagram','Product','Carousel: weekend picks','Save this post'],
  [23,'linkedin','How to order','Timeline from enquiry to delivery','Send a wholesale enquiry'],
  [25,'instagram','Community','Story: answers to your questions','Ask a new question'],
  [25,'linkedin','Social proof','A real, approved buyer story; if none exists, a supplier checklist instead','Connect with us'],
  [26,'instagram','Brand','Reel: the month in review','Follow us'],
  [27,'instagram','Product','Carousel: favourites of the month','Enquire via link in bio'],
  [29,'instagram','Review','Story: thank you and what we learned','Follow us'],
  [30,'linkedin','Review','What we learned in 30 days, using real dashboard numbers','Connect with us'],
];
const formatOf = (t) => (/^Reel/.test(t) ? 'reel' : /^Carousel/.test(t) ? 'carousel' : /^Story/.test(t) ? 'story' : /^Poll|Poll:/.test(t) ? 'poll' : 'post');
const campaignOf = (platform, pillar) => (platform === 'linkedin' ? 'wholesale-outreach' : ['Product', 'How to order', 'Wholesale'].includes(pillar) ? 'winter-hoodie' : 'brand-awareness');

export function buildSeedContent(nowMs = Date.now()) {
  const d = new Date(nowMs); const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow);
  const today = new Date(nowMs).toISOString().slice(0, 10);
  return PLAN.map(([day, platform, pillar, title, cta]) => {
    const date = new Date(start + (day - 1) * DAY).toISOString().slice(0, 10);
    const ahead = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
    const status = ahead < 0 ? 'published' : ahead <= 3 ? 'approved' : ahead <= 10 ? 'review' : 'draft';
    const ai = day === 4 && platform === 'linkedin'; // the AI-assisted example from the Team 6 document
    return {
      id: crypto.randomUUID(), date, platform, format: platform === 'linkedin' ? 'post' : formatOf(title), pillar, title, caption: '', cta,
      campaign: campaignOf(platform, pillar), goal: pillar === 'Product' || pillar === 'Wholesale' || cta.startsWith('Enquire') ? 'enquiries' : 'awareness',
      aiAssisted: ai, reviewNote: ai && status !== 'draft' ? 'Sample: facts checked against the supplier fact sheet.' : undefined,
      status, ...(['approved', 'published'].includes(status) ? { approvedBy: 'Admin', approvedAt: new Date(nowMs).toISOString() } : {}),
      isDemo: true, createdAt: new Date(nowMs).toISOString(), updatedAt: new Date(nowMs).toISOString(),
    };
  });
}
