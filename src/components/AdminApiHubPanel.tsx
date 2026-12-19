import React, { useCallback, useEffect, useState } from 'react';
import { Ban, BookOpen, Copy, KeyRound, PlugZap, Plus, Power, RefreshCw, RotateCcw, Send, Webhook } from 'lucide-react';
import { HelpDot } from './HelpDot';
import { PLATFORMS, platformById } from '../data/integrationCatalog';

// Admin → Integrations → API: keys for outside systems (Zapier, Make, n8n, an ERP...), their webhooks and
// how the API is doing (server/apiHubAdmin.ts). A new key or secret is shown once, right after it is made,
// and kept only in this page's memory.

type Scope = { id: string; label: string; seller: boolean; sellerOnly: boolean; sensitive: boolean };
type Key = {
  id: string; name: string; mode: 'live' | 'test'; owner: 'STORE' | 'SELLER'; sellerName: string; scopes: string[]; last4: string; ratePerMinute: number; ipAllow: string[];
  createdAt: string; createdBy: string; expiresAt: string; state: 'ACTIVE' | 'PAUSED' | 'REVOKED' | 'EXPIRED'; platform: string; incoming: boolean; requests7d: number; errors7d: number; lastUsedAt: string;
};
type Hook = { id: string; keyName: string; mode: string; host: string; events: string[]; status: 'ACTIVE' | 'DISABLED'; disabledReason: string; lastDeliveredAt: string; lastState: string; lastError: string; missed: number };
type Data = {
  ready: boolean;
  canChange: boolean;
  base: string;
  scopes: Scope[];
  shops: { id: string; name: string }[];
  keys: Key[];
  webhooks: Hook[];
  health: { requests: number; p50: number; p95: number; deliveries24h: Record<string, number>; readsToday: number; readsPerDay: number };
  failures: { id: string; at: string; key: string; op: string; method: string; target: string; status: number; code: string }[];
  failedDeliveries: { id: string; host: string; canRetry: boolean; type: string; attempts: number; status: number; error: string; at: string }[];
};
type Call = <T = any>(path: string, body?: unknown) => Promise<T>;

const when = (iso?: string) => {
  const d = new Date(iso || '');
  return Number.isNaN(d.getTime()) ? 'never' : d.toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' });
};
const btn = 'px-3 py-2 min-h-[40px] border border-black/20 bg-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const btnDark = 'px-3 py-2 min-h-[40px] border border-[#141413] bg-[#141413] text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const field = 'w-full min-w-0 border border-black/20 bg-white px-3 py-2 min-h-[40px] text-base sm:text-sm';
const box = 'bg-white border border-black/10 rounded-lg';
const tag = 'inline-block px-1.5 py-0.5 text-[10px] font-bold rounded-sm';

const NewKeyForm: React.FC<{ data: Data; busy: boolean; connectFor: string; onMake: (body: unknown) => void; onClose: () => void }> = ({ data, busy, connectFor, onMake, onClose }) => {
  const [platform, setPlatform] = useState(connectFor || 'other');
  const [name, setName] = useState(connectFor && connectFor !== 'other' ? `${platformById(connectFor)?.name} ${new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`.slice(0, 60) : '');
  const [mode, setMode] = useState<'test' | 'live'>('test');
  const [owner, setOwner] = useState<'STORE' | 'SELLER'>('STORE');
  const [sellerId, setSellerId] = useState('');
  const [scopes, setScopes] = useState<string[]>([]);
  const [days, setDays] = useState('90');
  const [rate, setRate] = useState('60');
  const [ips, setIps] = useState('');
  const offered = data.scopes.filter((s) => (owner === 'SELLER' ? s.seller : !s.sellerOnly));
  const chosen = scopes.filter((s) => offered.some((o) => o.id === s));
  const toggle = (id: string) => setScopes((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <form
      className={`${box} p-3 space-y-3`}
      onSubmit={(e) => {
        e.preventDefault();
        onMake({ platform, name, mode, owner, sellerId, scopes: chosen, days: Number(days), ratePerMinute: Number(rate), ipAllow: ips.split(/[\s,]+/).filter(Boolean) });
      }}
    >
      <h5 className="font-bold">New key</h5>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="space-y-1 block min-w-0">
          <span className="font-semibold">For which program</span>
          <select className={field} value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {PLATFORMS.filter((p) => p.switch === 'api').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 block min-w-0">
          <span className="font-semibold">Name</span>
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="n8n stock sync" maxLength={60} required />
        </label>
        <label className="space-y-1 block min-w-0">
          <span className="font-semibold">Works on</span>
          <select className={field} value={mode} onChange={(e) => setMode(e.target.value as 'test' | 'live')}>
            <option value="test">Test data only (sandbox)</option>
            <option value="live">The real store (live)</option>
          </select>
        </label>
        <label className="space-y-1 block min-w-0">
          <span className="font-semibold">Belongs to</span>
          <select className={field} value={owner} onChange={(e) => setOwner(e.target.value as 'STORE' | 'SELLER')}>
            <option value="STORE">The whole store</option>
            <option value="SELLER">One shop</option>
          </select>
        </label>
        {owner === 'SELLER' && mode === 'live' && (
          <label className="space-y-1 block min-w-0">
            <span className="font-semibold">Shop</span>
            <select className={field} value={sellerId} onChange={(e) => setSellerId(e.target.value)} required>
              <option value="">Choose…</option>
              {data.shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="space-y-1 block min-w-0">
          <span className="font-semibold">Stops working after</span>
          <select className={field} value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="30">30 days</option>
            <option value="90">90 days</option>
            <option value="180">180 days</option>
            <option value="365">365 days</option>
          </select>
        </label>
        <label className="space-y-1 block min-w-0">
          <span className="font-semibold">Requests per minute</span>
          <input className={field} type="number" min={1} max={600} value={rate} onChange={(e) => setRate(e.target.value)} required />
        </label>
        <label className="space-y-1 block min-w-0 sm:col-span-2">
          <span className="font-semibold">Only from these internet addresses (optional)</span>
          <input className={field} value={ips} onChange={(e) => setIps(e.target.value)} placeholder="203.0.113.7, 203.0.113.0/24" />
        </label>
      </div>
      <fieldset className="space-y-1">
        <legend className="font-semibold mb-1">What it may do (choose only what is needed)</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {offered.map((s) => (
            <label key={s.id} className="flex items-start gap-2 p-2 min-h-[40px] border border-black/10 cursor-pointer">
              <input type="checkbox" className="mt-0.5 w-4 h-4 shrink-0" checked={chosen.includes(s.id)} onChange={() => toggle(s.id)} />
              <span className="min-w-0">
                {s.label} <code className="text-[10px] text-[#575653] break-all">{s.id}</code>
                {s.sensitive && <span className={`${tag} ml-1 bg-orange-100 text-orange-900`}>CAREFUL</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {mode === 'live' && <p className="p-2 bg-orange-50 border border-orange-200 text-orange-900">A live key works on real products and orders. Give it only to a system you trust, and revoke it when it is no longer used.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={btnDark} disabled={busy || !chosen.length}>
          <KeyRound className="w-3.5 h-3.5" /> {busy ? 'Making…' : 'Make the key'}
        </button>
        <button type="button" className={btn} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
};

/** A key or secret that can be seen only now */
const ShownOnce: React.FC<{ title: string; rows: { label: string; value: string }[]; onClose: () => void }> = ({ title, rows, onClose }) => {
  const [copied, setCopied] = useState('');
  return (
    <div className="border-2 border-emerald-600 bg-emerald-50 rounded-lg p-3 space-y-2" role="status">
      <p className="font-bold">{title}</p>
      <p>Copy it now and keep it in the other system. It cannot be shown again.</p>
      {rows.map((r) => (
        <div key={r.label} className="flex flex-col sm:flex-row sm:items-center gap-2">
          <span className="font-semibold sm:w-20 shrink-0">{r.label}</span>
          <code className="flex-1 min-w-0 break-all bg-white border border-black/10 p-2">{r.value}</code>
          <button
            type="button"
            className={btn}
            onClick={() =>
              navigator.clipboard
                .writeText(r.value)
                .then(() => setCopied(r.label))
                .catch(() => setCopied(''))
            }
          >
            <Copy className="w-3.5 h-3.5" /> {copied === r.label ? 'Copied' : 'Copy'}
          </button>
        </div>
      ))}
      <button type="button" className={btnDark} onClick={onClose}>
        I have saved it
      </button>
    </div>
  );
};

/** `connectFor`: opened with "Connect" on a platform: the form for its key is open at once */
export const AdminApiHubPanel: React.FC<{ api: Call; connectFor?: string }> = ({ api, connectFor = '' }) => {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [good, setGood] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(Boolean(connectFor));
  const [once, setOnce] = useState<{ title: string; rows: { label: string; value: string }[] } | null>(null);
  const [confirm, setConfirm] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api<Data>('/api/admin/api-hub'));
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  }, [api]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (go: () => Promise<any>) => {
    setBusy(true);
    setNote('');
    setGood('');
    try {
      const r = await go();
      await load();
      if (r?.message) (r.ok ? setGood : setNote)(r.message);
    } catch (e: any) {
      setNote(e.message);
    } finally {
      setBusy(false);
      setConfirm('');
    }
  };
  const makeKey = (body: unknown) =>
    act(async () => {
      const r = await api<{ id: string; key: string }>('/api/admin/api-hub/keys', body);
      setOnce({ title: 'The new key', rows: [{ label: 'Key', value: r.key }] });
      setForm(false);
    });
  const incoming = (k: Key) =>
    act(async () => {
      const r = await api<{ url: string; secret: string }>(`/api/admin/api-hub/keys/${k.id}/incoming`, {});
      setOnce({ title: `Incoming webhook of "${k.name}"`, rows: [{ label: 'Address', value: r.url }, { label: 'Secret', value: r.secret }] });
    });
  /** The first press asks, the second does it (no browser pop-up) */
  const sure = (id: string, go: () => Promise<any>) => (confirm === id ? act(go) : setConfirm(id));

  if (error) return <p className="p-3 bg-rose-50 border border-rose-200 text-rose-900">{error}</p>;
  if (!data) return <p className="text-[#575653]">Loading…</p>;
  const docs = `${data.base}/docs`;
  const h = data.health;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-bold text-sm flex items-center gap-2">
          API for other systems <HelpDot id="admin.integrations.api" />
        </h4>
        <div className="flex flex-wrap gap-2">
          <a className={btn} href={docs} target="_blank" rel="noreferrer">
            <BookOpen className="w-3.5 h-3.5" /> Documentation
          </a>
          <button type="button" className={btn} onClick={load} disabled={busy}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          {data.canChange && (
            <button type="button" className={btnDark} onClick={() => setForm(true)} disabled={form || !data.ready}>
              <Plus className="w-3.5 h-3.5" /> New key
            </button>
          )}
        </div>
      </div>
      <p className="text-[#575653]">
        Zapier, Make, n8n, an ERP or another program can work with the store through <code className="break-all">{data.base}</code>. Start with a test key: it sees made-up data only. AI agents (MCP) use <code className="break-all">{data.base}/mcp</code>.
      </p>
      {!data.canChange && <p className="p-3 bg-sky-50 border border-sky-200 text-sky-900">You can look here. Only the store owner can make or stop keys.</p>}
      {!data.ready && <p className="p-3 bg-amber-50 border border-amber-200 text-amber-900">The list of keys is still loading. Press Refresh in a moment.</p>}
      {note && <p className="p-3 bg-rose-50 border border-rose-200 text-rose-900">{note}</p>}
      {good && <p role="status" className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-900">{good}</p>}
      {once && <ShownOnce title={once.title} rows={once.rows} onClose={() => setOnce(null)} />}
      {form && data.canChange && <NewKeyForm data={data} busy={busy} connectFor={connectFor} onMake={makeKey} onClose={() => setForm(false)} />}

      <div className="grid gap-2 grid-cols-2 lg:grid-cols-4">
        {[
          ['Requests, last 24 hours', String(h.requests)],
          ['Answer time (half / 95%)', h.requests ? `${h.p50} / ${h.p95} ms` : 'none yet'],
          ['Events delivered, last 24 hours', `${h.deliveries24h.DELIVERED || 0}${h.deliveries24h.FAILED ? `, ${h.deliveries24h.FAILED} failed` : ''}`],
          ['Database reads today', `${h.readsToday} of ${h.readsPerDay}`],
        ].map(([label, value]) => (
          <div key={label} className={`${box} p-3 min-w-0`}>
            <div className="text-[#575653]">{label}</div>
            <div className="font-bold text-sm break-words">{value}</div>
          </div>
        ))}
      </div>

      <section className={`${box} overflow-hidden`}>
        <h5 className="px-3 py-2 font-bold bg-[#F5F3EE] border-b border-black/10">Keys</h5>
        {!data.keys.length && <p className="p-3 text-[#575653]">No key yet.</p>}
        <ul className="divide-y divide-black/5">
          {data.keys.map((k) => (
            <li key={k.id} className="px-3 py-3 flex flex-col lg:flex-row lg:items-start gap-2">
              <div className="flex-1 min-w-0 space-y-1">
                <div className="font-semibold break-words">
                  {k.name}{' '}
                  <span className={`${tag} ${k.mode === 'live' ? 'bg-rose-100 text-rose-900' : 'bg-sky-100 text-sky-900'}`}>{k.mode === 'live' ? 'LIVE' : 'TEST'}</span>{' '}
                  <span className={`${tag} ${k.state === 'ACTIVE' ? 'bg-emerald-100 text-emerald-900' : k.state === 'PAUSED' ? 'bg-stone-700 text-white' : 'bg-stone-200 text-stone-800'}`}>{k.state === 'PAUSED' ? 'SWITCHED OFF' : k.state}</span>
                </div>
                <p className="break-all text-[#575653]">
                  ahk_{k.mode}_{k.id}_…{k.last4} · {k.platform ? `${k.platform} · ` : ''}{k.owner === 'SELLER' ? k.sellerName : 'whole store'} · {k.ratePerMinute}/minute{k.ipAllow.length ? ` · only from ${k.ipAllow.join(', ')}` : ''}
                </p>
                <p className="break-words">{k.scopes.join(', ')}</p>
                <p className="text-[#575653]">
                  Last used: {when(k.lastUsedAt)} · 7 days: {k.requests7d} requests, {k.errors7d} with errors · until {when(k.expiresAt)}
                </p>
              </div>
              {data.canChange && (k.state === 'ACTIVE' || k.state === 'PAUSED') && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button type="button" className={btn} disabled={busy || k.state === 'PAUSED'} onClick={() => (k.incoming ? sure(`in:${k.id}`, () => incoming(k)) : incoming(k))}>
                    <Webhook className="w-3.5 h-3.5" /> {confirm === `in:${k.id}` ? 'Yes, replace the old secret' : k.incoming ? 'New incoming secret' : 'Incoming address'}
                  </button>
                  <button type="button" className={`${btn} ${confirm === k.id ? 'border-rose-600 text-rose-800' : ''}`} disabled={busy} onClick={() => sure(k.id, () => api(`/api/admin/api-hub/keys/${k.id}/revoke`, {}))}>
                    <Ban className="w-3.5 h-3.5" /> {confirm === k.id ? 'Yes, stop this key now' : 'Revoke'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className={`${box} overflow-hidden`}>
        <h5 className="px-3 py-2 font-bold bg-[#F5F3EE] border-b border-black/10">Webhooks (the other system adds them with its key)</h5>
        {!data.webhooks.length && <p className="p-3 text-[#575653]">No webhook yet.</p>}
        <ul className="divide-y divide-black/5">
          {data.webhooks.map((w) => (
            <li key={w.id} className="px-3 py-3 flex flex-col lg:flex-row lg:items-start gap-2">
              <div className="flex-1 min-w-0 space-y-1">
                <div className="font-semibold break-all">
                  {w.host} <span className={`${tag} ${w.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'}`}>{w.status === 'ACTIVE' ? 'ON' : 'OFF'}</span>
                </div>
                <p className="break-words">{w.events.join(', ')}</p>
                <p className="text-[#575653] break-words">
                  Key: {w.keyName} · last delivered: {when(w.lastDeliveredAt)}
                  {w.lastState && w.lastState !== 'DELIVERED' ? ` · newest: ${w.lastState.toLowerCase()} ${w.lastError}` : ''}
                </p>
                {w.disabledReason && <p className="text-orange-900 break-words">{w.disabledReason}</p>}
              </div>
              {data.canChange && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  {w.status === 'ACTIVE' && (
                    <button type="button" className={btn} disabled={busy} onClick={() => act(() => api(`/api/admin/api-hub/webhooks/${w.id}/test`, {}))}>
                      <PlugZap className="w-3.5 h-3.5" /> Send a test event
                    </button>
                  )}
                  {w.status === 'ACTIVE' && w.missed > 0 && (
                    <button type="button" className={btn} disabled={busy} onClick={() => sure(`ms:${w.id}`, async () => ({ ok: true, message: `${(await api(`/api/admin/api-hub/webhooks/${w.id}/missed`, {})).sent} missed event(s) are being sent now.` }))}>
                      <Send className="w-3.5 h-3.5" /> {confirm === `ms:${w.id}` ? `Yes, send ${w.missed} now` : `Send missed events (${w.missed})`}
                    </button>
                  )}
                  <button type="button" className={btn} disabled={busy} onClick={() => act(() => api(`/api/admin/api-hub/webhooks/${w.id}/state`, { on: w.status !== 'ACTIVE' }))}>
                    <Power className="w-3.5 h-3.5" /> {w.status === 'ACTIVE' ? 'Switch off' : 'Switch on'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {data.failedDeliveries.length > 0 && (
        <section className={`${box} overflow-hidden`}>
          <h5 className="px-3 py-2 font-bold bg-[#F5F3EE] border-b border-black/10">Events that could not be delivered</h5>
          <ul className="divide-y divide-black/5">
            {data.failedDeliveries.map((x) => (
              <li key={x.id} className="px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2">
                <span className="flex-1 min-w-0 break-words">
                  {when(x.at)} · {x.type} to {x.host || 'a removed webhook'} · {x.attempts} tries · {x.error}
                </span>
                {data.canChange && x.canRetry && (
                  <button type="button" className={`${btn} shrink-0 self-start`} disabled={busy} onClick={() => act(() => api(`/api/admin/api-hub/deliveries/${x.id}/retry`, {}))}>
                    <RotateCcw className="w-3.5 h-3.5" /> Send again
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${box} overflow-hidden`}>
        <h5 className="px-3 py-2 font-bold bg-[#F5F3EE] border-b border-black/10">Requests that were refused or failed (14 days)</h5>
        {!data.failures.length && <p className="p-3 text-[#575653]">None.</p>}
        <ul className="divide-y divide-black/5">
          {data.failures.map((f) => (
            <li key={f.id} className="px-3 py-2 break-words">
              {when(f.at)} · {f.key || 'no valid key'} · {f.op}
              {f.target ? ` (${f.target})` : ''} · {f.status} {f.code}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
