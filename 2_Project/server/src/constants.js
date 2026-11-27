// Single source of truth for enums. Keep in sync with client/src/lib/types.ts.
export const STATUSES = ['new', 'contacted', 'qualified', 'converted', 'lost'];
export const TYPES = ['retail', 'wholesale'];
export const SOURCES = ['website', 'instagram', 'facebook', 'linkedin', 'referral', 'other'];

// MVP: fixed staff list used for simple lead assignment (SRS full RBAC is deferred).
export const STAFF = [
  { id: 'u-admin', name: 'Admin', role: 'super_admin' },
  { id: 's-sana', name: 'Sana Malik', role: 'staff' },
  { id: 's-bilal', name: 'Bilal Ahmed', role: 'staff' },
];
export const staffName = (id) => STAFF.find((s) => s.id === id)?.name ?? null;
