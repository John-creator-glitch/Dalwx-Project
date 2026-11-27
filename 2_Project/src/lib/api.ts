import type { ContentInput, ContentItem, ContentSummary, Funnel, FollowUp, Lead, LeadStatus, LeadSummary, ListMeta, Staff, Stats } from './types';

const BASE = import.meta.env.VITE_API_URL ?? '';
const TOKEN_KEY = 'dawlx.token';

export const tokenStore = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (t: string) => sessionStorage.setItem(TOKEN_KEY, t),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: { field: string; message: string }[]) {
    super(message);
  }
}

type Opts = { method?: string; body?: unknown; query?: Record<string, string | number | undefined>; auth?: boolean };

async function request<T>(path: string, { method = 'GET', body, query, auth = true }: Opts = {}): Promise<T> {
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString() : '';
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${qs ? `?${qs}` : ''}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth && tokenStore.get() ? { Authorization: `Bearer ${tokenStore.get()}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Is the API running?');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth) window.dispatchEvent(new Event('dawlx:unauthorized'));
    const e = json?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'ERROR', e.message ?? 'Request failed', e.details);
  }
  return json as T;
}

export type LeadFilters = {
  q?: string; status?: string; type?: string; source?: string; country?: string;
  assignee?: string; from?: string; to?: string; sort?: string; page?: number; limit?: number; due?: string; today?: string;
};

export const api = {
  login: (email: string, password: string) =>
    request<{ data: { token: string; user: { id: string; name: string; email: string; role?: 'super_admin' | 'admin' | 'manager' | 'staff'; team?: 'sales' | 'marketing' } } }>('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  me: () => request<{ data: { id: string; name: string; email: string } }>('/api/auth/me'),
  staff: () => request<{ data: Staff[] }>('/api/leads/staff'),
  stats: (f: LeadFilters) => request<{ data: Stats }>('/api/leads/stats', { query: f }),
  list: (f: LeadFilters) => request<{ data: LeadSummary[]; meta: ListMeta }>('/api/leads', { query: f }),
  get: (id: string) => request<{ data: Lead }>(`/api/leads/${id}`),
  setStatus: (id: string, status: LeadStatus, note?: string) => request<{ data: Lead }>(`/api/leads/${id}/status`, { method: 'PATCH', body: { status, note } }),
  assign: (id: string, assignee: string | null) => request<{ data: Lead }>(`/api/leads/${id}/assignee`, { method: 'PATCH', body: { assignee } }),
  addNote: (id: string, text: string) => request<{ data: Lead }>(`/api/leads/${id}/notes`, { method: 'POST', body: { text } }),
  withdrawMarketing: (id: string, note?: string) => request<{ data: Lead }>(`/api/leads/${id}/consent`, { method: 'PATCH', body: { marketing: false, note } }),
  unsubscribe: (token: string) => request<{ data: { ok: boolean } }>('/api/unsubscribe', { method: 'POST', body: { token }, auth: false }),
  contentList: (f: { from?: string; to?: string; platform?: string; status?: string }) => request<{ data: ContentItem[] }>('/api/content', { query: f }),
  contentSummary: (today: string) => request<{ data: ContentSummary }>('/api/content/summary', { query: { today } }),
  contentCreate: (body: ContentInput) => request<{ data: ContentItem }>('/api/content', { method: 'POST', body }),
  contentUpdate: (id: string, body: ContentInput & { status?: string }) => request<{ data: ContentItem }>(`/api/content/${id}`, { method: 'PATCH', body }),
  contentDelete: (id: string) => request<unknown>(`/api/content/${id}`, { method: 'DELETE' }),
  markSpam: (id: string) => request<{ data: Lead }>(`/api/leads/${id}`, { method: 'DELETE' }),
  funnel: () => request<{ data: Funnel }>('/api/analytics/funnel'),
  addFollowUp: (id: string, dueAt: string, note?: string) => request<{ data: Lead }>(`/api/leads/${id}/followups`, { method: 'POST', body: { dueAt, note } }),
  setFollowUp: (id: string, fid: string, status: FollowUp['status']) => request<{ data: Lead }>(`/api/leads/${id}/followups/${fid}`, { method: 'PATCH', body: { status } }),
  // Download CSV of the current filters (needs the auth header, so fetch + blob instead of a plain link)
  exportCsv: async (f: LeadFilters) => {
    const qs = new URLSearchParams(Object.entries(f).filter(([k, v]) => v !== undefined && v !== '' && !['page', 'limit'].includes(k)).map(([k, v]) => [k, String(v)])).toString();
    let res: Response;
    try { res = await fetch(`${BASE}/api/leads/export.csv${qs ? `?${qs}` : ''}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } }); }
    catch { throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Is the API running?'); }
    if (!res.ok) throw new ApiError(res.status, 'EXPORT_FAILED', 'Could not export leads.');
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `dawlx-leads-${new Date().toLocaleDateString('en-CA')}.csv` });
    a.click(); URL.revokeObjectURL(url);
  },
  // Public (Module C): used by the placeholder /enquire page
  submitEnquiry: (body: Record<string, unknown>) => request<{ data: { id: string } }>('/api/leads/public', { method: 'POST', body, auth: false }),
};
export { request as apiRequest };
