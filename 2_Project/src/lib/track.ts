// First-party, consent-based visit tracking + campaign attribution.
// Nothing is sent unless the visitor pressed "Allow". Only a random id, the event name, the button label and the path are sent.
const BASE = import.meta.env.VITE_API_URL ?? '';
const CONSENT_KEY = 'dawlx.analytics';
const VID_KEY = 'dawlx.vid';
const ATTR_KEY = 'dawlx.attr';

export type ConsentChoice = 'granted' | 'denied' | null;
export type TrackEvent = 'page_view' | 'cta_click' | 'form_start' | 'form_submit';

export function getConsent(): ConsentChoice {
  try { const v = localStorage.getItem(CONSENT_KEY); return v === 'granted' || v === 'denied' ? v : null; } catch { return null; }
}
export function setConsent(v: 'granted' | 'denied') {
  try {
    localStorage.setItem(CONSENT_KEY, v);
    if (v === 'denied') localStorage.removeItem(VID_KEY); // withdrawing forgets the anonymous id
  } catch { /* storage blocked: choice only lasts for this page view */ }
  window.dispatchEvent(new Event('dawlx:consent'));
}
export const openConsentSettings = () => window.dispatchEvent(new Event('dawlx:openconsent'));

function visitorId(): string {
  try {
    let id = localStorage.getItem(VID_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(VID_KEY, id); }
    return id;
  } catch { return ''; }
}

export function track(event: TrackEvent, cta?: string) {
  if (getConsent() !== 'granted') return;
  const id = visitorId();
  if (!id) return;
  void fetch(`${BASE}/api/events`, {
    method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: id, event, cta, path: location.pathname }),
  }).catch(() => {});
}

// Campaign attribution from ?utm_* links (e.g. a social post). Kept for this browser session only and sent
// with the enquiry the visitor chooses to submit, so the lead shows where it came from.
const SOURCE_MAP: Record<string, string> = { instagram: 'instagram', ig: 'instagram', facebook: 'facebook', fb: 'facebook', linkedin: 'linkedin', li: 'linkedin', referral: 'referral' };
export type Attribution = { source: string; utm?: { source?: string; medium?: string; campaign?: string } };

export function getAttribution(): Attribution {
  const clip = (v: string | null) => (v ? v.slice(0, 80) : undefined);
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('utm_source') || q.get('utm_campaign')) {
      const utm = { source: clip(q.get('utm_source')), medium: clip(q.get('utm_medium')), campaign: clip(q.get('utm_campaign')) };
      const source = SOURCE_MAP[(utm.source ?? '').toLowerCase()] ?? 'website';
      sessionStorage.setItem(ATTR_KEY, JSON.stringify({ source, utm }));
    }
    const saved = sessionStorage.getItem(ATTR_KEY);
    if (saved) return JSON.parse(saved) as Attribution;
  } catch { /* ignore */ }
  return { source: 'website' };
}
