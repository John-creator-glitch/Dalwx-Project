import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import type { LiveProduct } from '@/lib/types';

// "Live" without websockets: the website asks the API again
//   - right away when staff change something in another tab of the same browser (BroadcastChannel / storage event),
//   - when the visitor returns to the tab or the network comes back,
//   - every POLL_MS while the tab is visible (this is what picks up changes made on another computer).
// The API answers with Cache-Control: no-store, and `meta.version` lets us skip re-rendering when nothing changed.
export const POLL_MS = 15_000;
const CHANNEL = 'dawlx-products';
const STORAGE_KEY = 'dawlx.products.changed';

/** Admin calls this after any create/edit/delete so open website tabs refresh immediately. */
export function announceProductsChanged() {
  try { const c = new BroadcastChannel(CHANNEL); c.postMessage('changed'); c.close(); } catch { /* old browser */ }
  try { localStorage.setItem(STORAGE_KEY, String(Date.now())); } catch { /* storage blocked */ }
}

export type ProductsState = { products: LiveProduct[]; status: 'loading' | 'ready' | 'error'; refresh: () => void };

export function useLiveProducts(): ProductsState {
  const [products, setProducts] = useState<LiveProduct[]>([]);
  const [status, setStatus] = useState<ProductsState['status']>('loading');
  const version = useRef('');
  const inflight = useRef(0);

  const refresh = useCallback(() => {
    const id = ++inflight.current;
    apiRequest<{ data: LiveProduct[]; meta: { total: number; version?: string } }>('/api/products', { auth: false })
      .then((r) => {
        if (id !== inflight.current) return; // a newer request already answered
        setStatus('ready');
        const v = r.meta.version ?? JSON.stringify(r.data);
        if (v !== version.current) { version.current = v; setProducts(r.data); }
      })
      // keep showing the last good list if a refresh fails; only show the error when we never had data
      .catch(() => { if (id === inflight.current) setStatus((s) => (s === 'ready' ? s : 'error')); });
  }, []);

  useEffect(() => {
    refresh();
    const tick = () => { if (document.visibilityState === 'visible') refresh(); };
    const timer = window.setInterval(tick, POLL_MS);
    const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) refresh(); };
    let ch: BroadcastChannel | undefined;
    try { ch = new BroadcastChannel(CHANNEL); ch.onmessage = refresh; } catch { /* unsupported */ }
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(timer); ch?.close();
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  return { products, status, refresh };
}
