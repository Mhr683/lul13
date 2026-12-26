import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Lock, Power } from 'lucide-react';
import { AskBox, Switch, api, btn, btnDark, field, when, type Ask } from './AdminIntegrationsPanel';
import { HelpDot } from './HelpDot';
import type { AdminTab } from '../services/adminRoles';

// Admin → Control: every function of the four programs with its real switch (server/controlCenter.ts). Only the owner (super
// admin) sees it. The server refuses what is off; this page only shows its answer, never a state of its own.

type Program = 'store' | 'seller' | 'marketing' | 'auto';
type Row = { id: string; program: Program; name: string; off: string; careful: boolean; perShop: boolean; on: boolean };
type View = {
  functions: Row[];
  elsewhere: { program: Program; name: string; where: string; tab: AdminTab; on: boolean | null }[];
  alwaysOn: { program: Program; name: string; why: string }[];
  shops: { id: string; name: string }[];
  perShop: Record<string, { off: string[]; on: string[] }>;
  roles: { id: string; name: string; sections: AdminTab[]; closed: AdminTab[] }[];
  history: { at: string; by: string; text: string }[];
  marketingAskedAt: string;
};
type Part = Program | 'team' | 'history';

const PARTS: [Part, string, string][] = [
  ['store', 'Customer website', 'What customers can do on the website and in the app.'],
  ['seller', 'Seller Center', 'What sellers can do: for all shops, or different for one shop.'],
  ['team', 'Admin (team)', 'Which sections of Admin each team role can open. You always see everything.'],
  ['marketing', 'AI Marketing', 'What the AI Marketing app does and who may use it.'],
  ['auto', 'Automatic jobs', 'What the server does by itself.'],
  ['history', 'History', 'Every change made here: when, what and by whom.'],
];
const box = 'bg-white border border-line rounded-lg overflow-hidden';
const head = 'px-3 py-2 font-bold bg-mist border-b border-line';

export const AdminControlPanel: React.FC<{ onOpenTab: (tab: AdminTab) => void; names: Record<string, string> }> = ({ onOpenTab, names }) => {
  const sectionName = (t: string) => names[t] || t;
  const [data, setData] = useState<View | null>(null);
  const [error, setError] = useState('');
  const [part, setPart] = useState<Part>('store');
  const [shopId, setShopId] = useState('');
  const [search, setSearch] = useState('');
  const [onlyOff, setOnlyOff] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState('');
  const [answer, setAnswer] = useState<{ id: string; ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<View>('/api/admin/control'));
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  /** Sends one change and shows the state the server answers with */
  const send = async (id: string, path: string, body: Record<string, unknown>, done: string) => {
    setBusy(id);
    setAnswer(null);
    setAsk(null);
    try {
      setData(await api<View>(path, body));
      setAnswer({ id, ok: true, text: done });
    } catch (e: any) {
      setAnswer({ id, ok: false, text: e.message });
    } finally {
      setBusy('');
    }
  };
  const flip = (f: Row, state: 'on' | 'off' | 'same', shop?: { id: string; name: string }) => {
    const go = (typed = '') =>
      send(f.id, '/api/admin/control/switch', { id: f.id, state, shopId: shop?.id, confirm: typed }, state === 'same' ? 'Same as all shops now.' : `Switched ${state}${shop ? ` for ${shop.name}` : ''}.`);
    if (state !== 'off') return go();
    setAnswer(null);
    setAsk({ id: f.id, text: `${shop ? `Only for ${shop.name}: ` : ''}${f.off}`, word: f.careful ? 'OFF' : undefined, yes: 'Switch off', go });
  };

  const open = (p: Part) => {
    setPart(p);
    setAsk(null);
    setAnswer(null);
  };
  const shop = part === 'seller' ? data?.shops.find((s) => s.id === shopId) : undefined;
  const own = shop ? data?.perShop[shop.id] : undefined;
  /** on, off or "same" as all shops, for the chosen shop */
  const ownState = (f: Row) => (own?.off.includes(f.id) ? 'off' : own?.on.includes(f.id) ? 'on' : 'same');
  const isOn = (f: Row) => (shop && f.perShop && ownState(f) !== 'same' ? ownState(f) === 'on' : f.on);
  const q = search.trim().toLowerCase();
  const fits = (...texts: string[]) => !q || texts.join(' ').toLowerCase().includes(q);

  const functions = data?.functions || [];
  // A search looks in all programs; without one the open program is shown
  const shown = functions.filter((f) => (q ? fits(f.name, f.off) : f.program === part) && (!shop || f.perShop) && (!onlyOff || !isOn(f)));
  const offCount = useMemo(() => {
    const n: Record<string, number> = {};
    for (const f of data?.functions || []) if (!f.on) n[f.program] = (n[f.program] || 0) + 1;
    for (const r of data?.roles || []) if (r.closed.length) n.team = (n.team || 0) + r.closed.length;
    return n;
  }, [data]);
  const exceptions = (f: Row) =>
    Object.entries(data?.perShop || {}).flatMap(([id, s]) => {
      const state = s.off.includes(f.id) ? 'off' : s.on.includes(f.id) ? 'on' : '';
      return state ? [`${data?.shops.find((x) => x.id === id)?.name || id} (${state})`] : [];
    });
  const anyOff = Object.values(offCount).some(Boolean) || Object.keys(data?.perShop || {}).length > 0;
  const lists = part !== 'team' && part !== 'history' ? part : null;
  const elsewhere = (data?.elsewhere || []).filter((e) => (q ? fits(e.name, e.where) : e.program === lists));
  const alwaysOn = (data?.alwaysOn || []).filter((a) => (q ? fits(a.name, a.why) : a.program === lists));

  const result = (id: string) =>
    answer?.id === id && (
      <p role="status" className={`p-2 rounded-btn border ${answer.ok ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-rose-50 border-rose-300 text-rose-900'}`}>
        {answer.text}
      </p>
    );

  return (
    <div className="space-y-4 text-xs text-ink">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-lg flex items-center gap-2 font-bold">
          Control <HelpDot id="admin.tab.CONTROL" />
        </h3>
        {data && anyOff && (
          <button
            type="button"
            className={btn}
            disabled={Boolean(busy)}
            onClick={() => {
              setAnswer(null);
              setAsk({
                id: 'all',
                text: 'Every function, every shop and every team section is switched on again.',
                word: 'ON',
                yes: 'Switch everything on',
                go: (typed) => send('all', '/api/admin/control/all-on', { confirm: typed }, 'Everything is on again.'),
              });
            }}
          >
            <Power className="w-3.5 h-3.5 shrink-0" /> Everything on
          </button>
        )}
      </div>
      {ask?.id === 'all' && <AskBox ask={ask} busy={Boolean(busy)} onGo={ask.go} onClose={() => setAsk(null)} />}
      {result('all')}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Control">
        {PARTS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={part === id} className={part === id ? btnDark : btn} onClick={() => open(id)}>
            {label}
            {offCount[id] ? <span className="px-1.5 py-0.5 rounded-sm bg-rose-700 text-white text-3xs font-bold">{offCount[id]} off</span> : null}
          </button>
        ))}
      </div>
      {error && (
        <p className="rounded-lg p-3 bg-rose-50 border border-rose-200 text-rose-900">
          {error}{' '}
          <button type="button" className="underline font-bold cursor-pointer" onClick={load}>
            Try again
          </button>
        </p>
      )}
      {!data && !error && <p className="text-soft">Loading…</p>}

      {data && part !== 'history' && (
        <>
          <p className="text-soft">
            {PARTS.find(([id]) => id === part)![2]}
            {part === 'store' && ' The server follows at once; pages that are open show it after a minute at most.'}
          </p>
          {part === 'marketing' && (
            <p className="text-soft">
              {data.marketingAskedAt ? `The app last asked for its switches: ${when(data.marketingAskedAt)}. ` : 'The app has not asked for its switches since the server started. '}A change reaches it in about half a minute.
            </p>
          )}
          {lists && (
            <div className="flex flex-wrap items-center gap-2">
              <input className={`${field} sm:max-w-xs`} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a function in all programs" aria-label="Search a function" />
              {part === 'seller' && (
                <select
                  className={`${field} sm:max-w-xs`}
                  value={shopId}
                  aria-label="Which shop"
                  onChange={(e) => {
                    setShopId(e.target.value);
                    setAsk(null);
                    setAnswer(null);
                  }}
                >
                  <option value="">All shops</option>
                  {data.shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      Only: {s.name}
                      {data.perShop[s.id] ? ' (has own switches)' : ''}
                    </option>
                  ))}
                </select>
              )}
              <label className="inline-flex items-center gap-2 min-h-[40px] font-semibold cursor-pointer">
                <input type="checkbox" className="w-4 h-4 accent-brand" checked={onlyOff} onChange={(e) => setOnlyOff(e.target.checked)} /> Only what is off
              </label>
            </div>
          )}
        </>
      )}

      {data && lists && (
        <>
          <section className={box}>
            <h4 className={head}>{q ? 'Functions found' : shop ? `Only for ${shop.name}` : 'Functions with a switch'}</h4>
            {!shown.length && <p className="p-3 text-soft">{onlyOff ? 'Nothing is switched off here.' : 'Nothing fits this search.'}</p>}
            <ul className="divide-y divide-line 2xl:grid 2xl:grid-cols-2 2xl:divide-y-0 2xl:gap-px 2xl:bg-black/10 2xl:[&>li]:bg-white">
              {shown.map((f) => {
                const on = isOn(f);
                const others = !shop && f.perShop ? exceptions(f) : [];
                return (
                  <li key={f.id} className="p-3 space-y-2" data-fn={f.id} data-on={on}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <strong className="block text-sm break-words">{f.name}</strong>
                        <span className="block text-soft break-words">
                          {on ? 'When off: ' : 'Off now: '}
                          {f.off}
                        </span>
                        {q && <span className="block text-mute">{PARTS.find(([id]) => id === f.program)![1]}</span>}
                        {others.length > 0 && <span className="block mt-1 font-semibold text-amber-900 break-words">Different for: {others.join(', ')}</span>}
                      </div>
                      {!shop && (
                        <span className="shrink-0">
                          <Switch name={f.name} on={on} disabled={Boolean(busy)} onPress={() => flip(f, on ? 'off' : 'on')} />
                        </span>
                      )}
                    </div>
                    {shop && (
                      <div className="flex flex-wrap gap-2" role="group" aria-label={`${f.name} for ${shop.name}`}>
                        {(
                          [
                            ['same', `Same as all shops (${f.on ? 'on' : 'off'})`],
                            ['on', 'On'],
                            ['off', 'Off'],
                          ] as const
                        ).map(([state, label]) => (
                          <button key={state} type="button" aria-pressed={ownState(f) === state} disabled={Boolean(busy)} className={ownState(f) === state ? btnDark : btn} onClick={() => ownState(f) !== state && flip(f, state, shop)}>
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                    {ask?.id === f.id && <AskBox ask={ask} busy={Boolean(busy)} onGo={ask.go} onClose={() => setAsk(null)} />}
                    {result(f.id)}
                  </li>
                );
              })}
            </ul>
          </section>

          {!shop && !onlyOff && elsewhere.length > 0 && (
            <section className={box}>
              <h4 className={head}>Your switches in other sections</h4>
              <ul className="divide-y divide-line">
                {elsewhere.map((e) => (
                  <li key={e.name} className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-words">
                      <strong>{e.name}</strong>
                      {e.on !== null && <span className={`ml-2 px-1.5 py-0.5 rounded-sm text-3xs font-bold ${e.on ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-200 text-stone-800'}`}>{e.on ? 'ON' : 'OFF'}</span>}
                    </span>
                    <button type="button" className={btn} onClick={() => onOpenTab(e.tab)}>
                      {e.where} <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!shop && !onlyOff && alwaysOn.length > 0 && (
            <section className={box}>
              <h4 className={head}>Always on</h4>
              <ul className="divide-y divide-line">
                {alwaysOn.map((a) => (
                  <li key={a.name} className="p-3 flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-mute" />
                    <span className="min-w-0 break-words">
                      <strong>{a.name}</strong>
                      <span className="block text-soft">{a.why}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {data && part === 'team' && (
        <div className="grid gap-4 xl:grid-cols-2">
          {data.roles.map((r) => (
            <section key={r.id} className={box}>
              <h4 className={head}>{r.name}</h4>
              <div className="px-3 pt-2">{result(`team.${r.id}`)}</div>
              <ul className="p-3 grid gap-x-4 sm:grid-cols-2">
                {r.sections.map((t) => {
                  const isOpen = !r.closed.includes(t);
                  return (
                    <li key={t} className="flex items-center justify-between gap-2" data-role={r.id} data-section={t}>
                      <span className="min-w-0 break-words">{sectionName(t)}</span>
                      <Switch
                        name={`${r.name}: ${sectionName(t)}`}
                        on={isOpen}
                        disabled={Boolean(busy)}
                        onPress={() => send(`team.${r.id}`, '/api/admin/control/staff', { role: r.id, section: t, open: !isOpen }, `${sectionName(t)} is ${isOpen ? 'closed' : 'open'} for ${r.name} now.`)}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <p className="text-soft xl:col-span-2">
            A role has only the sections listed here. Who has which role: Store &amp; AI Settings → team.{' '}
            <button type="button" className="underline font-semibold cursor-pointer" onClick={() => onOpenTab('SETTINGS')}>
              Open
            </button>
          </p>
        </div>
      )}

      {data && part === 'history' && (
        <section className={box}>
          <h4 className={head}>History</h4>
          {!data.history.length && <p className="p-3 text-soft">Nothing was changed yet: everything is on.</p>}
          <ul className="divide-y divide-line">
            {data.history.map((h, i) => (
              <li key={`${h.at}-${i}`} className="p-3 break-words">
                <strong>{h.text}</strong>
                <span className="block text-soft">
                  {when(h.at)} · {h.by}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
