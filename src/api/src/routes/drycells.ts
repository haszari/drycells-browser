import { Router } from 'express';
import { config } from '../config/env';
import * as store from '../lib/drycellStore';

export function drycellsRouter(): Router {
  const router = Router();
  const dir = config.drycellsDir;

  // GET /drycells — index
  router.get('/', (_req, res) => {
    const items = store.buildIndex(dir);
    res.json({
      items: items.map((i) => ({
        id: i.slug,
        title: i.title,
        bpm: i.bpm,
        key: i.key,
        rating: i.rating,
        tags: i.tags,
        hasSidecar: i.hasSidecar,
        yml: i.yml,
      })),
    });
  });

  // GET /drycells/:id — full drycell
  router.get('/:id', (req, res) => {
    const entry = store.findBySlug(dir, req.params.id);
    if (!entry) return res.status(404).json({ error: 'not found' });
    const d = store.loadDrycell(dir, entry.audioFile);
    // the route id is the canonical identity: the payload slug must match the
    // index slug (and the audio URL the client derives from it)
    d.drycell.slug = entry.slug;
    res.json(d);
  });

  // PUT /drycells/:id — update → canonical sidecar
  router.put('/:id', (req, res) => {
    const entry = store.findBySlug(dir, req.params.id);
    if (!entry) return res.status(404).json({ error: 'not found' });
    const saved = store.saveDrycell(dir, entry.audioFile, req.body);
    saved.drycell.slug = entry.slug;
    res.json(saved);
  });

  // GET /drycells/:id/audio — audio bytes (Range-supported)
  router.get('/:id/audio', (req, res) => {
    const entry = store.findBySlug(dir, req.params.id);
    if (!entry) return res.status(404).json({ error: 'not found' });
    res.sendFile(store.audioPathFor(dir, entry.audioFile));
  });

  return router;
}
