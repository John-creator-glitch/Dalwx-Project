// AI hub: Sales dashboard, Marketing dashboard, AI studio. Data: /api/insights/* (server/src/routes/insights.js).
import { BarChart3, Sparkles, TrendingUp } from 'lucide-react';
import type { DawlxModule } from '../types';
import SalesDashboard from './SalesDashboard';
import MarketingDashboard from './MarketingDashboard';
import AiStudio from './AiStudio';

const mod: DawlxModule = {
  name: 'aihub',
  adminRoutes: [
    { path: 'sales', element: <SalesDashboard /> },
    { path: 'marketing', element: <MarketingDashboard /> },
    { path: 'ai-studio', element: <AiStudio /> },
  ],
  adminNav: [
    { to: '/admin/sales', label: 'Sales dashboard', icon: <TrendingUp size={18} /> },
    { to: '/admin/marketing', label: 'Marketing dashboard', icon: <BarChart3 size={18} /> },
    { to: '/admin/ai-studio', label: 'AI studio', icon: <Sparkles size={18} /> },
  ],
};
export default mod;
