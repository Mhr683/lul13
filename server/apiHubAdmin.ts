// Admin → Integrations → API: keys, webhooks and monitoring of the public API (server/apiHub.ts).
//   GET  /api/admin/api-hub                        everything the page shows (owner / admins)
//   POST /api/admin/api-hub/keys                   make a key: the secret is in this answer only (owner)
//   POST /api/admin/api-hub/keys/:id/revoke        the key and its webhooks stop at once (owner)
//   POST /api/admin/api-hub/keys/:id/incoming      address for incoming webhooks, with a new secret (owner)
//   POST /api/admin/api-hub/webhooks/:id/state     switch a webhook on / off (owner)
//   POST /api/admin/api-hub/webhooks/:id/test      send a made-up event to it (owner)
//   POST /api/admin/api-hub/webhooks/:id/missed    send what it missed while it was off (owner)
//   POST /api/admin/api-hub/deliveries/:id/retry   send a failed event again (owner)
// No answer holds a key or a secret except the one that makes it; the hash of a key never leaves.
import type express from 'express';
import { OFF_BY_STORE, type ApiHub } from './apiHub';
import { checkScopes, cleanIpRule, keyLives, keyProblem, newKeySecret, SCOPES, type ApiKey, type ApiMode, type ApiOwner } from './apiKeys';
import { EVENT_TYPES } from './apiSpec';
import { API_PLATFORMS, platformById, platformOfKey, type PlatformStatus } from '../src/data/integrationCatalog';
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
            state: keyProblem({ ...k, ipAllow: [] }, '') || 'ACTIVE', incoming: k.incomingVersion > 0, platform: platformById(platformOfKey(k.platform, k.name))?.name || '', ...of(k.id),
          })),
        // Only the host: the path of a Zapier or Make address works like a password
        webhooks: [...hub.webhooks.values()]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 200)
          .map((h) => {
            const last = hub.store.deliveriesOf(h.id, 1)[0];
            return {
              id: h.id, keyId: h.keyId, keyName: nameOf(h.keyId), mode: h.mode, host: host(h.url), events: h.events, status: h.status, disabledReason: h.disabledReason, createdAt: h.createdAt,
              lastDeliveredAt: iso(hub.store.lastDelivered(h.id)), lastState: last?.state || '', lastError: last?.last_error || '', missed: hub.missedCount(h),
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
      if ([...hub.keys.values()].filter(keyLives).length >= MAX_ACTIVE_KEYS) return res.status(409).json({ error: `There are already ${MAX_ACTIVE_KEYS} working keys. Revoke one that is not used any more.` });

      const secret = newKeySecret(mode);
      const key: ApiKey = {
        id: secret.id, name, mode, owner, sellerId, sellerName, scopes: scopes.scopes, hash: secret.hash, last4: secret.last4, ratePerMinute, ipAllow,
        status: 'ACTIVE', createdAt: new Date().toISOString(), createdBy: who(req).name, expiresAt: new Date(Date.now() + days * DAY).toISOString(), incomingVersion: 0,
        platform: API_PLATFORMS.includes(String(b.platform)) ? String(b.platform) : '', paused: false,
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
    if (!key || keyProblem({ ...key, ipAllow: [] }, '')) return res.status(404).json({ error: key?.paused ? 'This program is switched off. Switch it on first.' : 'This key does not work any more.' });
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
    if (on && (!key || keyProblem({ ...key, ipAllow: [] }, ''))) return res.status(409).json({ error: key?.paused ? 'This program is switched off. Switch it on in "All platforms".' : 'The key of this webhook does not work any more.' });
    try {
      await hub.saveHook({ ...h, status: on ? 'ACTIVE' : 'DISABLED', disabledReason: on ? '' : OFF_BY_STORE });
      if (!on) hub.store.dropPending(h.id, 'The webhook was switched off');
      d.audit(who(req), on ? 'API_WEBHOOK_ON' : 'API_WEBHOOK_OFF', `Webhook ${h.id} to ${host(h.url)}`);
      res.json({ ok: true });
    } catch (err: any) {
      console.error('[api-hub] webhook state failed:', err?.message);
      res.status(503).json({ error: 'Could not save. Please try again.' });
    }
  });

  app.post('/api/admin/api-hub/webhooks/:id/test', d.requireSuperAdmin, async (req, res) => {
    const h = hub.webhooks.get(String(req.params.id));
    if (!h) return res.status(404).json({ error: 'Webhook not found.' });
    if (h.status !== 'ACTIVE') return res.status(409).json({ error: 'The webhook is switched off. Switch it on first.' });
    const r = await hub.testHook(h);
    res.json({ ok: r.ok, message: r.ok ? `${host(h.url)} took the test event (HTTP ${r.status}).` : `${host(h.url)} did not take the test event: ${r.error}` });
  });

  app.post('/api/admin/api-hub/webhooks/:id/missed', d.requireSuperAdmin, async (req, res) => {
    const h = hub.webhooks.get(String(req.params.id));
    if (!h) return res.status(404).json({ error: 'Webhook not found.' });
    const key = hub.keys.get(h.keyId);
    if (h.status !== 'ACTIVE' || !key || keyProblem({ ...key, ipAllow: [] }, '')) return res.status(409).json({ error: 'The webhook is switched off. Switch it on first.' });
    const n = hub.sendMissed(h);
    if (n) d.audit(who(req), 'API_MISSED_SENT', `${n} event(s) to webhook ${h.id} (${host(h.url)})`);
    res.json({ ok: true, sent: n });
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

// What a refused request means, for the error log of a platform
const CODE_HELP: Record<string, string> = {
  KEY_PAUSED: 'it asked while it was switched off', SCOPE_MISSING: 'its key is not allowed to do this', RATE_LIMITED: 'too many requests in a minute', IP_NOT_ALLOWED: 'it came from an internet address that is not on the list',
  NOT_FOUND: 'it asked for something that does not exist', NOT_POSSIBLE: 'the order cannot make this step', DATABASE_UNAVAILABLE: 'the database did not answer; it can ask again',
};
export interface ApiPlatformState {
  status: PlatformStatus;
  detail: string;
  account: string;
  okAt: string;
  lastSync: string;
  usage: string;
  ownerAction: string;
  /** Has a working key, so the switch does something */
  canSwitch: boolean;
  on: boolean;
  hadKey: boolean;
  hooks: number;
  missed: number;
  log: { at: string; text: string }[];
}
/** The keys of one program, newest first */
export const keysOfPlatform = (hub: ApiHub, id: string) => [...hub.keys.values()].filter((k) => platformOfKey(k.platform, k.name) === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** For Admin → Integrations: each program that works with the store through a key, from its real keys, requests and deliveries */
export function apiPlatformStates(hub: ApiHub): Record<string, ApiPlatformState> {
  const usage = hub.store.usage(90);
  const iso = (ms: number) => (ms > 0 ? new Date(ms).toISOString() : '');
  const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const host = (url: string) => (URL.canParse(url) ? new URL(url).hostname : '');
  const failed = hub.store.failedDeliveries(200);
  const week = new Date(Date.now() - 6 * DAY).toISOString().slice(0, 10);
  return Object.fromEntries(
    API_PLATFORMS.map((id): [string, ApiPlatformState] => {
      const all = keysOfPlatform(hub, id);
      const ids = new Set(all.map((k) => k.id));
      const working = all.filter(keyLives);
      const live = working.filter((k) => k.mode === 'live');
      const test = working.filter((k) => k.mode === 'test');
      const hooks = [...hub.webhooks.values()].filter((h) => working.some((k) => k.id === h.keyId));
      const liveHooks = hooks.filter((h) => h.mode === 'live');
      const used = (mode: ApiMode) => Math.max(0, ...usage.filter((u) => hub.keys.get(u.key_id)?.mode === mode && ids.has(u.key_id) && u.requests > u.errors).map((u) => u.last_at));
      const delivered = Math.max(0, ...liveHooks.map((h) => hub.store.lastDelivered(h.id)));
      const broken = liveHooks.filter((h) => h.status === 'DISABLED' && h.disabledReason !== OFF_BY_STORE);
      const stopped = (list: ApiKey[], of: typeof hooks) => list.length > 0 && (list.every((k) => k.paused) || (of.length > 0 && of.every((h) => h.status === 'DISABLED') && of.some((h) => h.disabledReason === OFF_BY_STORE)));
      const main = live.length ? live : test;
      const off = stopped(main, hooks.filter((h) => main.some((k) => k.id === h.keyId)));
      const okLive = Math.max(used('live'), delivered);
      const okTest = used('test');
      const proof = platformById(id)?.tested || '';
      const soon = live.find((k) => Date.parse(k.expiresAt) - Date.now() < 14 * DAY);
      const ended = !live.length && all.find((k) => k.mode === 'live' && k.status === 'ACTIVE');
      const weekUse = usage.filter((u) => ids.has(u.key_id) && u.day >= week);

      let status: PlatformStatus = 'OFF';
      let detail = 'Not connected: no key has been made for it yet.';
      if (off) [status, detail] = ['SWITCHED_OFF', `Switched off by the owner: no event is sent${main.every((k) => k.paused) ? ' and its key is refused' : ''}. The key and ${hooks.length} webhook(s) are kept.`];
      else if (broken.length) [status, detail] = ['ERROR', `${host(broken[0].url)}: ${broken[0].disabledReason}`];
      else if (live.length) [status, detail] = okLive ? ['LIVE', `Works on the real store with ${live.length} key(s) and ${liveHooks.filter((h) => h.status === 'ACTIVE').length} webhook(s).`] : ['CONNECTED', 'A live key is made, but the program has not used it yet.'];
      else if (test.length) [status, detail] = ['SANDBOX', okTest ? 'Works with a test key on made-up orders and products only.' : 'A test key is made, but the program has not used it yet.'];
      else if (okTest) [status, detail] = ['SANDBOX', 'Tested from end to end with made-up orders. The test key is stopped and there is no live key, so nothing runs now.'];
      else if (proof) [status, detail] = ['SANDBOX', `Tested: ${proof} There is no key on this store now, so nothing runs.`];

      const log = [
        ...hub.store.failuresOf([...ids], 8).map((f) => ({ at: iso(f.at), text: `${f.op}: ${f.status} ${f.code}${CODE_HELP[f.code] ? ` (${CODE_HELP[f.code]})` : ''}` })),
        ...failed.filter((x) => hooks.some((h) => h.id === x.webhook_id)).slice(0, 8).map((x) => ({ at: iso(x.done_at), text: `${x.event_type} not delivered after ${x.attempts} ${x.attempts === 1 ? 'try' : 'tries'}: ${x.last_error}` })),
      ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
      return [id, {
        status, detail, log, hooks: hooks.length, canSwitch: working.length > 0, on: working.length > 0 && !off, hadKey: all.length > 0,
        account: main.length ? `Key "${main[0].name}" (…${main[0].last4}), until ${day(main[0].expiresAt)}${hooks.length ? `; events to ${[...new Set(hooks.map((h) => host(h.url)))].join(', ')}` : ''}` : '',
        okAt: iso(live.length ? okLive : okTest),
        lastSync: iso(delivered),
        usage: weekUse.length ? `Last 7 days: ${weekUse.reduce((s, u) => s + u.requests, 0)} requests, ${weekUse.reduce((s, u) => s + u.errors, 0)} refused or failed` : '',
        ownerAction: ended ? `The live key ended on ${day(ended.expiresAt)}: press "Reconnect" and enter the new key there.` : soon ? `The key ends on ${day(soon.expiresAt)}: make a new one before that.` : '',
        missed: hooks.reduce((s, h) => s + hub.missedCount(h), 0),
      }];
    })
  );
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
