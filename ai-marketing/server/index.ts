// Anokha AI Marketing: web server (API + dashboard). The background worker is a separate process
// (worker.ts). Run: `node --import tsx ai-marketing/server/index.ts` after `npm run marketing:build`.
import fs from 'fs';
import path from 'path';
import express from 'express';
import { env, requireEnv, APP_DIR } from './env';
import { openDb, q } from './db';
import { api } from './api';
import { uploadsDir } from './media';
import { startControl } from './control';

requireEnv();
openDb();
void startControl(); // what the owner switched off in the store's Admin → Control

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
// The public addresses of this app; only these are sent from http:// to https://
const HTTPS_HOSTS = new Set(['marketing.anokhashopinghub.shop']);
/** The scheme the visitor used, as Cloudflare reports it ({"scheme":"http"}); '' when not behind Cloudflare */
const visitorScheme = (req: express.Request) => {
  try {
    return String(JSON.parse(String(req.headers['cf-visitor'] || '{}')).scheme || '');
  } catch {
    return '';
  }
};
app.use((req, res, next) => {
  // Visitors who typed http:// move to https://. Before, http://marketing.<store>/ answered the
  // dashboard over plain http. Only GET/HEAD: a form sent over http is not silently dropped.
  // Reviewed (Semgrep open-redirect): the host must be in the fixed HTTPS_HOSTS list and the path stays on that host.
  // nosemgrep: ajinabraham.njsscan.redirect.open_redirect.express_open_redirect
  const host = HTTPS_HOSTS.has(String(req.hostname || '').toLowerCase()) ? String(req.hostname).toLowerCase() : '';
  const plainHttp = visitorScheme(req) === 'http';
  if (host && plainHttp && (req.method === 'GET' || req.method === 'HEAD')) {
    // nosemgrep: ajinabraham.njsscan.redirect.open_redirect.express_open_redirect
    return res.redirect(301, `https://${host}${req.originalUrl.startsWith('/') ? req.originalUrl : '/'}`);
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  // Same as the store: browsers keep to https for a year, and no site may frame or inject a base/plugin
  // (only on https answers: an http answer cannot set it, and browsers ignore it there)
  if (!plainHttp) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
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
