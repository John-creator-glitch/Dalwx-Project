// TEMPLATE for a front-end module. Copy this folder to src/modules/<yourmodule>/ (no leading underscore) and edit.
// The app finds src/modules/*/index.tsx automatically. Nothing else needs editing.
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import type { DawlxModule } from '../types';

function ExampleAdminPage() {
  const [items, setItems] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => { apiRequest<{ data: { id: string; title: string }[] }>('/api/example').then((r) => setItems(r.data)).catch(() => {}); }, []);
  return <><h1>Example</h1><ul>{items.map((i) => <li key={i.id}>{i.title}</li>)}</ul></>;
}

const mod: DawlxModule = {
  name: 'example',
  publicRoutes: [],                                                  // full paths, e.g. { path: '/shop', element: <Shop /> }
  adminRoutes: [{ path: 'example', element: <ExampleAdminPage /> }], // relative to /admin, shown only after login
  adminNav: [{ to: '/admin/example', label: 'Example' }],            // sidebar link
};
export default mod;
