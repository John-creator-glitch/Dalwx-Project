import type { ReactNode } from 'react';
import type { RouteObject } from 'react-router-dom';

// What every front-end module (src/modules/<name>/index.tsx) default-exports.
export type DawlxModule = {
  name: string;
  /** Public pages, full paths ("/", "/shop", "/products/:id", "/enquire"). A path listed here REPLACES the built-in page with the same path. */
  publicRoutes?: RouteObject[];
  /** Admin pages, paths relative to /admin ("products", "content"). `index: true` replaces the Overview. Shown only after login. */
  adminRoutes?: RouteObject[];
  /** Sidebar links for the admin area. */
  adminNav?: { to: string; label: string; icon?: ReactNode; /** hide from users with the sales role */ adminOnly?: boolean }[];
};
