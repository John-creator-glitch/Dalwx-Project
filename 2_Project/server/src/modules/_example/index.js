// TEMPLATE for a backend module. Copy this folder to server/src/modules/<yourmodule>/ (no leading underscore) and edit.
// Everything you need arrives in `ctx`; do not import other modules' files.
import { Router } from 'express';

export default function register({ collection, requireAuth, z, notFound }) {
  const notes = collection('example_notes'); // stored in MongoDB if MONGODB_URI is set, else server/data/example_notes.json
  const router = Router();
  const schema = z.object({ title: z.string().trim().min(1).max(120) });

  router.get('/', async (_req, res) => res.json({ data: await notes.all() })); // public read
  router.post('/', requireAuth, async (req, res) => res.status(201).json({ data: await notes.insert(schema.parse(req.body)) })); // admin only
  router.delete('/:id', requireAuth, async (req, res) => {
    if (!(await notes.remove(req.params.id))) throw notFound('Note');
    res.json({ data: { id: req.params.id } });
  });

  return { path: '/api/example', router };
}
