import React, { useCallback, useEffect, useState } from 'react';
import { formatPKR } from '../services/abstractions';
import { HelpDot } from './HelpDot';
import { Callout, HowItWorks, Panel, chipTone, ui } from './SellerUi';
import { useOff } from '../services/functionSwitches';

// Seller Center → Earnings: the commission balance (server/sellerWallet.ts). Dues of COD orders the
// seller sent with their own courier (the cash reached the seller), deposits with a transfer
// screenshot, penalties, and how much more can be owed before new orders stop.

type Api = <T = any>(path: string, init?: RequestInit) => Promise<T>;

type Wallet = {
  balance: number;
  rules: { limit: number; penalty: number; penaltyDays: number; autoDeliverDays: number };
  paused: boolean;
  negativeSince: string | null;
  roomLeft: number;
  entries: { id: string; type: string; amount: number; note: string; orderNumber?: string; balanceAfter: number; createdAt: string }[];
  deposits: { id: string; amount: number; approvedAmount?: number; reference: string; method?: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; decisionNote?: string; createdAt: string }[];
  payTo: { label: string; lines: string[] }[];
};

const TYPE_LABEL: Record<string, string> = {
  COMMISSION: 'Store share',
  REVERSAL: 'Returned order',
  DEPOSIT: 'Deposit',
  PENALTY: 'Penalty',
  PAYOUT: 'From payout',
  ADJUST: 'Correction',
  COURIER_WEIGHT: 'Courier extra (wrong weight)',
};
const STATUS_TONE: Record<string, string> = { PENDING: chipTone.amber, APPROVED: chipTone.green, REJECTED: chipTone.red };
const STATUS_LABEL: Record<string, string> = { PENDING: 'Waiting for the store', APPROVED: 'Approved', REJECTED: 'Not approved' };

const date = (s: string) => new Date(s).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const SellerWalletPanel: React.FC<{ api: Api; showToast: (m: string) => void }> = ({ api, showToast }) => {
  const noDeposits = useOff('seller.wallet'); // Admin → Control
  const [w, setW] = useState<Wallet | null>(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [shot, setShot] = useState<{ ref: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<Wallet>('/api/seller/wallet')
      .then(setW)
      .catch((err) => showToast(err.message));
  }, [api, showToast]);
  useEffect(load, [load]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) return showToast('The picture is too large (8 MB at most).');
    setBusy(true);
    try {
      const r = await api<{ ref: string }>('/api/seller/wallet/upload', { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
      setShot({ ref: r.ref, name: file.name });
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      await api('/api/seller/wallet/deposits', {
        method: 'POST',
        body: JSON.stringify({ amount: Number(amount), method, reference: reference.trim(), note, screenshotRef: shot?.ref || '' }),
      });
      showToast('Sent. The store checks it and adds it to your balance.');
      setOpen(false);
      setAmount('');
      setReference('');
      setNote('');
      setShot(null);
      load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!w) return null;
  const owed = w.balance < 0;
  const pending = w.deposits.filter((d) => d.status === 'PENDING');

  return (
    <Panel
      title="Commission balance"
      subtitle="For orders you send with your own courier or supplier (the cash comes to you)"
      help={<HelpDot id="seller.wallet" />}
      actions={
        <button type="button" className={ui.primary} onClick={() => setOpen((v) => !v)}>
          {open ? 'Close' : 'Deposit'}
        </button>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <div>
            <div className={ui.label}>{owed ? 'You owe the store' : 'Your advance'}</div>
            <div className={`text-2xl font-bold tabular-nums ${owed ? 'text-rose-700' : 'text-emerald-700'}`}>{formatPKR(Math.abs(w.balance))}</div>
          </div>
          {pending.length > 0 && (
            <div className="text-amber-900">
              {pending.length} deposit{pending.length > 1 ? 's' : ''} ({formatPKR(pending.reduce((s, d) => s + Number(d.amount), 0))}) waiting for the store
            </div>
          )}
        </div>

        {w.paused ? (
          <Callout tone="danger">
            <strong>New orders are stopped.</strong> You owe {formatPKR(Math.abs(w.balance))} (limit {formatPKR(w.rules.limit)}). Customers can order from your shop again as soon as
            your deposit is approved.
          </Callout>
        ) : owed ? (
          <Callout tone="warning">
            You can owe {formatPKR(w.roomLeft)} more; at {formatPKR(w.rules.limit)} owed, new orders stop.
            {w.rules.penalty > 0 && ` If the balance stays below zero for more than ${w.rules.penaltyDays} days, Rs ${w.rules.penalty} penalty is added (again every ${w.rules.penaltyDays} days).`}
          </Callout>
        ) : (
          <Callout tone="success">
            {w.balance > 0
              ? `You have ${formatPKR(w.balance)} extra for the store's share of your own-courier / dropshipping orders. After that you can still owe up to ${formatPKR(w.rules.limit)} before new orders stop.`
              : `Nothing owed. You can owe up to ${formatPKR(w.rules.limit)} before new orders stop; a deposit in advance keeps your shop safe.`}
          </Callout>
        )}

        {open && noDeposits && <div className="p-3 rounded-xl border border-line bg-page">The store takes no new deposits here for now. Please write to the store in Messages.</div>}
        {open && !noDeposits && (
          <div className="p-3 rounded-xl border border-line bg-page space-y-3">
            <div className="font-semibold">1. Send the money to the store</div>
            {w.payTo.length === 0 ? (
              <div className="text-mute">The store has not added its bank details yet. Ask the store in Messages.</div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {w.payTo.map((p) => (
                  <div key={p.label} className="p-2.5 rounded-lg bg-white border border-line">
                    <div className="font-bold">{p.label}</div>
                    {p.lines.map((l) => (
                      <div key={l} className="font-mono text-xs select-all">
                        {l}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
            <div className="font-semibold">2. Tell the store (with the screenshot)</div>
            <div className="grid sm:grid-cols-2 gap-2">
              <label>
                <span className={ui.fieldLabel}>Amount sent (Rs)</span>
                <input className={ui.input} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="e.g. 2000" />
              </label>
              <label>
                <span className={ui.fieldLabel}>Sent with</span>
                <select className={ui.input} value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="">Choose</option>
                  {[...w.payTo.map((p) => p.label), 'JazzCash', 'Easypaisa', 'Other'].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className={ui.fieldLabel}>Transaction ID (TID)</span>
                <input className={`${ui.input} font-mono`} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="From your bank / app receipt" />
              </label>
              <label>
                <span className={ui.fieldLabel}>Screenshot of the transfer</span>
                <input type="file" accept="image/*,application/pdf" className="text-xs" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
                {shot && <span className="block mt-1 text-emerald-800 font-semibold">✓ {shot.name}</span>}
              </label>
            </div>
            <label className="block">
              <span className={ui.fieldLabel}>Note (optional)</span>
              <input className={ui.input} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button type="button" className={ui.primary} disabled={busy || !(Number(amount) >= 100) || reference.trim().length < 4 || !shot} onClick={submit}>
              {busy ? 'Please wait...' : 'Send for approval'}
            </button>
          </div>
        )}

        {w.deposits.length > 0 && (
          <div>
            <div className={`${ui.label} mb-1`}>Your deposits</div>
            <ul className="divide-y divide-line border border-line rounded-xl">
              {w.deposits.map((d) => (
                <li key={d.id} className="px-3 py-2 flex flex-wrap items-center gap-2">
                  <span className="font-bold tabular-nums">{formatPKR(d.approvedAmount ?? d.amount)}</span>
                  <span className="font-mono text-mute">TID {d.reference}</span>
                  <span className={`${ui.chip} ${STATUS_TONE[d.status]}`}>{STATUS_LABEL[d.status]}</span>
                  {d.decisionNote && <span className="text-mute">{d.decisionNote}</span>}
                  <span className="ml-auto text-mute">{date(d.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {w.entries.length > 0 && (
          <div>
            <div className={`${ui.label} mb-1`}>History</div>
            <ul className="divide-y divide-line border border-line rounded-xl">
              {w.entries.map((e) => (
                <li key={e.id} className="px-3 py-2 flex flex-wrap items-center gap-2">
                  <span className="font-semibold w-28">{TYPE_LABEL[e.type] || e.type}</span>
                  <span className="flex-1 min-w-[10rem] text-mute">{e.note}</span>
                  <span className={`font-bold tabular-nums ${e.amount < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {e.amount < 0 ? '− ' : '+ '}
                    {formatPKR(Math.abs(e.amount))}
                  </span>
                  <span className="text-mute tabular-nums w-24 text-right">= {formatPKR(e.balanceAfter)}</span>
                  <span className="text-mute w-28 text-right">{date(e.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <HowItWorks title="How the commission balance works">
          <p>With “Book &amp; ship” the store's courier collects the cash and the store pays you after delivery. Nothing comes here.</p>
          <p>
            When you (or your supplier, e.g. Oshi) send a Cash on Delivery parcel with your own courier, the customer's cash comes to you. On delivery the store's share
            (commission) is taken from this balance.
          </p>
          <p>
            Deposit in advance so it never goes below zero. At {formatPKR(w.rules.limit)} owed, customers cannot order from your shop until you pay. A negative balance is
            also taken off your next payout.
          </p>
          {w.rules.autoDeliverDays > 0 && (
            <p>
              A parcel sent with your own courier that is not marked delivered (or coming back) within {w.rules.autoDeliverDays} days counts as delivered.
            </p>
          )}
        </HowItWorks>
      </div>
    </Panel>
  );
};
