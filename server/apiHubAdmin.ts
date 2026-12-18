// Admin → Integrations → API: keys, webhooks and monitoring of the public API (server/apiHub.ts).
//   GET  /api/admin/api-hub                        everything the page shows (owner / admins)
//   POST /api/admin/api-hub/keys                   make a key: the secret is in this answer only (owner)
//   POST /api/admin/api-hub/keys/:id/revoke        the key and its webhooks stop at once (owner)
//   POST /api/admin/api-hub/keys/:id/incoming      address for incoming webhooks, with a new secret (owner)
//   POST /api/admin/api-hub/webhooks/:id/state     switch a webhook on / off (owner)
//   POST /api/admin/api-hub/deliveries/:id/retry   send a failed event again (owner)
// No answer holds a key or a secret except the one that makes it; the hash of a key never leaves.
import type express from 'express';
import type { ApiHub } from './apiHub';
import { checkScopes, cleanIpRule, keyProblem, newKeySecret, SCOPES, type ApiKey, type ApiMode, type ApiOwner } from './apiKeys';
import { EVENT_TYPES } from './apiSpec';
import { READS_PER_DAY, READS_PER_KEY_PER_DAY } from './apiLive';

type Guard = (req: express.Request, res: express.Response, next: express.NextFunction) => any;
const MAX_ACTIVE_KEYS = 30;
const DAY = 86_400_000;

export function registerApiHubAdmin(
  app: express.Express,
  hub: ApiHub,
  d: {
    requireAdmin: Guard;
    requireSuperAdmin: Guard;
    origin: string;
    /** Shops that have products (from the server's copy: no reads) */
    shops: () => { id: string; name: string }[];
    audit: (who: { uid: string; name: string }, action: string, details: string) => void;
  }
) {
  const who = (req: express.Request) => ({ uid: String((req as any).user?.uid || ''), name: String((req as any).user?.email || 'Admin') });
  const host = (url: string) => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  };
  const iso = (ms: number) => (ms ? new Date(ms).toISOString() : '');

  app.get('/api/admin/api-hub', d.requireAdmin, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const usage = hub.store.usage(7);
      const of = (id: string) => {
        const rows = usage.filter((u) => u.key_id === id);
        return { requests7d: rows.reduce((s, u) => s + u.requests, 0), errors7d: rows.reduce((s, u) => s + u.errors, 0), lastUsedAt: iso(Math.max(0, ...rows.filter((u) => u.requests > 0).map((u) => u.last_at))) };
      };
      const nameOf = (id: string) => hub.keys.get(id)?.name || (id ? id : '');
      res.json({
        ready: hub.ready(),
        // The buttons are shown to the owner only (the routes below check it again)
        canChange: (req as any).user?.role === 'SUPER_ADMIN',
        base: `${d.origin}/api/v1`,
        scopes: Object.entries(SCOPES).map(([id, s]) => ({ id, label: s.label, seller: 'seller' in s, sellerOnly: 'sellerOnly' in s, sensitive: 'sensitive' in s })),
        events: Object.entries(EVENT_TYPES).map(([id, e]) => ({ id, label: e.label })),
        shops: d.shops(),
        keys: [...hub.keys.values()]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 200)
          .map((k) => ({
            id: k.id, name: k.name, mode: k.mode, owner: k.owner, sellerId: k.sellerId, sellerName: k.sellerName, scopes: k.scopes, last4: k.last4,
            ratePerMinute: k.ratePerMinute, ipAllow: k.ipAllow, createdAt: k.createdAt, createdBy: k.createdBy, expiresAt: k.expiresAt,
            state: keyProblem({ ...k, ipAllow: [] }, '') || 'ACTIVE', incoming: k.incomingVersion > 0, ...of(k.id),
          })),
        // Only the host: the path of a Zapier or Make address works like a password
        webhooks: [...hub.webhooks.values()]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 200)
          .map((h) => {
            const last = hub.store.deliveriesOf(h.id, 1)[0];
            return {
              id: h.id, keyId: h.keyId, keyName: nameOf(h.keyId), mode: h.mode, host: host(h.url), events: h.events, status: h.status, disabledReason: h.disabledReason, createdAt: h.createdAt,
              lastDeliveredAt: iso(hub.store.lastDelivered(h.id)), lastState: last?.state || '', lastError: last?.last_error || '',
            };
          }),
        health: {
          ...hub.store.speed(Date.now() - DAY),
          deliveries24h: hub.store.deliveryCounts(Date.now() - DAY),
          readsToday: hub.store.readsToday(), readsPerDay: READS_PER_DAY, readsPerKeyPerDay: READS_PER_KEY_PER_DAY,
          days: Object.values(
            usage.reduce<Record<string, { day: string; requests: number; errors: number }>>((m, u) => {
              const x = (m[u.day] ||= { day: u.day, requests: 0, errors: 0 });
              x.requests += u.requests;
              x.errors += u.errors;
              return m;
            }, {})
          ),
        },
        failures: hub.store.failures(40).map((f) => ({ id: f.id, at: iso(f.at), key: nameOf(f.key_id), op: f.op, method: f.method, target: f.target, status: f.status, code: f.code, ip: f.ip })),
        failedDeliveries: hub.store.failedDeliveries(40).map((x) => ({
          id: x.id, webhookId: x.webhook_id, host: host(hub.webhooks.get(x.webhook_id)?.url || ''), canRetry: hub.webhooks.get(x.webhook_id)?.status === 'ACTIVE',
          eventId: x.event_id, type: x.event_type, attempts: x.attempts, status: x.last_status, error: x.last_error, at: iso(x.done_at),
        })),
      });
    } catch (err: any) {
      console.error('[api-hub] overview failed:', err?.message);
      res.status(500).json({ error: 'Could not load the API page.' });
    }
  });

  app.post('/api/admin/api-hub/keys', d.requireSuperAdmin, async (req, res) => {
    try {
      const b = req.body || {};
      const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const mode: ApiMode = b.mode === 'live' ? 'live' : 'test';
      const owner: ApiOwner = b.owner === 'SELLER' ? 'SELLER' : 'STORE';
      if (name.length < 3) return res.status(400).json({ error: 'Give the key a name, for example "n8n stock sync".' });
      const scopes = checkScopes(b.scopes, owner);
      if ('error' in scopes) return res.status(400).json({ error: scopes.error });
      let sellerId = '';
      let sellerName = '';
      if (owner === 'SELLER') {
        // A test key sees the sandbox's own made-up shop, never a real one
        const shop = mode === 'test' ? { id: 'sandbox-shop-1', name: 'Sandbox Home Store' } : d.shops().find((s) => s.id === String(b.sellerId || ''));
        if (!shop) return res.status(400).json({ error: 'Choose the shop this key belongs to.' });
        sellerId = shop.id;
        sellerName = shop.name;
      }
      const days = Math.floor(Number(b.days));
      if (!(days >= 1 && days <= 365)) return res.status(400).json({ error: 'A key works for 1 to 365 days.' });
      const ratePerMinute = Math.floor(Number(b.ratePerMinute) || 60);
      if (!(ratePerMinute >= 1 && ratePerMinute <= 600)) return res.status(400).json({ error: 'Between 1 and 600 requests per minute.' });
      const asked = (Array.isArray(b.ipAllow) ? b.ipAllow : []).map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 20);
      const ipAllow: string[] = asked.map(cleanIpRule);
      if (ipAllow.some((x) => !x)) return res.status(400).json({ error: 'An internet address is not right. Use for example 203.0.113.7 or 203.0.113.0/24.' });
      if ([...hub.keys.values()].filter((k) => !keyProblem({ ...k, ipAllow: [] }, '')).length >= MAX_ACTIVE_KEYS) return res.status(409).json({ error: `There are already ${MAX_ACTIVE_KEYS} working keys. Revoke one that is not used any more.` });

      const secret = newKeySecret(mode);
      const key: ApiKey = {
        id: secret.id, name, mode, owner, sellerId, sellerName, scopes: scopes.scopes, hash: secret.hash, last4: secret.last4, ratePerMinute, ipAllow,
        status: 'ACTIVE', createdAt: new Date().toISOString(), createdBy: who(req).name, expiresAt: new Date(Date.now() + days * DAY).toISOString(), incomingVersion: 0,
      };
      await hub.saveKey(key);
      d.audit(who(req), 'API_KEY_CREATED', `${mode} key "${name}" (${key.id})${owner === 'SELLER' ? ` of shop ${sellerName}` : ''}: ${scopes.scopes.join(', ')}; ${days} days`);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ id: key.id, key: secret.full, expiresAt: key.expiresAt });
    } catch (err: any) {
      console.error('[api-hub] key not made:', err?.message);
      res.status(503).json({ error: 'The key was not saved. Please try again.' });
    }
  });

  app.post('/api/admin/api-hub/keys/:id/revoke', d.requireSuperAdmin, async (req, res) => {
    const key = hub.keys.get(String(req.params.id));
    if (!key) return res.status(404).json({ error: 'Key not found.' });
    try {
      if (key.status === 'ACTIVE') {
        await hub.dropKey(key);
        d.audit(who(req), 'API_KEY_REVOKED', `${key.mode} key "${key.name}" (${key.id})`);
      }
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[api-hub] revoke failed:', err?.message);
      res.status(503).json({ error: 'The key has stopped, but the database did not answer: it is saved again every 30 seconds. Look here again in a few minutes, and do not restart the server before that.' });
    }
  });

  app.post('/api/admin/api-hub/keys/:id/incoming', d.requireSuperAdmin, async (req, res) => {
    const key = hub.keys.get(String(req.params.id));
    if (!key || keyProblem({ ...key, ipAllow: [] }, '')) return res.status(404).json({ error: 'This key does not work any more.' });
    try {
      const secret = await hub.newIncomingSecret(key);
      d.audit(who(req), 'API_INCOMING_SECRET', `New incoming webhook secret for "${key.name}" (${key.id})`);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ url: `${d.origin}/api/v1/incoming/${key.id}`, secret });
    } catch (err: any) {
      console.error('[api-hub] incoming secret failed:', err?.message);
      res.status(503).json({ error: 'Could not save. Please try again.' });
    }
  });

  app.post('/api/admin/api-hub/webhooks/:id/state', d.requireSuperAdmin, async (req, res) => {
    const h = hub.webhooks.get(String(req.params.id));
    if (!h) return res.status(404).json({ error: 'Webhook not found.' });
    const on = req.body?.on === true;
    const key = hub.keys.get(h.keyId);
    if (on && (!key || keyProblem({ ...key, ipAllow: [] }, ''))) return res.status(409).json({ error: 'The key of this webhook does not work any more.' });
    try {
      await hub.saveHook({ ...h, status: on ? 'ACTIVE' : 'DISABLED', disabledReason: on ? '' : 'Switched off by the store' });
      if (!on) hub.store.dropPending(h.id, 'The webhook was switched off');
      d.audit(who(req), on ? 'API_WEBHOOK_ON' : 'API_WEBHOOK_OFF', `Webhook ${h.id} to ${host(h.url)}`);
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[api-hub] webhook state failed:', err?.message);
      res.status(503).json({ error: 'Could not save. Please try again.' });
    }
  });

  app.post('/api/admin/api-hub/deliveries/:id/retry', d.requireSuperAdmin, async (req, res) => {
    const x = hub.store.delivery(String(req.params.id));
    if (!x) return res.status(404).json({ error: 'Not found.' });
    if (hub.webhooks.get(x.webhook_id)?.status !== 'ACTIVE') return res.status(409).json({ error: 'The webhook is switched off. Switch it on first.' });
    if (!hub.store.retryDelivery(x.id)) return res.status(409).json({ error: 'Only a failed delivery can be sent again.' });
    hub.sendNow();
    res.json({ ok: true });
  });
}

/** For Admin → Integrations (server/integrations.ts): one line on the API and one on its webhooks */
export function apiHubHealth(hub: ApiHub | null) {
  if (!hub) return { ok: false, api: 'The API did not start (see the server log)', hooks: '', hooksOk: true, lastSync: '', used: false, hookCount: 0 };
  const active = [...hub.keys.values()].filter((k) => !keyProblem({ ...k, ipAllow: [] }, ''));
  const s = hub.store.speed(Date.now() - DAY);
  const usage = hub.store.usage(7).filter((u) => hub.keys.get(u.key_id)?.mode === 'live');
  const live = [...hub.webhooks.values()].filter((h) => h.mode === 'live');
  // Switched off by itself (not by the owner, and not because its key was revoked)
  const broken = live.filter((h) => h.status === 'DISABLED' && /^Nothing was delivered/.test(h.disabledReason));
  const d24 = hub.store.deliveryCounts(Date.now() - DAY);
  const lastAt = Math.max(0, ...usage.map((u) => u.last_at));
  return {
    ok: hub.ready(),
    used: usage.some((u) => u.requests > 0),
    api: `${active.filter((k) => k.mode === 'live').length} live and ${active.filter((k) => k.mode === 'test').length} test key(s); last 24 hours: ${s.requests} request(s), half of them within ${s.p50} ms`,
    lastSync: lastAt ? new Date(lastAt).toISOString() : '',
    hookCount: live.filter((h) => h.status === 'ACTIVE').length,
    hooksOk: !broken.length,
    hooks: `${live.filter((h) => h.status === 'ACTIVE').length} live webhook(s); last 24 hours: ${d24.DELIVERED || 0} delivered, ${d24.PENDING || 0} waiting, ${d24.FAILED || 0} failed${broken.length ? `; ${broken.length} switched off because the receiver did not answer` : ''}`,
  };
}
