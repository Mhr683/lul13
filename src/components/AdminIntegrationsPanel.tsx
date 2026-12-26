import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Link2, Lock, PauseCircle, Pencil, PlayCircle, PlugZap, RefreshCw, Send, Settings2, Unlink, Zap } from 'lucide-react';
import { auth } from '../lib/firebase';
import { HelpDot } from './HelpDot';
import { AdminApiHubPanel } from './AdminApiHubPanel';
import { GROUPS, PLATFORMS, type Platform, type PlatformStatus } from '../data/integrationCatalog';
import type { AdminTab } from '../services/adminRoles';

// Admin → Integrations: every outside platform (src/data/integrationCatalog.ts) with its real state from the
// server (server/integrations.ts): account, on / off, connect, test, last proof, limits, errors and history.
// Every button does the real thing on the server; nothing here only changes what is shown. Only the owner
// can change something. No key or token ever reaches this page, except a new key once ("API & webhooks").

type Row = {
  id: string; status: PlatformStatus; detail: string; account?: string; okAt?: string; lastSync?: string; checkedAt?: string; usage?: string; ownerAction?: string;
  connected: boolean; on: boolean; canTest: boolean; hadKey: boolean; missed: number; hooks: number; alertsPaused: boolean; changedAt?: string; note: string; log: { at: string; text: string }[];
};
type Data = {
  checkedAt: string; by: string; rows: Row[]; history: { at: string; by: string; text: string }[];
  autoEveryHours: number; liveProducts: number; canChange: boolean;
};
type Item = Platform & { row: Row };

class ApiFail extends Error {
  needsConfirm = false;
}
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  await auth.authStateReady();
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new ApiFail(data?.error || 'Something went wrong.');
    e.needsConfirm = data?.needsConfirm === true;
    throw e;
  }
  return data as T;
}

const STATUS: Record<PlatformStatus, { label: string; color: string; means: string }> = {
  LIVE: { label: 'LIVE VERIFIED', color: 'bg-emerald-100 text-emerald-900', means: 'a real check or real use worked' },
  CONNECTED: { label: 'CONNECTED', color: 'bg-sky-100 text-sky-900', means: 'set up; real data has not proven it yet' },
  SANDBOX: { label: 'SANDBOX TESTED', color: 'bg-violet-100 text-violet-900', means: 'works with test data only' },
  SWITCHED_OFF: { label: 'SWITCHED OFF', color: 'bg-stone-700 text-white', means: 'you switched it off; it can come back' },
  PENDING_APPROVAL: { label: 'PENDING APPROVAL', color: 'bg-amber-100 text-amber-900', means: 'waiting for the platform' },
  OFF: { label: 'NOT CONNECTED', color: 'bg-stone-200 text-stone-800', means: 'no account is connected' },
  ERROR: { label: 'ERROR', color: 'bg-rose-100 text-rose-900', means: 'the last check failed' },
  NOT_ELIGIBLE: { label: 'NOT SUPPORTED', color: 'bg-stone-100 text-stone-600', means: 'not offered in Pakistan' },
};
const ORDER = Object.keys(STATUS) as PlatformStatus[];
const FILTERS: [string, (i: Item) => boolean][] = [
  ['All', () => true],
  ['On', (i) => i.row.connected && i.row.on && !['PENDING_APPROVAL', 'ERROR'].includes(i.row.status)],
  ['Switched off', (i) => i.row.status === 'SWITCHED_OFF'],
  ['To do', (i) => Boolean(i.row.ownerAction)],
  ['Errors', (i) => i.row.status === 'ERROR'],
  ['Can be connected', (i) => ['OFF', 'SANDBOX'].includes(i.row.status)],
];
export const when = (iso?: string) => {
  const d = new Date(iso || '');
  return Number.isNaN(d.getTime()) ? 'never' : d.toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' });
};
export const btn = 'rounded-btn px-3 py-2 min-h-[40px] border border-black/20 bg-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const btnDark = 'rounded-btn px-3 py-2 min-h-[40px] border border-ink bg-ink text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const btnRed = btn.replace('border-black/20', 'border-rose-400').concat(' text-rose-800');
export const field = 'w-full min-w-0 border border-black/20 bg-white px-3 py-2 min-h-[40px] text-base sm:text-sm';
const tag = 'inline-flex items-center gap-1 px-1.5 py-0.5 text-3xs font-bold rounded-sm';
const icon = 'w-3.5 h-3.5 shrink-0';

/** A question under one platform: what will happen, and for serious steps a word to type */
export type Ask = { id: string; text: string; word?: string; yes: string; input?: { label: string; example: string; value: string }; go: (typed: string) => Promise<unknown> };

export const Switch: React.FC<{ name: string; on: boolean; disabled: boolean; onPress: () => void }> = ({ name, on, disabled, onPress }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={`${name}: ${on ? 'on' : 'off'}`} disabled={disabled} onClick={onPress} className="inline-flex items-center gap-2 min-h-[40px] px-1 font-bold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed">
    <span className={`relative w-11 h-6 rounded-full transition-colors ${on ? 'bg-emerald-600' : 'bg-stone-400'}`}>
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
    {on ? 'ON' : 'OFF'}
  </button>
);

export const AskBox: React.FC<{ ask: Ask; busy: boolean; onGo: (typed: string) => void; onClose: () => void }> = ({ ask, busy, onGo, onClose }) => {
  const [typed, setTyped] = useState(ask.input?.value || '');
  return (
    <form
      className="p-3 border border-amber-400 bg-amber-50 space-y-2 rounded-btn"
      onSubmit={(e) => {
        e.preventDefault();
        onGo(typed.trim());
      }}
    >
      <p className="break-words">{ask.text}</p>
      {(ask.word || ask.input) && (
        <label className="block space-y-1 max-w-sm">
          <span className="font-semibold">{ask.input ? ask.input.label : `Type ${ask.word}`}</span>
          <input className={field} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={ask.input ? ask.input.example : ask.word} maxLength={120} autoComplete="off" autoFocus />
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={btnDark} disabled={busy || Boolean(ask.word && typed.trim() !== ask.word)}>
          {busy ? 'Please wait…' : ask.yes}
        </button>
        <button type="button" className={btn} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
};

const PlatformCard: React.FC<{
  item: Item; canChange: boolean; busy: boolean; answer?: { ok: boolean; text: string }; ask: Ask | null;
  onAsk: (a: Ask | null) => void; onDo: (id: string, go: () => Promise<unknown>) => void; onConnectKey: (id: string) => void; onOpenTab: (tab: AdminTab) => void;
}> = ({ item: p, canChange, busy, answer, ask, onAsk, onDo, onConnectKey, onOpenTab }) => {
  const r = p.row;
  const post = (path: string, body: object = {}) => api(`/api/admin/integrations/${path}`, { id: p.id, ...body });
  /** The server says what would happen first (parcels on the way, number of keys); then the word is typed */
  const askServer = (path: string, body: object, word: string, yes: string) =>
    onDo(p.id, async () => {
      try {
        await post(path, body);
      } catch (e) {
        if (!(e instanceof ApiFail) || !e.needsConfirm) throw e;
        onAsk({ id: p.id, text: e.message, word, yes, go: (typed) => post(path, { ...body, confirm: typed }) });
      }
      return null;
    });
  const flip = () => {
    if (r.on && p.careful) return askServer('switch', { on: false }, 'OFF', 'Switch off');
    onAsk({
      id: p.id,
      text: r.on ? `Switch ${p.name} off? ${p.switchNote}` : `Switch ${p.name} on? ${p.switch === 'api' ? 'It gets new events again and its key is accepted again.' : 'The store uses it again.'} ${p.backOn || ''}`,
      yes: r.on ? 'Yes, switch off' : 'Yes, switch on',
      go: () => post('switch', { on: !r.on }),
    });
  };
  const connect = () => {
    if (p.switch === 'api') return onConnectKey(p.id);
    if (p.switch === 'courier') return onOpenTab('ORDERS');
    onAsk({ id: p.id, text: `Enter the public ID of your ${p.name} account. It is checked with the platform before it is saved.`, yes: 'Save', input: { ...p.idField!, value: '' }, go: (value) => post('connect', { value }) });
  };
  const canConnect = canChange && (p.switch === 'api' || p.switch === 'courier' || p.idField);
  const facts: [string, string | undefined][] = [
    ['Last proven to work', r.connected || r.okAt ? when(r.okAt) : undefined],
    ['Last sync', r.lastSync && when(r.lastSync)],
    ['Last check', r.checkedAt && when(r.checkedAt)],
    ['Last switched', r.changedAt && when(r.changedAt)],
    ['Plan and cost', p.cost],
    ['Limits', p.limits],
    ['Use', r.usage],
    ...(p.switch === 'api' && !r.connected
      ? ([[r.hadKey ? 'To use it again' : 'To start it', `${r.hadKey ? 'A new key is needed, the old one is stopped for good: press "Reconnect"' : 'A key is needed: press "Connect"'}, make the key and enter it there. Events from before that are not sent.`]] as [string, string][])
      : ([[p.switch === 'none' ? 'Why there is no switch' : 'When it is off', p.switchNote], ['When it is on again', p.backOn]] as [string, string | undefined][])),
    ['Connect or disconnect', p.manage],
  ];

  return (
    <li id={`integration-${p.id}`} className="px-3 py-3 space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          <div className="font-semibold text-sm break-words">
            {p.name} <HelpDot id={`admin.integration.${p.id}`} />
          </div>
          <div className="flex flex-wrap gap-1 mt-1">
            <span className={`${tag} ${STATUS[r.status].color}`}>{STATUS[r.status].label}</span>
            {p.essential && (
              <span className={`${tag} bg-ink text-white`} title={p.switchNote}>
                <Lock className="w-2.5 h-2.5" /> PROTECTED
              </span>
            )}
            {r.alertsPaused && <span className={`${tag} bg-stone-300 text-stone-900`}>ALERTS PAUSED</span>}
            {r.missed > 0 && <span className={`${tag} bg-amber-100 text-amber-900`}>{r.missed} MISSED</span>}
          </div>
        </div>
        {p.switch !== 'none' && r.connected && <Switch name={p.name} on={r.on} disabled={!canChange || busy} onPress={flip} />}
      </div>

      <p className="text-soft break-words">{p.does.join('. ')}.</p>
      <p className="break-words">{r.detail}</p>
      {(r.account || r.note || (canChange && r.connected)) && (
        <p className="break-words">
          <strong>Account:</strong> {r.account || 'see the platform'}
          {r.note ? ` · login: ${r.note}` : ''}{' '}
          {canChange && (
            <button
              type="button"
              className="inline-flex items-center gap-1 underline min-h-[28px] cursor-pointer"
              onClick={() => onAsk({ id: p.id, text: 'Which login do you use there? A short note for yourself. Never write a password or key.', yes: 'Save the note', input: { label: 'Login used', example: 'for example: Google login of the store', value: r.note }, go: (note) => post('note', { note }) })}
            >
              <Pencil className="w-3 h-3" /> {r.note ? 'Change the note' : 'Note the login'}
            </button>
          )}
        </p>
      )}
      {r.ownerAction && <p className="text-orange-900 break-words">To do: {r.ownerAction}</p>}
      {answer && (
        <p role="status" className={`rounded-lg p-2 border break-words ${answer.ok ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
          {answer.text}
        </p>
      )}
      {ask && <AskBox key={ask.text} ask={ask} busy={busy} onGo={(typed) => onDo(p.id, () => ask.go(typed))} onClose={() => onAsk(null)} />}

      <div className="flex flex-wrap gap-2">
        {canConnect && (!r.connected || p.idField) && (
          <button type="button" className={r.connected ? btn : btnDark} disabled={busy} onClick={connect}>
            <Link2 className={icon} /> {p.idField && r.account ? 'Change ID' : r.hadKey ? 'Reconnect' : 'Connect'}
          </button>
        )}
        {r.canTest && (p.switch !== 'api' || (canChange && r.on)) && (
          <button type="button" className={btn} disabled={busy} onClick={() => onDo(p.id, () => post('test'))}>
            <PlugZap className={icon} /> Test connection
          </button>
        )}
        {r.connected &&
          r.on &&
          p.run?.map((x) => (
            <button key={x.label} type="button" className={btn} disabled={busy} onClick={() => onDo(p.id, () => api(x.path, x.body || {}))}>
              <Zap className={icon} /> {x.label}
            </button>
          ))}
        {canChange && r.missed > 0 && r.on && (
          <button
            type="button"
            className={btn}
            disabled={busy}
            onClick={() => onAsk({ id: p.id, text: `Send the ${r.missed} event(s) that ${p.name} missed in the last 30 days? Each one is sent once, oldest first, and may use up part of the plan there.`, yes: 'Yes, send them', go: () => post('missed') })}
          >
            <Send className={icon} /> Send missed events ({r.missed})
          </button>
        )}
        {p.tab && (
          <button type="button" className={btn} onClick={() => onOpenTab(p.tab!.id)}>
            <Settings2 className={icon} /> {p.tab.label}
          </button>
        )}
        {[p.site && { label: 'Sign in', url: p.site }, p.setup].map(
          (l) =>
            l && (
              <a key={l.url} className={btn} href={l.url} target="_blank" rel="noreferrer">
                <ExternalLink className={icon} /> {l.label}
              </a>
            )
        )}
        {/* only things that the server checks have alerts to pause */}
        {p.switch !== 'api' && r.canTest && (r.connected || r.alertsPaused) && (
          <button type="button" className={btn} disabled={busy} onClick={() => onDo(p.id, () => post('pause', { paused: !r.alertsPaused }))} title="E-mails to you when this stops working">
            {r.alertsPaused ? <PlayCircle className={icon} /> : <PauseCircle className={icon} />} {r.alertsPaused ? 'Resume alerts' : 'Pause alerts'}
          </button>
        )}
        {canConnect && r.connected && (p.switch !== 'store' || r.account) && (
          <button type="button" className={btnRed} disabled={busy} onClick={() => askServer('disconnect', {}, 'DISCONNECT', 'Disconnect')}>
            <Unlink className={icon} /> Disconnect
          </button>
        )}
      </div>

      <details className="rounded-lg border border-line">
        <summary className="px-3 py-2 min-h-[40px] font-semibold cursor-pointer">Details, limits, errors{r.log.length ? ` (${r.log.length})` : ''}</summary>
        <div className="px-3 pb-3 space-y-3">
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            {facts.map(
              ([label, value]) =>
                value && (
                  <div key={label} className="min-w-0">
                    <dt className="text-soft">{label}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                )
            )}
          </dl>
          <div>
            <p className="font-semibold">Newest changes and errors</p>
            {r.log.length ? (
              <ul className="space-y-1">
                {r.log.map((l, i) => (
                  <li key={i} className="break-words">
                    <span className="text-soft">{when(l.at)}:</span> {l.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-soft">No error and no change recorded.</p>
            )}
          </div>
          <div>
            <p className="font-semibold">Masla ho to kya karein</p>
            <ul className="list-disc pl-5 space-y-1">
              {p.fix.map((f) => (
                <li key={f} className="break-words">
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </details>
    </li>
  );
};

export const AdminIntegrationsPanel: React.FC<{ onOpenTab: (tab: AdminTab) => void }> = ({ onOpenTab }) => {
  const [data, setData] = useState<Data | null>(null);
  const [checking, setChecking] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [part, setPart] = useState<'all' | 'api' | 'history'>('all');
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [answer, setAnswer] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const [connectFor, setConnectFor] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api<Data>('/api/admin/integrations'));
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    if (part !== 'api') load();
  }, [load, part]);

  const checkNow = async () => {
    setChecking(true);
    setNote('');
    try {
      await api('/api/admin/integrations/check', {});
      await load();
      setNote('Checked just now.');
    } catch (e: any) {
      setNote(e.message);
    } finally {
      setChecking(false);
    }
  };
  /** Runs one action of one platform, shows the server's own answer there and reads the new state */
  const run = async (id: string, go: () => Promise<unknown>) => {
    setBusyId(id);
    setAnswer(null);
    setAsk(null);
    try {
      const r: any = await go();
      // null: the server only asked for a confirmation
      if (r) {
        await load();
        setAnswer({ id, ok: r.ok !== false && !r.error, text: r.message || r.note || r.error || 'Done.' });
      }
    } catch (e: any) {
      setAnswer({ id, ok: false, text: e.message });
    } finally {
      setBusyId('');
    }
  };

  const items = useMemo<Item[]>(() => {
    const rows = new Map((data?.rows || []).map((r) => [r.id, r]));
    return PLATFORMS.flatMap((p) => (rows.has(p.id) ? [{ ...p, row: rows.get(p.id)! }] : []));
  }, [data]);
  const q = search.trim().toLowerCase();
  const shown = items.filter((i) => FILTERS.find(([n]) => n === filter)![1](i) && (!q || `${i.name} ${i.group} ${i.does.join(' ')} ${i.row.account || ''} ${i.row.note}`.toLowerCase().includes(q)));

  return (
    <div className="space-y-4 text-xs text-ink">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-lg flex items-center gap-2 font-bold">
          Integrations <HelpDot id="admin.tab.INTEGRATIONS" />
        </h3>
        {part === 'all' && (
          <button type="button" className={btnDark} disabled={checking} onClick={checkNow}>
            <RefreshCw className={`${icon} ${checking ? 'animate-spin' : ''}`} /> {checking ? 'Checking…' : 'Check all now'}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Integrations">
        {([['all', 'All platforms'], ['api', 'API & webhooks'], ['history', 'Activity history']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={part === id}
            className={part === id ? btnDark : btn}
            onClick={() => {
              setConnectFor('');
              setPart(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {part !== 'api' && error && <p className="rounded-lg p-3 bg-rose-50 border border-rose-200 text-rose-900">{error}</p>}
      {part === 'api' && <AdminApiHubPanel api={api} connectFor={connectFor} />}

      {part === 'all' && (
        <>
          {note && <p className="text-soft">{note}</p>}
          {data && !data.canChange && <p className="rounded-lg p-3 bg-sky-50 border border-sky-200 text-sky-900">You can look here and test connections. Only the store owner can switch, connect or disconnect.</p>}
          <p className="text-soft">
            Last check: <strong>{when(data?.checkedAt)}</strong> ({data?.by === 'automatic' ? 'automatic' : 'by hand'}). It runs by itself every {data?.autoEveryHours ?? 6} hours while the store server is running. Live products in the store: {data?.liveProducts ?? '…'}.
          </p>
          {items.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {ORDER.map((s) => [s, items.filter((i) => i.row.status === s).length] as const)
                .filter(([, n]) => n)
                .map(([s, n]) => (
                  <span key={s} className={`px-2 py-1 font-bold rounded-sm ${STATUS[s].color}`} title={STATUS[s].means}>
                    {STATUS[s].label}: {n}
                  </span>
                ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input className={`${field} sm:max-w-xs`} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a platform or account" aria-label="Search a platform or account" />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
              {FILTERS.map(([name, fits]) => (
                <button key={name} type="button" aria-pressed={filter === name} className={filter === name ? btnDark : btn} onClick={() => setFilter(name)}>
                  {name} ({items.filter(fits).length})
                </button>
              ))}
            </div>
          </div>
          {!data && !error && <p className="text-soft">Loading…</p>}
          {data && !shown.length && <p className="p-3 bg-white border border-line">Nothing fits this search.</p>}
          {GROUPS.filter((g) => shown.some((i) => i.group === g)).map((g) => (
            <section key={g} className="bg-white border border-line rounded-lg overflow-hidden">
              <h4 className="px-3 py-2 font-bold bg-mist border-b border-line">{g}</h4>
              <ul className="divide-y divide-line 2xl:grid 2xl:grid-cols-2 2xl:divide-y-0 2xl:gap-px 2xl:bg-black/10 2xl:[&>li]:bg-white">
                {shown
                  .filter((i) => i.group === g)
                  .map((i) => (
                    <PlatformCard
                      key={i.id}
                      item={i}
                      canChange={data!.canChange}
                      busy={Boolean(busyId)}
                      answer={answer?.id === i.id ? answer : undefined}
                      ask={ask?.id === i.id ? ask : null}
                      onAsk={(a) => {
                        setAnswer(null);
                        setAsk(a);
                      }}
                      onDo={run}
                      onConnectKey={(id) => {
                        setConnectFor(id);
                        setPart('api');
                      }}
                      onOpenTab={onOpenTab}
                    />
                  ))}
              </ul>
            </section>
          ))}
        </>
      )}

      {part === 'history' && (
        <section className="bg-white border border-line rounded-lg p-3">
          <h4 className="font-bold mb-2">Activity history</h4>
          <p className="text-soft mb-2">Every switch, connection, test result that changed and check. Who did it is also kept in the store's audit log.</p>
          {data?.history?.length ? (
            <ul className="space-y-1">
              {data.history.map((h, i) => (
                <li key={i} className="flex flex-col sm:flex-row sm:gap-3">
                  <span className="text-soft sm:w-56 shrink-0">
                    {when(h.at)} · {h.by}
                  </span>
                  <span className="break-words min-w-0">{h.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-soft">Nothing yet.</p>
          )}
        </section>
      )}
    </div>
  );
};
