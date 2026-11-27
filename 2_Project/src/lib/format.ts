import type { LeadStatus } from './types';

export const STATUS_LABEL: Record<LeadStatus, string> = { new: 'New', contacted: 'Contacted', qualified: 'Qualified', converted: 'Converted', lost: 'Lost' };
export const SOURCE_LABEL: Record<string, string> = { website: 'Website', instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', referral: 'Referral', other: 'Other' };

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d < 30 ? `${d} d ago` : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const mondayOf = (iso: string) => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
export const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const PLATFORM_LABEL: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn' };
export const PLATFORM_SHORT: Record<string, string> = { instagram: 'IG', facebook: 'FB', linkedin: 'LI' };
export const CONTENT_STATUS_LABEL: Record<string, string> = { draft: 'Draft', review: 'In review', approved: 'Approved', scheduled: 'Scheduled', published: 'Posted' };
export const fullDate = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// The viewer's local calendar date (YYYY-MM-DD). Sent to the API so 'overdue'/'today' follow their timezone.
export const localToday = () => new Date().toLocaleDateString('en-CA');
export function dueLabel(dueAt: string, today = localToday()) {
  if (dueAt < today) return { text: `Overdue · ${dueAt}`, tone: 'overdue' as const };
  if (dueAt === today) return { text: 'Due today', tone: 'today' as const };
  return { text: dueAt, tone: 'later' as const };
}

// ---- products
export const CATEGORY_LABEL: Record<string, string> = { hoodies: 'Hoodie', tees: 'Tee', jeans: 'Jeans', jackets: 'Jacket', accessories: 'Accessory' };
export const formatPrice = (price: number, currency = 'USD') => {
  if (!price) return 'Ask for price';
  try { return new Intl.NumberFormat('en', { style: 'currency', currency }).format(price); } catch { return `${currency} ${price.toFixed(2)}`; }
};
