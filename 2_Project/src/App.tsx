import { Navigate, useRoutes, type RouteObject } from 'react-router-dom';
import { RequireAuth } from '@/auth/AuthContext';
import AdminLayout from '@/components/AdminLayout';
import Login from '@/pages/Login';
import Overview from '@/pages/Overview';
import Leads from '@/pages/Leads';
import LeadDetail from '@/pages/LeadDetail';
import Home from '@/pages/Home';
import Privacy from '@/pages/Privacy';
import Unsubscribe from '@/pages/Unsubscribe';
import Content from '@/pages/Content';
import Staff from '@/pages/Staff';
import { modulePublicRoutes, moduleAdminRoutes } from '@/modules/registry';

// Modules dropped into src/modules/<name>/index.tsx plug in with no edits here (see docs/MODULES.md).
// A module route with the same path as a built-in route replaces the built-in one.
const same = (a: RouteObject, b: RouteObject) => (a.index && b.index) || (!!a.path && a.path === b.path);
const merge = (builtIn: RouteObject[], extra: RouteObject[]) => [...builtIn.filter((r) => !extra.some((e) => same(r, e))), ...extra];

const publicRoutes = merge(
  [
    { path: '/', element: <Home /> },
    { path: '/privacy', element: <Privacy /> },
    { path: '/unsubscribe', element: <Unsubscribe /> },
    { path: '/enquire', element: <Navigate to="/#enquire" replace /> },
    { path: '/admin/login', element: <Login /> },
  ],
  modulePublicRoutes,
);
const adminChildren = merge(
  [
    { index: true, element: <Overview /> },
    { path: 'leads', element: <Leads /> },
    { path: 'leads/:id', element: <LeadDetail /> },
    { path: 'content', element: <Content /> },
    { path: 'staff', element: <Staff /> },
  ],
  moduleAdminRoutes,
);
const routes: RouteObject[] = [
  ...publicRoutes,
  { path: '/admin', element: <RequireAuth><AdminLayout /></RequireAuth>, children: adminChildren },
  { path: '*', element: <Navigate to="/admin" replace /> },
];

export default function App() {
  return useRoutes(routes);
}
