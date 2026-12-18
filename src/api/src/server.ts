import fs from 'node:fs';
import express from 'express';
import { config } from './config/env';
import { drycellsRouter } from './routes/drycells';
import { loadCategoryConfig } from './lib/categoryConfig';

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, dir: config.drycellsDir }));
app.get('/api/config', (_req, res) => res.json(loadCategoryConfig(config.drycellsDir)));

app.use('/api/drycells', drycellsRouter());

if (!fs.existsSync(config.drycellsDir)) {
  console.warn(`[warn] drycells dir not found: ${config.drycellsDir}`);
}

app.listen(config.apiPort, () => {
  console.log(`drycells API on http://localhost:${config.apiPort}`);
  console.log(`dir: ${config.drycellsDir}`);
});
