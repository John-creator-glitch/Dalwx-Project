import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { eventSchema, funnelQuerySchema } from '../schemas.js';
import { recordEvent, computeFunnel } from '../analyticsService.js';

export function analyticsRouter({ store, config, rateLimits = true }) {
  const router = Router();
  const limiter = rateLimits
    ? rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false,
        message: { error: { code: 'RATE_LIMITED', message: 'Too many events.' } } })
    : (_req, _res, next) => next();

  // PUBLIC: the website posts anonymous events here, only after the visitor allowed statistics.
  router.post('/events', limiter, async (req, res) => {
    await recordEvent(store, eventSchema.parse(req.body));
    res.status(204).end();
  });

  // PRIVATE: funnel for the Overview page.
  router.get('/analytics/funnel', requireAuth(config), async (req, res) => {
    res.json({ data: await computeFunnel(store, funnelQuerySchema.parse(req.query)) });
  });
  return router;
}
