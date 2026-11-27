import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { contentCreateSchema, contentPatchSchema, contentListSchema } from '../schemas.js';
import { createContent, updateContent, listContent, leadsByCampaign, contentSummary, trackingUrl } from '../contentService.js';
import { notFound, HttpError } from '../errors.js';
import { generate } from '../aiService.js';

export function contentRouter({ store, config }) {
  const router = Router();
  router.use(requireAuth(config));
  // Adds the tracking link and how many leads that campaign has brought so far.
  const present = (item, counts) => ({ ...item, trackingUrl: trackingUrl(config.publicUrl, item), campaignLeads: item.campaign ? counts[item.campaign] || 0 : 0 });

  router.get('/summary', async (req, res) => {
    const today = /^\d{4}-\d{2}-\d{2}$/.test(req.query.today || '') ? req.query.today : new Date().toISOString().slice(0, 10);
    res.json({ data: await contentSummary(store, today) });
  });
  router.get('/', async (req, res) => {
    const [items, counts] = await Promise.all([listContent(store, contentListSchema.parse(req.query)), leadsByCampaign(store)]);
    res.json({ data: items.map((i) => present(i, counts)), meta: { total: items.length } });
  });
  router.post('/', async (req, res) => {
    const item = await createContent(store, contentCreateSchema.parse(req.body));
    res.status(201).json({ data: present(item, await leadsByCampaign(store)) });
  });
  // Draft a caption for an existing post (the first backend module called this /:id/generate-caption).
  // The draft is saved on the post, marked AI-assisted and sent to review: a person must still approve it.
  router.post('/:id/generate-caption', async (req, res) => {
    const item = await store.getContent(req.params.id);
    if (!item) throw notFound('Post');
    if (!['draft', 'review'].includes(item.status)) throw new HttpError(409, 'REVIEW_REQUIRED', 'Only draft or in-review posts can get a new AI caption. Edit the post to send it back to review.');
    const platform = item.platform[0].toUpperCase() + item.platform.slice(1);
    const draft = await generate({ kind: 'caption', topic: item.title, platform, tone: 'casual' });
    const saved = await updateContent(store, item.id, { caption: String(draft.caption ?? draft.text).slice(0, 3000), aiAssisted: true, status: 'review' }, req.user);
    res.json({ data: { post: present(saved, await leadsByCampaign(store)), draft } });
  });

  router.get('/:id', async (req, res) => {
    const item = await store.getContent(req.params.id);
    if (!item) throw notFound('Post');
    res.json({ data: present(item, await leadsByCampaign(store)) });
  });
  router.patch('/:id', async (req, res) => {
    const item = await updateContent(store, req.params.id, contentPatchSchema.parse(req.body), req.user);
    res.json({ data: present(item, await leadsByCampaign(store)) });
  });
  router.delete('/:id', async (req, res) => {
    if (!(await store.deleteContent(req.params.id))) throw notFound('Post');
    res.status(204).end();
  });
  return router;
}
