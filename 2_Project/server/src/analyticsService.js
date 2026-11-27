import crypto from 'node:crypto';

export async function recordEvent(store, { event, visitorId, cta, path }) {
  await store.addEvent({ id: crypto.randomUUID(), at: new Date().toISOString(), event, visitorId, cta, path, isDemo: false });
}

const rate = (num, den) => (den ? Math.round((num / den) * 1000) / 10 : null);

// Website funnel from first-party events. Later steps only count visitors who also have a page_view,
// so every step is a subset of "visited" and rates can never exceed 100%.
export async function computeFunnel(store, { from, to } = {}) {
  const events = await store.events({ from, to });
  const who = (type) => new Set(events.filter((e) => e.event === type).map((e) => e.visitorId));
  const visit = who('page_view');
  const inVisit = (set) => new Set([...set].filter((v) => visit.has(v)));
  const cta = inVisit(who('cta_click'));
  const start = inVisit(who('form_start'));
  const submit = inVisit(who('form_submit'));
  const byCta = {};
  for (const e of events) if (e.event === 'cta_click' && e.cta && visit.has(e.visitorId)) byCta[e.cta] = (byCta[e.cta] || 0) + 1;
  return {
    steps: [
      { key: 'visit', label: 'Visited the website', visitors: visit.size },
      { key: 'cta', label: 'Clicked an enquiry button', visitors: cta.size },
      { key: 'start', label: 'Started the enquiry form', visitors: start.size },
      { key: 'submit', label: 'Sent an enquiry', visitors: submit.size },
    ],
    visitors: visit.size,
    enquiries: submit.size,
    websiteConversionRate: rate(submit.size, visit.size),
    byCta,
    definition: 'Website conversion rate = visitors who sent an enquiry ÷ visitors, × 100. Counts only visitors who allowed anonymous statistics.',
    hasDemoData: events.some((e) => e.isDemo),
  };
}
