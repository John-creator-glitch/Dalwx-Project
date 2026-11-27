import { useCallback, useEffect, useState } from 'react';

// The bucket: visitors collect pieces (size, colour, quantity) and then either place ONE order request or ask a question.
// No online payment: staff confirm stock, delivery and total by email. Kept in this browser only (localStorage, wrapped in
// try/catch because storage can be blocked). Nothing is sent until the visitor submits.
export type ListItem = { id: string; name: string; size?: string; color?: string; qty: number; price?: number; currency?: string; image?: string };
export type ItemKey = Pick<ListItem, 'id' | 'size' | 'color'>;
const KEY = 'dawlx.enquiry-list';
const MAX_ITEMS = 20, MAX_QTY = 99;
const same = (a: ItemKey, b: ItemKey) => a.id === b.id && a.size === b.size && a.color === b.color;
const clamp = (n: number) => Math.min(MAX_QTY, Math.max(1, Math.floor(n) || 1));

function read(): ListItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((x) => x && typeof x.id === 'string' && typeof x.name === 'string').slice(0, MAX_ITEMS).map((x) => ({ ...x, qty: clamp(Number(x.qty)) }))
      : [];
  } catch { return []; }
}

export function useEnquiryList() {
  const [items, setItems] = useState<ListItem[]>(read);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* storage blocked: list lasts for this visit */ } }, [items]);
  /** Adding the same piece (same size and colour) again just raises its quantity. */
  const add = useCallback((it: ListItem) => setItems((xs) => {
    const i = xs.findIndex((x) => same(x, it));
    if (i >= 0) return xs.map((x, j) => (j === i ? { ...x, qty: clamp(x.qty + it.qty) } : x));
    return xs.length >= MAX_ITEMS ? xs : [...xs, { ...it, qty: clamp(it.qty) }];
  }), []);
  const remove = useCallback((k: ItemKey) => setItems((xs) => xs.filter((x) => !same(x, k))), []);
  const setQty = useCallback((k: ItemKey, qty: number) => setItems((xs) => xs.map((x) => (same(x, k) ? { ...x, qty: clamp(qty) } : x))), []);
  /** Change size or colour of a line; if that exact piece is already in the bucket the two lines merge. */
  const change = useCallback((k: ItemKey, patch: Partial<Pick<ListItem, 'size' | 'color'>>) => setItems((xs) => {
    const cur = xs.find((x) => same(x, k)); if (!cur) return xs;
    const next = { ...cur, ...patch };
    const twin = xs.find((x) => x !== cur && same(x, next));
    return twin ? xs.filter((x) => x !== cur).map((x) => (x === twin ? { ...x, qty: clamp(x.qty + cur.qty) } : x)) : xs.map((x) => (x === cur ? next : x));
  }), []);
  const clear = useCallback(() => setItems([]), []);
  return { items, add, remove, setQty, change, clear };
}

export const itemCount = (items: ListItem[]) => items.reduce((s, i) => s + i.qty, 0);
export const itemTotal = (items: ListItem[]) => items.reduce((s, i) => s + (i.price ?? 0) * i.qty, 0);
export const lineLabel = (i: ListItem) => [i.size && `size ${i.size}`, i.color].filter(Boolean).join(', ');
export const listMessage = (items: ListItem[]) =>
  items.length ? `I would like details on: ${items.map((i) => `${i.qty} x ${i.name}${lineLabel(i) ? ` (${lineLabel(i)})` : ''}`).join(', ')}.` : '';
