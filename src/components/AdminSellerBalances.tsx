import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { auth } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { formatPKR } from '../services/abstractions';
import { HelpDot } from './HelpDot';

// Admin → Sellers & Payouts: sellers' commission balances (server/sellerWallet.ts). Deposits waiting
// for approval (with the transfer screenshot), who owes what, corrections and the rules.

type Rules = { limit: number; penalty: number; penaltyDays: number; autoDeliverDays: number };
type Deposit = { id: string; sellerId: string; sellerName: string; amount: number; reference: string; method?: string; note?: string; hasScreenshot: boolean; createdAt: string };
type WalletRow = { sellerId: string; shopName: string; balance: number; paused: boolean; negativeSince: string | null };

async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  await auth.authStateReady();
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Something went wrong.');
  return data as T;
}

const days = (iso: string | null) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86_400_000) : 0);

export const AdminSellerBalances: React.FC = () => {
  const { showToast } = useStore();
  const [data, setData] = useState<{ rules: Rules; pending: Deposit[]; wallets: WalletRow[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<Record<keyof Rules, string> | null>(null);
  const [adjust, setAdjust] = useState({ sellerId: '', amount: '', note: '' });
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api('/api/admin/wallet');
      setData(d);
      setRules({ limit: String(d.rules.limit), penalty: String(d.rules.penalty), penaltyDays: String(d.rules.penaltyDays), autoDeliverDays: String(d.rules.autoDeliverDays) });
    } catch (err: any) {
      showToast(err.message);
    }
  }, [showToast]);
  useEffect(() => {
    void load();
  }, [load]);

  const openShot = async (id: string) => {
    try {
      await auth.authStateReady();
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch(`/api/admin/wallet/deposits/${id}/screenshot`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || 'Could not open the screenshot.');
      window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener');
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const decide = async (d: Deposit, decision: 'APPROVE' | 'REJECT') => {
    setBusy(d.id);
    try {
      const amt = amounts[d.id];
      await api(`/api/admin/wallet/deposits/${d.id}`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: notes[d.id] || '', ...(decision === 'APPROVE' && amt ? { amount: Number(amt) } : {}) }),
      });
      showToast(decision === 'APPROVE' ? 'Approved: added to the seller’s balance.' : 'Rejected. The seller is told why.');
      await load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };

  const saveAdjust = async () => {
    setBusy('adjust');
    try {
      await api('/api/admin/wallet/adjust', { method: 'POST', body: JSON.stringify({ ...adjust, amount: Number(adjust.amount) }) });
      showToast('Saved.');
      setAdjust({ sellerId: '', amount: '', note: '' });
      await load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };

  const saveRules = async () => {
    if (!rules) return;
    setBusy('rules');
    try {
      await api('/api/admin/wallet/rules', { method: 'POST', body: JSON.stringify(Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, Number(v)]))) });
      showToast('Rules saved.');
      await load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };

  if (!data) return null;
  const owing = data.wallets.filter((w) => w.balance < 0);
  const rows = showAll ? data.wallets : owing;
  const field = 'px-2 py-1.5 border border-[#DCD9D2] rounded-md bg-white text-[12px]';

  return (
    <section className="p-4 rounded-2xl border border-[#E7E5DF] bg-white space-y-4 text-[12.5px]">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-display">Commission balances</h2>
        <HelpDot id="admin.wallet" />
        {data.pending.length > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-400 text-amber-900 font-bold text-[11px]">{data.pending.length} deposit(s) to check</span>
        )}
        <button type="button" onClick={() => void load()} className="ml-auto inline-flex items-center gap-1 text-[#0E7A43] font-semibold">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>
      <p className="text-[#6B6963]">
        Sellers who send COD parcels with their own courier or supplier keep the cash; the store's share is charged here. At {formatPKR(data.rules.limit)} owed their shop takes no new
        orders.
      </p>

      {data.pending.length > 0 && (
        <div className="space-y-2">
          <div className="font-bold">Deposits waiting (check your bank first)</div>
          {data.pending.map((d) => (
            <div key={d.id} className="p-3 rounded-xl border border-amber-300 bg-amber-50 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong>{d.sellerName || d.sellerId}</strong>
                <span className="font-bold tabular-nums">{formatPKR(d.amount)}</span>
                <span className="font-mono">TID {d.reference}</span>
                {d.method && <span className="text-[#6B6963]">via {d.method}</span>}
                <span className="text-[#8A8780] ml-auto">{new Date(d.createdAt).toLocaleString('en-PK')}</span>
              </div>
              {d.note && <div className="text-[#3A3936]">Note: {d.note}</div>}
              <div className="flex flex-wrap items-center gap-2">
                {d.hasScreenshot && (
                  <button type="button" className="px-2.5 py-1.5 rounded-md border border-[#DCD9D2] bg-white font-semibold" onClick={() => void openShot(d.id)}>
                    View screenshot
                  </button>
                )}
                <input className={`${field} w-28`} placeholder={`Arrived (${d.amount})`} value={amounts[d.id] || ''} onChange={(e) => setAmounts({ ...amounts, [d.id]: e.target.value.replace(/[^\d.]/g, '') })} />
                <input className={`${field} flex-1 min-w-[10rem]`} placeholder="Note (needed to reject)" value={notes[d.id] || ''} onChange={(e) => setNotes({ ...notes, [d.id]: e.target.value })} />
                <button type="button" disabled={busy === d.id} className="px-3 py-1.5 rounded-md bg-[#0E7A43] text-white font-semibold disabled:opacity-50" onClick={() => void decide(d, 'APPROVE')}>
                  Approve
                </button>
                <button type="button" disabled={busy === d.id} className="px-3 py-1.5 rounded-md border border-rose-300 text-rose-700 bg-white font-semibold disabled:opacity-50" onClick={() => void decide(d, 'REJECT')}>
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div>
        <div className="flex items-center gap-2 mb-1">
          <div className="font-bold">{showAll ? 'All balances' : `Sellers who owe (${owing.length})`}</div>
          <button type="button" className="text-[#0E7A43] font-semibold" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Only who owe' : 'Show all'}
          </button>
        </div>
        {rows.length === 0 ? (
          <div className="text-[#8A8780]">Nobody owes anything.</div>
        ) : (
          <ul className="divide-y divide-[#EFEDE8] border border-[#EFEDE8] rounded-xl">
            {rows.map((w) => (
              <li key={w.sellerId} className="px-3 py-2 flex flex-wrap items-center gap-2">
                <span className="font-semibold flex-1">{w.shopName}</span>
                {w.paused && <span className="px-2 py-0.5 rounded-full bg-rose-100 border border-rose-300 text-rose-800 font-bold text-[10.5px]">Orders stopped</span>}
                {w.balance < 0 && <span className="text-[#8A8780]">{days(w.negativeSince)} day(s) below zero</span>}
                <span className={`font-bold tabular-nums ${w.balance < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{w.balance < 0 ? `owes ${formatPKR(-w.balance)}` : `advance ${formatPKR(w.balance)}`}</span>
                <button type="button" className="text-[#0E7A43] font-semibold" onClick={() => setAdjust({ ...adjust, sellerId: w.sellerId })}>
                  Correct
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {adjust.sellerId && (
        <div className="p-3 rounded-xl border border-[#E7E5DF] bg-[#FBFBF9] flex flex-wrap items-center gap-2">
          <strong>Correct {data.wallets.find((w) => w.sellerId === adjust.sellerId)?.shopName}:</strong>
          <input className={`${field} w-32`} placeholder="+500 or -200" value={adjust.amount} onChange={(e) => setAdjust({ ...adjust, amount: e.target.value.replace(/[^\d.-]/g, '') })} />
          <input className={`${field} flex-1 min-w-[10rem]`} placeholder="Reason (the seller sees it)" value={adjust.note} onChange={(e) => setAdjust({ ...adjust, note: e.target.value })} />
          <button type="button" disabled={busy === 'adjust'} className="px-3 py-1.5 rounded-md bg-[#141413] text-white font-semibold disabled:opacity-50" onClick={() => void saveAdjust()}>
            Save
          </button>
          <button type="button" className="text-[#6B6963]" onClick={() => setAdjust({ sellerId: '', amount: '', note: '' })}>
            Cancel
          </button>
        </div>
      )}

      {rules && (
        <details className="rounded-xl border border-[#E7E5DF]">
          <summary className="px-3 py-2 cursor-pointer font-semibold">Rules</summary>
          <div className="p-3 grid sm:grid-cols-4 gap-2">
            {(
              [
                ['limit', 'Stop orders at owed (Rs)'],
                ['penalty', 'Penalty (Rs)'],
                ['penaltyDays', 'Penalty after (days below zero)'],
                ['autoDeliverDays', 'Own-courier parcel counts delivered after (days, 0 = never)'],
              ] as [keyof Rules, string][]
            ).map(([k, label]) => (
              <label key={k}>
                <span className="block text-[11.5px] font-semibold mb-1">{label}</span>
                <input className={`${field} w-full`} inputMode="numeric" value={rules[k]} onChange={(e) => setRules({ ...rules, [k]: e.target.value.replace(/\D/g, '') })} />
              </label>
            ))}
            <div className="sm:col-span-4">
              <button type="button" disabled={busy === 'rules'} className="px-3 py-1.5 rounded-md bg-[#0E7A43] text-white font-semibold disabled:opacity-50" onClick={() => void saveRules()}>
                Save rules
              </button>
            </div>
          </div>
        </details>
      )}
    </section>
  );
};
