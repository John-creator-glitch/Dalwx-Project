// AI content + reply drafting. Honest by design:
//  - no GEMINI_API_KEY / OPENAI_API_KEY -> clearly labelled DEMO template output (isMock: true), with the reason shown
//  - always needsHumanReview: true; nothing is sent or posted automatically
//  - drafts only use facts we pass in; brand-voice checks flag claims we cannot prove
export const KINDS = ['caption', 'social_post', 'product_description', 'email', 'video_script', 'press_release', 'campaign_ideas'];

const RISKY = [
  ['guaranteed', 'Avoid "guaranteed": do not promise results.'],
  ['best price', 'Avoid "best price": we cannot prove it.'],
  ['#1', 'Avoid ranking claims ("#1").'],
  ['100%', 'Avoid absolute claims such as "100%".'],
  ['only a few left', 'Avoid fake scarcity unless real stock is low.'],
  ['limited time', 'Avoid urgency wording unless a real end date exists.'],
  ['free shipping', 'Only mention shipping offers that are real and confirmed.'],
  ['discount', 'Only mention discounts that are real and approved.'],
];
export function checkBrandVoice(text, platform = '') {
  const t = text.toLowerCase();
  const issues = RISKY.filter(([w]) => t.includes(w)).map(([, m]) => m);
  if (/instagram/i.test(platform) && text.length > 2200) issues.push('Too long for Instagram (max 2,200 characters).');
  if ((text.match(/#\w+/g) ?? []).length > 8) issues.push('Too many hashtags (use 8 or fewer).');
  return issues;
}

const tags = (n) => `#${n.toLowerCase().replace(/[^a-z0-9]+/g, '')} #dawlx #streetwear`;
const TEMPLATES = {
  caption: ({ name, desc, tone }) => ({
    casual: `New in: ${name}. ${desc} Tap the link to ask about wholesale orders.`,
    minimal: `${name}. ${desc}`,
    wholesale: `${name} for retailers. ${desc} Send us your quantity and destination and we will reply with details.`,
  }[tone]),
  social_post: ({ name, desc, tone, platform }) =>
    `${/linkedin/i.test(platform) ? `Introducing ${name} from DAWLX.` : `${name} just landed.`}\n\n${desc}\n\n${tone === 'wholesale' ? 'Retail buyers: message us for MOQ and wholesale terms.' : 'Questions? Send us an enquiry.'}\n\n${tags(name)}`,
  product_description: ({ name, desc }) =>
    `${name}\n\n${desc || 'Details to be confirmed.'}\n\nFit, fabric weight and sizing: [confirm with the product team before publishing].\nWholesale: minimum order and pricing on request.`,
  video_script: ({ name, desc, platform }) =>
    `Short video script (15-30 s) for ${platform || 'Instagram Reels'}: ${name}\n\n0-3 s HOOK: close-up of ${name}. On-screen text: [one honest line]\n3-15 s SHOW: ${desc || '[describe the real fabric, fit and details]'}\n15-25 s PROOF: [real detail shot: stitching, label, fit on model]\n25-30 s CTA: "Ask us about ${name}: link in bio."\n\nShooting notes: use real product footage only. Add captions for sound-off viewers.`,
  press_release: ({ name, desc }) =>
    `FOR IMMEDIATE RELEASE\n\nDAWLX introduces ${name}\n\n[City, date] - DAWLX is releasing ${name}. ${desc || '[add the confirmed facts]'}\n\n[Quote from a named DAWLX person: confirm wording before use]\n\nAvailability and wholesale terms: [confirm with the business owner]\n\nMedia contact: [name, email]`,
  campaign_ideas: ({ name, desc }) =>
    `Three campaign ideas around: ${name}\n\n1. Behind the piece: a short series on how ${name} is made. ${desc || '[use only confirmed facts]'}\n2. Styled three ways: one piece, three outfits, one post per look.\n3. Retailer spotlight: [only with a real retailer's written permission] how they stock ${name}.\n\nFor each idea decide: platform, 30-day dates, owner, and the enquiry link to track (UTM campaign name).`,
  email: ({ name, desc, tone }) =>
    `Subject: ${name} from DAWLX\n\nHello [first name],\n\n${tone === 'wholesale' ? `We are opening wholesale orders for ${name}.` : `We would like to introduce ${name}.`} ${desc}\n\nReply to this email with your quantity and destination country and we will send details.\n\nDAWLX team\n\nYou are receiving this because you agreed to hear from us. Unsubscribe: [unsubscribe link]`,
};

// ---- Real AI providers (Gemini or OpenAI). Chosen by AI_PROVIDER, or automatically by whichever key is set. ----
const BRAND = `DAWLX is a contemporary streetwear label that also sells wholesale to retailers.
Voice: confident, modern, refined, plain words. Short sentences. No hype.
Rules: use ONLY the facts given. Never invent prices, discounts, stock levels, delivery promises, fabric weights (GSM), certifications, awards or press quotes. Leave [placeholders] for anything unknown. Do not claim "limited", "sold out soon" or similar unless a fact says so.`;
const HASHTAGS = {
  instagram: '#DAWLX #streetwear #contemporaryfashion #urbanstyle',
  facebook: '#DAWLX #clothingbrand #streetwear',
  linkedin: '#DAWLX #fashionindustry #wholesale #apparel',
  tiktok: '#DAWLX #streetwear #outfitinspo',
};
const LIMITS = { caption: 300, social_post: 500, product_description: 500, email: 700, video_script: 700, press_release: 900, campaign_ideas: 800 };

export function aiConfig(env = process.env) {
  const pick = (env.AI_PROVIDER || '').toLowerCase();
  const gemini = Boolean(env.GEMINI_API_KEY), openai = Boolean(env.OPENAI_API_KEY);
  const provider = pick === 'gemini' || pick === 'openai' ? pick : gemini ? 'gemini' : openai ? 'openai' : null;
  const keySet = provider === 'gemini' ? gemini : provider === 'openai' ? openai : false;
  const model = provider === 'gemini' ? (env.GEMINI_MODEL || 'gemini-2.5-flash') : provider === 'openai' ? (env.OPENAI_MODEL || 'gpt-4o-mini') : null;
  return { provider: keySet ? provider : null, requested: pick || null, model: keySet ? model : null, keySet, anyKey: gemini || openai };
}

const failReason = (e) => {
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'The AI provider took too long (timeout).';
  const m = /status (\d+)/.exec(e?.message ?? ''); const code = m ? Number(m[1]) : 0;
  if (code === 400) return 'The AI provider rejected the request (400). Check the model name in .env.';
  if (code === 401 || code === 403) return 'The AI key was refused (' + code + '). Check the key in server/.env.';
  if (code === 404) return 'AI model not found (404). Check GEMINI_MODEL / OPENAI_MODEL in .env.';
  if (code === 429) return 'AI quota or rate limit reached (429). Try again later or check billing.';
  if (code >= 500) return 'The AI provider is having problems (' + code + ').';
  return e?.message === 'empty' ? 'The AI provider returned an empty answer.' : 'Could not reach the AI provider (network).';
};

async function callProvider({ provider, model }, { prompt, kind, platform }, env = process.env) {
  const system = `${BRAND}\nPlatform hashtags you may use (max 5, only for social posts): ${HASHTAGS[(platform || '').toLowerCase()] ?? HASHTAGS.instagram}`;
  const maxTokens = LIMITS[kind] ?? 700;
  const signal = AbortSignal.timeout(25000);
  if (provider === 'gemini') {
    const base = env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta';
    const r = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens * 3, temperature: 0.7 } }),
    });
    if (!r.ok) throw new Error(`AI provider status ${r.status}`);
    const j = await r.json();
    return String((j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')).trim();
  }
  const base = env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  const r = await fetch(`${base}/chat/completions`, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model, max_tokens: maxTokens, temperature: 0.7, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }),
  });
  if (!r.ok) throw new Error(`AI provider status ${r.status}`);
  return String((await r.json()).choices?.[0]?.message?.content ?? '').trim();
}

/** Safe status for the admin UI: never returns the key itself. */
export function aiStatus(env = process.env) {
  const c = aiConfig(env);
  return { live: Boolean(c.provider), provider: c.provider, model: c.model,
    hint: c.provider ? `Live AI: ${c.provider} (${c.model}).` : c.requested && !c.keySet ? `AI_PROVIDER=${c.requested} is set but its API key is missing in server/.env.` : 'No AI key set. Add GEMINI_API_KEY or OPENAI_API_KEY to server/.env and restart the server.' };
}

async function finish({ text, prompt, platform, kind }) {
  const cfg = aiConfig();
  let out = text, isMock = true, fallbackReason = null;
  if (cfg.provider) {
    try { const ai = await callProvider(cfg, { prompt, kind, platform }); if (!ai) throw new Error('empty'); out = ai; isMock = false; }
    catch (e) { fallbackReason = failReason(e); console.warn('[ai] fallback to template:', fallbackReason); }
  } else fallbackReason = aiStatus().hint;
  const issues = checkBrandVoice(out, platform);
  return {
    text: out, caption: out, isMock, source: isMock ? 'demo-template' : 'ai',
    provider: isMock ? null : cfg.provider, model: isMock ? null : cfg.model, fallbackReason: isMock ? fallbackReason : null,
    label: isMock ? `DEMO template (${fallbackReason}) A person must review before use.` : `AI draft (${cfg.provider}): a person must review before use`,
    needsHumanReview: true, brandVoiceIssues: issues,
    checks: [{ name: 'brand voice', passed: issues.length === 0, notes: issues }],
  };
}

export async function generate({ kind, topic, productName, productDescription, facts = [], platform = 'Instagram', tone = 'casual' }) {
  const name = productName || topic;
  const desc = [productDescription, ...facts].filter(Boolean).join(' ');
  const text = TEMPLATES[kind]({ name, desc, tone, platform }).replace(/[ \t]+\n/g, '\n').replace(/ {2,}/g, ' ').trim();
  const r = await finish({ text, platform, kind, prompt: `Write a ${kind.replace('_', ' ')} for ${platform}. Tone: ${tone}. Topic: ${topic}. Product: ${name}. Facts: ${desc}` });
  return { ...r, kind, platform, tone };
}

// Reply to an enquiry. Allowed with processing consent (it answers their own question). A PROMOTIONAL email needs marketing consent.
export async function draftLeadEmail(lead, { purpose = 'reply' } = {}) {
  const first = lead.name.split(' ')[0];
  const wholesale = lead.type === 'wholesale';
  const o = lead.order;
  const money = (n, c = 'USD') => `${c === 'USD' ? '$' : `${c} `}${Number(n).toFixed(2)}`;
  const lines = o ? o.items.map((i) => `- ${i.quantity} x ${i.name}${i.size || i.color ? ` (${[i.size && `size ${i.size}`, i.color].filter(Boolean).join(', ')})` : ''}${i.unitPrice ? `: ${money(i.lineTotal, i.currency)}` : ': price to be confirmed'}`).join('\n') : '';
  const body = purpose === 'promo'
    ? `Hello ${first},\n\nWe have new pieces at DAWLX and thought of your interest in ${lead.productInterest || 'our range'}.\n\n[add 1-2 real facts about the new products]\n\nReply to this email and we will send details.\n\nDAWLX team\n\nYou are receiving this because you agreed to hear from us. Unsubscribe: [unsubscribe link]`
    : o
      // An ORDER REQUEST from the website bucket: confirm the pieces, then the things only a person can confirm.
      ? `Hello ${first},\n\nThank you for your order request:\n${lines}\n${o.priceOnRequest ? 'Items total: [confirm before sending]' : `Items total: ${money(o.subtotal, o.currency)}`}\n\nDelivery to: ${[o.address, o.city, o.postcode, lead.country].filter(Boolean).join(', ') || '[address]'}\nPayment: ${o.payment === 'bank_transfer' ? 'bank transfer: [add bank details after stock is confirmed]' : 'cash on delivery'}\n\nBefore we ship we confirm: [stock for each piece], [delivery cost and date], [final total]. Nothing has been charged yet.\n\nPlease reply YES to confirm, or tell us what to change.\n\nDAWLX sales team`
      : wholesale
        ? `Hello ${first},\n\nThank you for your enquiry about ${lead.productInterest || 'our range'}${lead.quantity ? ` (${lead.quantity} pieces)` : ''}${lead.country ? ` to ${lead.country}` : ''}.\n\nTo prepare a quote we need to confirm: sizes and colours, delivery address, and your target date. Minimum order, pricing and sample terms: [confirm with sales before sending].\n\nDAWLX sales team`
        : `Hello ${first},\n\nThank you for your question about ${lead.productInterest || 'our products'}.\n\n[answer their question: "${(lead.message || '').slice(0, 400)}"]\n\nDAWLX team`;
  const subject = purpose === 'promo' ? `New from DAWLX` : o ? 'Your DAWLX order request' : `Your DAWLX enquiry${lead.productInterest ? `: ${lead.productInterest}` : ''}`;
  const ask = o
    ? `Draft a short email to ${first} confirming their ORDER REQUEST (no payment taken yet). Lines:\n${lines}\nDelivery: ${[o.address, o.city].filter(Boolean).join(', ')}. Payment choice: ${o.payment}. Use these facts only. Leave [placeholders] for stock, delivery cost, date and final total.`
    : `Draft a short reply email to ${first} who asked: "${lead.message}". Product: ${lead.productInterest}. Quantity: ${lead.quantity ?? 'n/a'}. Country: ${lead.country ?? 'n/a'}.`;
  const r = await finish({ text: `Subject: ${subject}\n\n${body}`, platform: 'email', kind: 'email', prompt: ask });
  return { ...r, kind: 'email', purpose, to: lead.email };
}
