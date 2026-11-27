// Mirrors server/src/constants.js + leadService.js. Keep in sync.
export const STATUSES = ['new', 'contacted', 'qualified', 'converted', 'lost'] as const;
export type LeadStatus = (typeof STATUSES)[number];
export type LeadType = 'retail' | 'wholesale';
export const SOURCES = ['website', 'instagram', 'facebook', 'linkedin', 'referral', 'other'] as const;

export type Activity = {
  id: string;
  type: 'created' | 'status' | 'note' | 'assignment' | 'followup' | 'consent' | 'retention';
  text: string;
  actor: string;
  at: string;
};

export type FollowUp = { id: string; dueAt: string; note?: string; status: 'open' | 'done'; createdAt: string; completedAt?: string };

export type Lead = {
  id: string;
  type: LeadType;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  country?: string;
  productInterest?: string;
  quantity?: number;
  message: string;
  source: (typeof SOURCES)[number];
  utm?: { source?: string; medium?: string; campaign?: string };
  status: LeadStatus;
  assignee: string | null;
  consent: { processing: boolean; marketing: boolean; wordingVersion: string; at: string; marketingWithdrawnAt?: string };
  duplicateOf?: string;
  order?: Order;
  unsubscribeUrl?: string;
  activities: Activity[];
  followUps: FollowUp[];
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
};
export type OrderLine = { productId: string; name: string; size?: string; color?: string; quantity: number; unitPrice: number; currency: string; lineTotal: number; image?: string };
export type Order = { items: OrderLine[]; subtotal: number; currency: string; priceOnRequest: boolean; address?: string; city?: string; postcode?: string; payment: 'cash_on_delivery' | 'bank_transfer'; status: string };
export type LeadSummary = Omit<Lead, 'activities' | 'followUps'> & { activityCount: number; nextFollowUp: string | null };

export type Stats = {
  total: number;
  byStatus: Record<LeadStatus, number>;
  byType: Record<LeadType, number>;
  bySource: Record<string, number>;
  byCountry: Record<string, number>;
  conversionRate: number | null;
  conversionDefinition: string;
  byCampaign: { campaign: string; leads: number; converted: number }[];
  followUps: { overdue: number; today: number; open: number };
  hasDemoData: boolean;
};
export type Staff = { id: string; name: string; role?: string; team?: 'sales' | 'marketing' };
export type ListMeta = { page: number; limit: number; total: number; totalPages: number };

export type Funnel = {
  steps: { key: string; label: string; visitors: number }[];
  visitors: number; enquiries: number; websiteConversionRate: number | null;
  byCta: Record<string, number>; definition: string; hasDemoData: boolean;
};

export const PLATFORMS = ['instagram', 'facebook', 'linkedin'] as const;
export const FORMATS = ['post', 'reel', 'carousel', 'story', 'poll', 'article'] as const;
export const CONTENT_STATUSES = ['draft', 'review', 'approved', 'scheduled', 'published'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];
export type ContentItem = {
  id: string; date: string; platform: (typeof PLATFORMS)[number]; format: (typeof FORMATS)[number]; pillar?: string;
  title: string; caption: string; cta?: string; campaign?: string; goal: 'awareness' | 'traffic' | 'enquiries';
  aiAssisted: boolean; reviewNote?: string; status: ContentStatus; approvedBy?: string; approvedAt?: string;
  trackingUrl?: string; campaignLeads: number; isDemo: boolean;
};
export type ContentInput = Partial<Omit<ContentItem, 'id' | 'trackingUrl' | 'campaignLeads' | 'isDemo' | 'approvedBy' | 'approvedAt'>>;
export type ContentSummary = { total: number; byStatus: Record<ContentStatus, number>; awaitingReview: number; next7Days: number; overdueUnapproved: number; hasDemoData: boolean };

// ---- Live products (Module B, public shape). `colorHex`, `colorName`, `sizes`, `sortOrder` are optional so old records still work.
export type LiveProduct = {
  id: string; slug: string; name: string; category: string; description: string; price: number; currency: string; unit: string; moq: number;
  colorHex?: string; colorName?: string; colors?: { name: string; hex: string }[]; sizes?: string[]; sortOrder?: number; images: string[];
  inStock: boolean; availability: string; isFeatured: boolean; isDemo: boolean; updatedAt: string;
};
export type GarmentKind = 'hoodie' | 'tee' | 'jeans';
/** Categories that have a 3D garment. Other categories (jackets, accessories) still show as normal cards. */
export function garmentKind(category: string): GarmentKind | null {
  return category === 'hoodies' ? 'hoodie' : category === 'tees' ? 'tee' : category === 'jeans' ? 'jeans' : null;
}
const DEFAULT_COLOR: Record<GarmentKind, string> = { hoodie: '#2b3f7a', tee: '#e9ebf0', jeans: '#3a5a9a' };
export const colorOf = (p: Pick<LiveProduct, 'colorHex' | 'category'>) => (p.colorHex && /^#[0-9a-f]{6}$/i.test(p.colorHex) ? p.colorHex : DEFAULT_COLOR[garmentKind(p.category) ?? 'tee']);

/** Illustration kind for any category (cards and quick view). 3D garments still use `garmentKind`. */
export type ArtKind = GarmentKind | 'jacket' | 'accessory';
export const artKind = (category: string): ArtKind => garmentKind(category) ?? (category === 'jackets' ? 'jacket' : category === 'accessories' ? 'accessory' : 'tee');
export const CATEGORY_LABEL: Record<string, string> = { hoodies: 'Hoodies', tees: 'Tees', jeans: 'Jeans', jackets: 'Jackets', accessories: 'Accessories' };
export const swatchOf = (p: Pick<LiveProduct, 'colorHex'>) => (p.colorHex && /^#[0-9a-f]{6}$/i.test(p.colorHex) ? p.colorHex : '#888888');
