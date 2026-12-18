import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, PauseCircle, PlayCircle } from 'lucide-react';
import { auth } from '../lib/firebase';
import { HelpDot } from './HelpDot';
import { AdminApiHubPanel } from './AdminApiHubPanel';

// Admin → Integrations: every outside service the store uses, its real status from the server's
// read-only checks (server/integrations.ts), last sync, product counts, what the owner still has to do,
// pause / resume of monitoring and the activity history. No key or token ever reaches this page.

type Status = 'LIVE' | 'CONNECTED' | 'PENDING_APPROVAL' | 'OWNER_ACTION' | 'OFF' | 'ERROR' | 'NOT_ELIGIBLE';
type Row = { id: string; name: string; group: string; status: Status; detail: string; lastSync?: string; count?: number; ownerAction?: string; paused?: boolean };
type Data = {
  latest: { checkedAt: string; by: string; results: Row[] } | null;
  history: { at: string; by: string; text: string }[];
  paused: Record<string, boolean>;
  autoEveryHours: number;
  liveProducts: number;
};

async function api<T = any>(path: string, body?: unknown): Promise<T> {
  await auth.authStateReady();
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Something went wrong.');
  return data as T;
}

const LABEL: Record<Status, string> = {
  LIVE: 'LIVE',
  CONNECTED: 'CONNECTED',
  PENDING_APPROVAL: 'PENDING APPROVAL',
  OWNER_ACTION: 'OWNER ACTION',
  OFF: 'OFF',
  ERROR: 'ERROR',
  NOT_ELIGIBLE: 'NOT ELIGIBLE',
};
const COLOR: Record<Status, string> = {
  LIVE: 'bg-emerald-100 text-emerald-900',
  CONNECTED: 'bg-sky-100 text-sky-900',
  PENDING_APPROVAL: 'bg-amber-100 text-amber-900',
  OWNER_ACTION: 'bg-orange-100 text-orange-900',
  OFF: 'bg-stone-200 text-stone-800',
  ERROR: 'bg-rose-100 text-rose-900',
  NOT_ELIGIBLE: 'bg-stone-100 text-stone-600',
};
const when = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' });
};
const btn = 'px-3 py-1.5 min-h-[36px] border border-black/20 bg-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50';
const btnDark = 'px-3 py-1.5 min-h-[36px] border border-[#141413] bg-[#141413] text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50';

export const AdminIntegrationsPanel: React.FC = () => {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [part, setPart] = useState<'status' | 'api'>('status');

  const load = useCallback(async () => {
    try {
      setData(await api<Data>('/api/admin/integrations'));
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const checkNow = async () => {
    setBusy(true);
    setNote('');
    try {
      await api('/api/admin/integrations/check', {});
      await load();
      setNote('Checked just now.');
    } catch (e: any) {
      setNote(e.message);
    } finally {
      setBusy(false);
    }
  };
  const togglePause = async (r: Row) => {
    try {
      await api('/api/admin/integrations/pause', { id: r.id, paused: !data?.paused?.[r.id] });
      await load();
    } catch (e: any) {
      setNote(e.message);
    }
  };

  const rows = data?.latest?.results || [];
  const groups = [...new Set(rows.map((r) => r.group))];
  const count = (s: Status) => rows.filter((r) => r.status === s).length;

  return (
    <div className="space-y-4 text-xs text-[#141413]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-lg flex items-center gap-2">
          Integrations <HelpDot id="admin.tab.INTEGRATIONS" />
        </h3>
        {part === 'status' && (
          <button type="button" className={btnDark} disabled={busy} onClick={checkNow}>
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> {busy ? 'Checking…' : 'Check all now'}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Integrations">
        {([['status', 'Connected services'], ['api', 'API & webhooks']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={part === id} className={part === id ? btnDark : btn} onClick={() => setPart(id)}>
            {label}
          </button>
        ))}
      </div>
      {part === 'api' && <AdminApiHubPanel api={api} />}
      {part === 'status' && (
        <>
      {error && <p className="p-3 bg-rose-50 border border-rose-200 text-rose-900">{error}</p>}
      {note && <p className="text-[#575653]">{note}</p>}
      <p className="text-[#575653]">
        Last check: <strong>{when(data?.latest?.checkedAt)}</strong> ({data?.latest?.by === 'admin' ? 'by an admin' : 'automatic'}). Runs by itself every {data?.autoEveryHours ?? 6} hours while the
        store server is running. Live products in the store: {data?.liveProducts ?? '—'}.
      </p>
      {rows.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {(['LIVE', 'CONNECTED', 'PENDING_APPROVAL', 'OWNER_ACTION', 'ERROR', 'OFF', 'NOT_ELIGIBLE'] as Status[])
            .filter((s) => count(s))
            .map((s) => (
              <span key={s} className={`px-2 py-1 font-bold rounded-sm ${COLOR[s]}`}>
                {LABEL[s]}: {count(s)}
              </span>
            ))}
        </div>
      )}
      {!rows.length && !error && <p className="p-3 bg-white border border-black/10">No check has run yet. Press "Check all now".</p>}

      {groups.map((g) => (
        <section key={g} className="bg-white border border-black/10 rounded-lg overflow-hidden">
          <h4 className="px-3 py-2 font-bold bg-[#F5F3EE] border-b border-black/10">{g}</h4>
          <ul className="divide-y divide-black/5">
            {rows
              .filter((r) => r.group === g)
              .map((r) => (
                <li key={r.id} className="px-3 py-2.5 flex flex-col md:flex-row md:items-start gap-2">
                  <div className="md:w-56 shrink-0">
                    <div className="font-semibold break-words">{r.name}</div>
                    <span className={`inline-block mt-1 px-1.5 py-0.5 text-[10px] font-bold rounded-sm ${COLOR[r.status]}`}>{LABEL[r.status]}</span>
                    {r.paused && <span className="ml-1 inline-block mt-1 px-1.5 py-0.5 text-[10px] font-bold rounded-sm bg-stone-300 text-stone-900">ALERTS PAUSED</span>}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="break-words">{r.detail}</p>
                    {r.lastSync && <p className="text-[#575653]">Last sync: {when(r.lastSync)}</p>}
                    {r.ownerAction && <p className="text-orange-900">To do: {r.ownerAction}</p>}
                  </div>
                  {/* only things that can break have alerts to pause */}
                  {(['LIVE', 'CONNECTED', 'ERROR', 'PENDING_APPROVAL'].includes(r.status) || data?.paused?.[r.id]) && (
                    <button type="button" className={`${btn} self-start`} onClick={() => togglePause(r)} title="Pause or resume monitoring and e-mail alerts for this integration">
                      {data?.paused?.[r.id] ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                      {data?.paused?.[r.id] ? 'Resume alerts' : 'Pause alerts'}
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}

      <section className="bg-white border border-black/10 rounded-lg p-3">
        <h4 className="font-bold mb-2">Activity history</h4>
        {data?.history?.length ? (
          <ul className="space-y-1">
            {data.history.map((h, i) => (
              <li key={i} className="flex flex-col sm:flex-row sm:gap-3">
                <span className="text-[#575653] sm:w-40 shrink-0">{when(h.at)}</span>
                <span className="break-words">{h.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[#575653]">Nothing yet.</p>
        )}
      </section>
        </>
      )}
    </div>
  );
};
