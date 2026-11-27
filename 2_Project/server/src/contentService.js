import crypto from 'node:crypto';
import { HttpError, notFound } from './errors.js';
import { CONTENT_STATUSES } from './schemas.js';

const idx = (s) => CONTENT_STATUSES.indexOf(s);
const now = () => new Date().toISOString();
const conflict = (message) => new HttpError(409, 'REVIEW_REQUIRED', message);
const CONTENT_FIELDS = ['title', 'caption', 'cta', 'aiAssisted'];

export const trackingUrl = (publicUrl, item) =>
  item.campaign ? `${publicUrl}/?utm_source=${item.platform}&utm_medium=social&utm_campaign=${item.campaign}` : undefined;

// Human-review rules (Team 6 doc, section 8): nothing is approved without a person, and AI-assisted drafts
// need a reviewer note. Editing approved content sends it back to review.
export function applyChange(item, patch, user) {
  const next = { ...item, ...patch };
  const from = idx(item.status);
  const to = patch.status ? idx(patch.status) : from;
  const contentChanged = CONTENT_FIELDS.some((k) => patch[k] !== undefined && patch[k] !== item[k]);

  if (patch.status && patch.status !== item.status) {
    const target = patch.status;
    if (['approved', 'scheduled', 'published'].includes(target) && from < idx('review')) {
      throw conflict('Send it for review first. A post cannot go straight from draft to approved.');
    }
    if (['scheduled', 'published'].includes(target) && from < idx('approved')) {
      throw conflict('Only approved posts can be scheduled or marked published.');
    }
    if (target === 'approved' && next.aiAssisted && !(next.reviewNote || '').trim()) {
      throw conflict('This draft was written with AI. Add a reviewer note (what you checked) before approving.');
    }
    next.status = target;
    if (target === 'approved') { next.approvedBy = user.name; next.approvedAt = now(); }
    if (idx(target) < idx('approved')) { delete next.approvedBy; delete next.approvedAt; }
  } else if (contentChanged && ['approved', 'scheduled'].includes(item.status)) {
    next.status = 'review'; delete next.approvedBy; delete next.approvedAt; // edited after approval: needs a fresh look
  }
  void to;
  next.updatedAt = now();
  return next;
}

export async function createContent(store, input) {
  const at = now();
  const item = { id: crypto.randomUUID(), ...input, status: 'draft', isDemo: false, createdAt: at, updatedAt: at };
  return store.saveContent(item);
}
export async function updateContent(store, id, patch, user) {
  const item = await store.getContent(id);
  if (!item) throw notFound('Post');
  return store.saveContent(applyChange(item, patch, user));
}

export async function listContent(store, filter = {}) {
  const items = (await store.allContent())
    .filter((c) => (!filter.from || c.date >= filter.from) && (!filter.to || c.date <= filter.to)
      && (!filter.platform || c.platform === filter.platform) && (!filter.status || c.status === filter.status))
    .sort((a, b) => a.date.localeCompare(b.date) || a.platform.localeCompare(b.platform));
  return items;
}

export async function leadsByCampaign(store) {
  const counts = {};
  for (const l of await store.all({})) { const c = l.utm?.campaign; if (c) counts[c] = (counts[c] || 0) + 1; }
  return counts;
}

export async function contentSummary(store, today) {
  const items = await store.allContent();
  const byStatus = Object.fromEntries(CONTENT_STATUSES.map((s) => [s, items.filter((c) => c.status === s).length]));
  const in7 = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  return {
    total: items.length, byStatus, awaitingReview: byStatus.review,
    next7Days: items.filter((c) => c.date >= today && c.date < in7).length,
    overdueUnapproved: items.filter((c) => c.date < today && idx(c.status) < idx('approved')).length,
    hasDemoData: items.some((c) => c.isDemo),
  };
}
