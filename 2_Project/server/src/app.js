import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { leadsRouter } from './routes/leads.js';
import { analyticsRouter } from './routes/analytics.js';
import { contentRouter } from './routes/content.js';
import { insightsRouter } from './routes/insights.js';
import { dashboardRouter } from './routes/dashboard.js';
import { generate } from './aiService.js';
import { z } from 'zod';
import { requireAuth, requireRole, verifyAdminLogin, signToken } from './middleware/auth.js';
import { TEAMS, normalise, canGrantRole, canManageTarget } from './permissions.js';
import { ROLES, MIN_PASSWORD } from './userService.js';
import { loginSchema, unsubscribeSchema } from './schemas.js';
import { unsubscribeByToken } from './leadService.js';
import { createOutboxMailer } from './mailer.js';
import { auditMiddleware } from './auditService.js';
import { HttpError, errorHandler, notFound } from './errors.js';

export function createApp({ store, config, rateLimits = true, logger = console, mailer = createOutboxMailer(logger), modules = [], users = null, products = null, audit = null }) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '50kb' }));
  if (audit) app.use(auditMiddleware(audit));

  app.get('/api/health', (_req, res) => res.json({ ok: true, store: store.kind }));

  const loginLimiter = rateLimits
    ? rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false,
        message: { error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Try again later.' } } })
    : (_req, _res, next) => next();

  app.post('/api/auth/login', loginLimiter, async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = verifyAdminLogin(config, email, password) ?? (users ? await users.authenticate(email, password) : null);
    if (!user) { void audit?.record({ actor: email, action: 'LOGIN failed' }); throw new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.'); }
    void audit?.record({ actor: user.email, role: user.role, action: 'LOGIN ok' });
    res.json({ data: { token: signToken(config, user), user } });
  });
  // PUBLIC: one-click unsubscribe from marketing (token comes from the link staff include in emails).
  const unsubLimiter = rateLimits
    ? rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts.' } } })
    : (_req, _res, next) => next();
  app.post('/api/unsubscribe', unsubLimiter, async (req, res) => {
    await unsubscribeByToken(store, unsubscribeSchema.parse(req.body).token);
    res.json({ data: { ok: true } });
  });
  app.get('/api/auth/me', requireAuth(config), (req, res) => res.json({ data: req.user }));

  // Staff management (admin role only)
  if (users) {
    const staffBody = z.object({ name: z.string().trim().min(2).max(60), email: z.string().trim().toLowerCase().email().max(120), role: z.enum(ROLES), team: z.enum(TEAMS).optional(), password: z.string().min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters`).max(200) }).strict();
    const staffPatch = z.object({ name: z.string().trim().min(2).max(60), role: z.enum(ROLES), team: z.enum(TEAMS), active: z.boolean(), password: z.string().min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters`).max(200) }).partial().strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
    const adminOnly = [requireAuth(config), requireRole('admin')];
    if (audit) app.get('/api/audit', ...adminOnly, async (req, res) => res.json({ data: await audit.list(Number(req.query.limit) || 100) }));
    // Admins see managers and staff; the super admin also sees admins. Nobody else can open this list.
    app.get('/api/staff', ...adminOnly, async (req, res) => res.json({ data: (await users.list()).filter((u) => req.user.role === 'super_admin' || ['manager', 'staff'].includes(u.role)) }));
    app.post('/api/staff', ...adminOnly, async (req, res) => {
      const body = staffBody.parse(req.body);
      if (!canGrantRole(req.user, normalise({ role: body.role }).role)) throw new HttpError(403, 'FORBIDDEN', req.user.role === 'admin' ? 'Admins can create managers and staff. Only the super admin creates admins.' : 'This role cannot be created.');
      res.status(201).json({ data: await users.create(body) });
    });
    app.patch('/api/staff/:id', ...adminOnly, async (req, res) => {
      const body = staffPatch.parse(req.body);
      if (req.params.id === req.user.id) throw new HttpError(400, 'SELF_LOCKOUT', 'You cannot change, disable or demote your own account here.');
      const target = await users.get(req.params.id);
      if (target && !canManageTarget(req.user, target.role)) throw new HttpError(403, 'FORBIDDEN', 'You cannot change this account. Only the super admin manages admins.');
      if (body.role !== undefined && !canGrantRole(req.user, normalise({ role: body.role }).role)) throw new HttpError(403, 'FORBIDDEN', 'You cannot give this role. Only the super admin creates admins.');
      res.json({ data: await users.update(req.params.id, body) });
    });
  }

  app.use('/api/leads', leadsRouter({ store, config, rateLimits, logger, mailer, products, users }));
  app.use('/api/content', contentRouter({ store, config }));
  app.use('/api/dashboard', dashboardRouter({ store, config, products }));
  app.use('/api/insights', insightsRouter({ store, config }));
  // Contract route used by the integration checks: caption drafting (same engine as /api/insights/ai/generate)
  app.post('/api/ai/caption', requireAuth(config), async (req, res) => {
    const b = z.object({ topic: z.string().trim().min(1).max(200), platform: z.string().trim().min(1).max(30).default('Instagram'), tone: z.enum(['casual', 'minimal', 'wholesale']).default('casual'),
      productName: z.string().trim().max(120).optional(), productDescription: z.string().trim().max(500).optional(), facts: z.array(z.string().trim().max(200)).max(10).default([]) }).strict().parse(req.body);
    res.json({ data: await generate({ kind: 'caption', ...b }) });
  });
  app.use('/api', analyticsRouter({ store, config, rateLimits }));

  // Drop-in modules (products, captions, ...): see docs/MODULES.md
  for (const m of modules) app.use(m.path, m.router);

  app.use('/api', (_req, _res, next) => next(notFound('Endpoint')));
  app.use(errorHandler(logger));
  return app;
}
