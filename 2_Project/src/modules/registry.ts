import type { DawlxModule } from './types';

// Finds src/modules/*/index.tsx at build time. Folders starting with "_" (templates) are ignored.
const found = import.meta.glob<{ default: DawlxModule }>('./*/index.tsx', { eager: true });
export const modules: DawlxModule[] = Object.entries(found)
  .filter(([file]) => !file.split('/')[1].startsWith('_'))
  .map(([, m]) => m.default);

export const modulePublicRoutes = modules.flatMap((m) => m.publicRoutes ?? []);
export const moduleAdminRoutes = modules.flatMap((m) => m.adminRoutes ?? []);
export const moduleAdminNav = modules.flatMap((m) => m.adminNav ?? []);
