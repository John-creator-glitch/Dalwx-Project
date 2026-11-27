// Rules-based lead scoring. Every point is explained, so a salesperson (and a marker) can see WHY a lead is hot.
// Why rules and not machine learning: we have no real labelled outcomes yet (demo data only), so a trained model would be
// fake precision. Once real "converted / lost" history exists, the same `scoreLead` interface can be swapped for a model.
const DAY = 86_400_000;
const INTENT_WORDS = ['price', 'pricing', 'moq', 'sample', 'quote', 'payment', 'terms', 'shipping', 'delivery', 'invoice', 'order'];

export function scoreLead(lead, now = Date.now()) {
  const reasons = [];
  const add = (points, text) => { if (points) reasons.push({ points, text }); };
  const qty = Number(lead.quantity) || 0;
  const ageDays = (now - Date.parse(lead.createdAt)) / DAY;
  const msg = (lead.message || '').toLowerCase();

  if (lead.type === 'wholesale') add(25, 'Wholesale enquiry');
  if (qty >= 500) add(25, `Large order size (${qty} pieces)`);
  else if (qty >= 200) add(15, `Medium order size (${qty} pieces)`);
  else if (qty >= 50) add(8, `Small bulk size (${qty} pieces)`);
  else if (qty >= 3) add(4, `Multi-piece retail order (${qty})`);
  if (lead.company) add(8, 'Business name given');
  if (lead.phone) add(5, 'Phone number given');
  if (msg.length >= 80) add(5, 'Detailed message');
  const hits = INTENT_WORDS.filter((w) => msg.includes(w));
  if (hits.length) add(Math.min(12, hits.length * 4), `Buying-intent words: ${hits.slice(0, 3).join(', ')}`);
  if (lead.source === 'referral') add(10, 'Came by referral');
  else if (lead.source === 'linkedin' && lead.type === 'wholesale') add(6, 'Wholesale lead from LinkedIn');
  if (lead.duplicateOf) add(6, 'Asked again within 30 days (repeat interest)');
  if (lead.consent?.marketing) add(4, 'Agreed to marketing emails');
  if (lead.status === 'qualified') add(10, 'Already qualified by the team');
  if (ageDays <= 2 && lead.status === 'new') add(8, 'Fresh enquiry (under 2 days old)');
  if (ageDays > 14 && ['new', 'contacted'].includes(lead.status)) add(-10, 'Over 14 days old and not yet qualified');

  const score = Math.max(0, Math.min(100, reasons.reduce((s, r) => s + r.points, 0)));
  const closed = ['converted', 'lost'].includes(lead.status);
  const tier = closed ? 'closed' : score >= 65 ? 'hot' : score >= 35 ? 'warm' : 'cold';
  return { score, tier, reasons, nextAction: closed ? null : nextAction(lead, tier, now) };
}

export function nextAction(lead, tier, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  const overdue = (lead.followUps || []).filter((f) => f.status === 'open' && f.dueAt < today);
  if (overdue.length) return { kind: 'overdue_followup', text: `Follow-up overdue: ${overdue[0].note}` };
  if (lead.status === 'new' && tier === 'hot') return { kind: 'reply_now', text: 'Reply within the hour: high-value new enquiry' };
  if (lead.status === 'new') return { kind: 'first_reply', text: 'Send the first reply today' };
  if (!lead.assignee) return { kind: 'assign', text: 'Assign to a salesperson' };
  if (lead.status === 'contacted' && !(lead.followUps || []).some((f) => f.status === 'open')) return { kind: 'schedule', text: 'Schedule the next follow-up' };
  if (lead.status === 'qualified') return { kind: 'close', text: 'Send quote or sample details to close' };
  return { kind: 'wait', text: 'Waiting on the customer' };
}
