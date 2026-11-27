// One-call summary for the admin home (the team's first backend module exposed this as /api/dashboard/stats).
// Counts only: nothing here is estimated. Spam leads are already excluded by the store.
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { computeStats } from '../leadService.js';
import { contentSummary } from '../contentService.js';

export function dashboardRouter({ store, config, products = null }) {
  const router = Router();
  router.use(requireAuth(config));
  router.get('/stats', async (req, res) => {
    const today = /^\d{4}-\d{2}-\d{2}$/.test(req.query.today || '') ? req.query.today : undefined;
    const stats = await computeStats(store, today ? { today } : {});
    const { items } = await store.find({}, { sort: 'newest', page: 1, limit: 5 });
    const catalogue = products ? await products.all() : null;
    const posts = await contentSummary(store, today || new Date().toISOString().slice(0, 10));
    res.json({ data: {
      leads: { total: stats.total, new: stats.byStatus.new, contacted: stats.byStatus.contacted, qualified: stats.byStatus.qualified,
        converted: stats.byStatus.converted, lost: stats.byStatus.lost, conversionRate: stats.conversionRate, overdueFollowUps: stats.followUps.overdue, dueToday: stats.followUps.today },
      products: catalogue ? { total: catalogue.length, active: catalogue.filter((p) => p.isActive).length } : null,
      content: { total: posts.total, upcoming: posts.next7Days, awaitingReview: posts.awaitingReview },
      recentLeads: items.map((l) => ({ id: l.id, name: l.name, type: l.type, status: l.status, source: l.source, createdAt: l.createdAt })),
      hasDemoData: stats.hasDemoData,
    } });
  });
  return router;
}
