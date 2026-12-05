// Anokha AI Marketing: web server (API + dashboard). The background worker is a separate process
// (worker.ts). Run: `node --import tsx ai-marketing/server/index.ts` after `npm run marketing:build`.
import fs from 'fs';
import path from 'path';
import express from 'express';
import { env, requireEnv, APP_DIR } from './env';
import { openDb, q } from './db';
import { api } from './api';
import { uploadsDir } from './media';

requireEnv();
openDb();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  // Same as the store: browsers keep to https for a year, and no site may frame or inject a base/plugin
  res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  // Google sign-in opens a popup that must be able to talk back to this page
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

app.get('/api/health', (_req, res) => {
  const w = q.get<{ seen_at: string }>('SELECT seen_at FROM worker_heartbeats ORDER BY seen_at DESC LIMIT 1');
  const workerAgeSec = w ? Math.round((Date.now() - Date.parse(w.seen_at)) / 1000) : null;
  const queued = q.get<{ n: number }>("SELECT COUNT(*) n FROM jobs WHERE status = 'QUEUED' AND run_at <= ?", new Date().toISOString())!.n;
  res.json({ ok: true, worker: workerAgeSec !== null && workerAgeSec < 60 ? 'RUNNING' : 'STOPPED', workerAgeSec, dueJobs: queued });
});
app.use('/api', api());

// Media for posts: public (Facebook / Instagram download them), names are random and unguessable
app.use('/files', express.static(uploadsDir(), { index: false, fallthrough: false, maxAge: '7d', dotfiles: 'deny' }));

// The dashboard (built by `npm run marketing:build` into ai-marketing/dist)
const dist = path.join(APP_DIR, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/|files\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(env.port, '0.0.0.0', () => console.log(`[marketing] AI Marketing on http://localhost:${env.port}`));
