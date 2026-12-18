import fs from 'node:fs';
import express from 'express';
import { config } from './config/env';
import { drycellsRouter } from './routes/drycells';
import { loadCategoryConfig, saveCategoryConfig } from './lib/categoryConfig';

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, dir: config.drycellsDir }));
app.get('/api/config', (_req, res) => res.json(loadCategoryConfig(config.drycellsDir)));
app.put('/api/config', (req, res) => {
  try {
    res.json(saveCategoryConfig(config.drycellsDir, req.body));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'save failed' });
  }
});

app.use('/api/drycells', drycellsRouter());

if (!fs.existsSync(config.drycellsDir)) {
  console.warn(`[warn] drycells dir not found: ${config.drycellsDir}`);
}

app.listen(config.apiPort, () => {
  console.log(`drycells API on http://localhost:${config.apiPort}`);
  console.log(`dir: ${config.drycellsDir}`);
});
