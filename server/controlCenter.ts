// Admin → Control: the owner's one place for every function of the four programs (list: server/controlCatalog.ts).
//
//   control_center/switches   { off, shops, staff, history }   written only here, only by the owner (super admin)
//
// A switch is real: the server refuses the function (guard below, requireSeller, requireAdmin), the pages only hide it.
// The AI Marketing app asks for its part with its signed key (server/marketingInternal.ts) and keeps the last answer.
// Browsers cannot read or write the document (firestore.rules refuses everything that is not listed).
import type express from 'express';
import { ADMIN_TABS, ROLE_LABELS, tabsForRole, type AdminTab } from '../src/services/adminRoles';
import { ALWAYS_ON, ELSEWHERE, FUNCTIONS, functionById, type Fn } from './controlCatalog';
import { SWITCHED_OFF, cleanSwitches, closedSections, fnOn, offText, switches, useSwitches, type Switches } from './functionSwitches';

type Handler = (req: express.Request, res: express.Response, next: express.NextFunction) => any;

interface Deps {
  adminDb: FirebaseFirestore.Firestore;
  requireSuperAdmin: Handler;
  audit: (who: { uid: string; name: string }, action: string, details: string) => void;
  settings: () => any;
  requireAuth: Handler;
  /** The team role of the person who asks ('' for customers) */
  roleOf: (req: express.Request) => Promise<string>;
  /** When the AI Marketing app last asked for its switches (0 = not since the start) */
  marketingAskedAt: () => number;
}
type Step = { at: string; by: string; text: string };
const HISTORY = 60;

const asPattern = (path: string) => new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[A-Za-z]+/g, '[^/]+')}/?$`, 'i');
const RULES = FUNCTIONS.flatMap((f) => (f.routes || []).map(([method, path]) => ({ fn: f, method, re: asPattern(path) })));

/** The function a request belongs to (the way Express matches: any letter case, one slash at the end is fine) */
export function functionOf(method: string, path: string, body?: any): Fn | null {
  const m = method.toUpperCase() === 'HEAD' ? 'GET' : method.toUpperCase();
  // The same route saves a new product and a changed one
  if (m === 'POST' && /^\/api\/seller\/products\/?$/i.test(path)) return functionById(String(body?.id ?? '').trim() ? 'seller.editProducts' : 'seller.addProducts')!;
  return RULES.find((r) => r.method === m && r.re.test(path))?.fn || null;
}
// (the path as Express reads it: a request may also carry the whole address)
const pathOf = (req: express.Request) => `${req.baseUrl || ''}${req.path}`;
export const refuse = (res: express.Response, id: string) => res.status(403).json({ error: offText(id), code: SWITCHED_OFF, function: id });

/** In front of all routes: functions of customers. (A shop's functions are decided in sellerGuard, where the shop is known.) */
export const customerGuard: Handler = (req, res, next) => {
  const f = functionOf(req.method, pathOf(req));
  if (!f || f.shops || fnOn(f.id)) return next();
  // Lists for the page: empty instead of an error
  if (req.method === 'GET' || req.method === 'HEAD') return res.json({ success: true, sellers: [], products: [], list: [], code: SWITCHED_OFF });
  refuse(res, f.id);
};

// Other ways to the same change of a product: the assistant, prices of the supplier, texts and videos by AI
const ALSO_CHANGES = new Set(['ai/apply', 'ai/supplier-prices/apply', 'coach/rewrite-all', 'coach/fix-brands', 'coach/autofix', 'coach/video-save', 'products/*/flash']);
const alsoChangesProducts = (path: string) => {
  const parts = path.toLowerCase().split('/').slice(1); // "/api/seller/..." (the way Express matches, see functionOf)
  if (parts[parts.length - 1] === '') parts.pop();
  if (parts[0] !== 'api' || parts[1] !== 'seller') return false;
  const rest = parts.slice(2);
  if (rest[0] === 'products' && rest[1]) rest[1] = '*';
  return ALSO_CHANGES.has(rest.join('/'));
};

/** The function this shop may not use now, or '' */
export function closedForShop(req: express.Request, shopId: string, helper = false): string {
  if (helper && !fnOn('seller.helpers', shopId)) return 'seller.helpers';
  const f = functionOf(req.method, pathOf(req), req.body);
  if (f?.shops && !fnOn(f.id, shopId)) return f.id;
  return req.method === 'POST' && alsoChangesProducts(pathOf(req)) && !fnOn('seller.editProducts', shopId) ? 'seller.editProducts' : '';
}

export function registerControlCenter(app: express.Express, d: Deps) {
  const doc = () => d.adminDb.collection('control_center').doc('switches');
  const who = (req: express.Request) => ({ uid: String((req as any).user?.uid || ''), name: String((req as any).user?.email || 'Admin') });
  let history: Step[] = [];
  let shops: { at: number; list: { id: string; name: string }[] } = { at: 0, list: [] };
  /** The shops for the list on the page (one look in the database in ten minutes, only when the owner opens Control) */
  const loadShops = async () => {
    if (Date.now() - shops.at < 10 * 60_000) return;
    try {
      const snap = await d.adminDb.collection('sellers').where('status', '==', 'APPROVED').select('shopName').limit(500).get();
      shops = { at: Date.now(), list: snap.docs.map((s) => ({ id: s.id, name: String(s.data().shopName || s.id).slice(0, 80) })).sort((a, b) => a.name.localeCompare(b.name)) };
    } catch (err: any) {
      console.warn('[control] shops not read:', err?.message);
    }
  };

  // The copy on the disk already works; the document may be newer
  const start = doc()
    .get()
    .then((s) => {
      if (!s.exists) return;
      history = Array.isArray(s.data()?.history) ? s.data()!.history : [];
      useSwitches(s.data());
    })
    .catch((err) => console.warn('[control] switches not read, the copy on the disk stays in use:', err?.message));

  let turn: Promise<unknown> = Promise.resolve();
  /** One change after the other; it counts only when it is saved */
  const change = (req: express.Request, res: express.Response, make: (now: Switches) => string) => {
    const mine = turn.then(async () => {
      await start;
      const next = switches();
      const text = make(next);
      if (!text) return res.json({ success: true, ...view() });
      const clean = cleanSwitches(next);
      const step: Step = { at: new Date().toISOString(), by: who(req).name, text };
      const steps = [step, ...history].slice(0, HISTORY);
      try {
        await doc().set({ ...clean, history: steps, updatedAt: step.at });
      } catch (err: any) {
        console.error('[control] not saved:', err?.message);
        return res.status(503).json({ error: 'It was not saved because the database did not answer. Nothing was changed. Please try again.' });
      }
      history = steps;
      useSwitches(clean);
      d.audit(who(req), 'CONTROL', text);
      res.json({ success: true, ...view() });
    });
    turn = mine.catch((err) => console.error('[control] failed:', err));
    return mine.catch(() => !res.headersSent && res.status(500).json({ error: 'Something went wrong. Nothing was changed.' }));
  };

  const view = () => {
    const s = d.settings() || {};
    const now = switches();
    const list = [...shops.list];
    // A shop that has own switches but is not approved any more stays visible
    for (const id of Object.keys(now.shops)) if (!list.some((x) => x.id === id)) list.push({ id, name: `Shop ${id.slice(0, 8)}…` });
    return {
      functions: FUNCTIONS.map(({ id, program, name, off, careful, shops: perShop }) => ({ id, program, name, off, careful: Boolean(careful), perShop: Boolean(perShop), on: fnOn(id) })),
      elsewhere: ELSEWHERE.map(({ state, ...e }) => ({ ...e, on: state(s) })),
      alwaysOn: ALWAYS_ON,
      shops: list,
      perShop: now.shops,
      roles: Object.keys(ROLE_LABELS)
        .filter((r) => r !== 'SUPER_ADMIN')
        .map((id) => ({ id, name: ROLE_LABELS[id], sections: tabsForRole(id), closed: closedSections(id) })),
      history,
      marketingAskedAt: d.marketingAskedAt() ? new Date(d.marketingAskedAt()).toISOString() : '',
    };
  };

  // Sections of Admin that the owner closed for the role of the person who is signed in (the menu hides them)
  app.get('/api/me/closed-sections', d.requireAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, closed: closedSections(await d.roleOf(req).catch(() => '')) });
  });

  app.get('/api/admin/control', d.requireSuperAdmin, async (_req, res) => {
    await Promise.all([start, loadShops()]);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, ...view() });
  });

  // One function for everyone, or for one shop (state: on, off, or "same" as everyone)
  app.post('/api/admin/control/switch', d.requireSuperAdmin, async (req, res) => {
    const f = functionById(String(req.body?.id || ''));
    const state = String(req.body?.state || '');
    const shopId = String(req.body?.shopId || '');
    if (!f || !['on', 'off', 'same'].includes(state)) return res.status(400).json({ error: 'Unknown function.' });
    if (shopId && !f.shops) return res.status(400).json({ error: 'This function is the same for all shops.' });
    if (!shopId && state === 'same') return res.status(400).json({ error: 'Choose on or off.' });
    if (shopId) await loadShops();
    const shop = shopId ? shops.list.find((x) => x.id === shopId) || (Object.hasOwn(switches().shops, shopId) ? { id: shopId, name: shopId } : null) : null;
    if (shopId && !shop) return res.status(404).json({ error: 'This shop was not found.' });
    if (state === 'off' && f.careful && String(req.body?.confirm || '').trim() !== 'OFF') {
      return res.status(409).json({ needsConfirm: true, error: `${f.off} Type OFF to switch it off.` });
    }
    return change(req, res, (now) => {
      if (!shop) {
        if (fnOn(f.id) === (state === 'on')) return '';
        now.off = state === 'on' ? now.off.filter((x) => x !== f.id) : [...now.off, f.id];
        return `${f.name} (${f.program}): switched ${state}`;
      }
      const cur = Object.hasOwn(now.shops, shop.id) ? now.shops[shop.id] : { off: [], on: [] };
      const without = (list: string[]) => list.filter((x) => x !== f.id);
      now.shops[shop.id] = { off: [...without(cur.off), ...(state === 'off' ? [f.id] : [])], on: [...without(cur.on), ...(state === 'on' ? [f.id] : [])] };
      return `${f.name}, only for the shop ${shop.name}: ${state === 'same' ? 'same as all shops' : `switched ${state}`}`;
    });
  });

  // Everything on again (for everyone, all shops and the team)
  app.post('/api/admin/control/all-on', d.requireSuperAdmin, (req, res) => {
    if (String(req.body?.confirm || '').trim() !== 'ON') return res.status(409).json({ needsConfirm: true, error: 'Every function, every shop and every team section is switched on again. Type ON.' });
    return change(req, res, (now) => {
      if (!now.off.length && !Object.keys(now.shops).length && !Object.keys(now.staff).length) return '';
      Object.assign(now, { off: [], shops: {}, staff: {} });
      return 'Everything switched on again';
    });
  });

  // A section of Admin for one team role
  app.post('/api/admin/control/staff', d.requireSuperAdmin, (req, res) => {
    const role = String(req.body?.role || '').toUpperCase();
    const tab = String(req.body?.section || '') as AdminTab;
    const open = req.body?.open === true;
    if (role === 'SUPER_ADMIN' || !Object.hasOwn(ROLE_LABELS, role) || !ADMIN_TABS.includes(tab) || !tabsForRole(role).includes(tab)) {
      return res.status(400).json({ error: 'This role does not have this section.' });
    }
    return change(req, res, (now) => {
      const closed = now.staff[role] || [];
      if (closed.includes(tab) === !open) return '';
      now.staff[role] = open ? closed.filter((t) => t !== tab) : [...closed, tab];
      return `Team role ${ROLE_LABELS[role]}: section ${tab.replace(/_/g, ' ').toLowerCase()} ${open ? 'opened' : 'closed'}`;
    });
  });
}
