import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { formatPKR } from '../services/abstractions';
import { downloadCsv } from '../services/csvFile';
import type { ProfitReport } from '../types/profitReport';
import { HelpDot } from './HelpDot';
import { Callout, Empty, Loading, Panel, SegTabs, ui } from './SellerUi';
import { controlled } from '../services/functionSwitches';

// Seller Center → Earnings: what is really left of the sales of a period (server/sellerProfit.ts). Every line comes
// from recorded orders; a cost price that nobody entered is asked for here, never guessed.

type Api = <T = any>(path: string, init?: RequestInit) => Promise<T>;
type Period = 'MONTH' | 'LAST_MONTH' | 'DAYS30' | 'YEAR' | 'CUSTOM';

const PERIODS: { id: Period; label: string }[] = [
  { id: 'MONTH', label: 'This month' },
  { id: 'LAST_MONTH', label: 'Last month' },
  { id: 'DAYS30', label: 'Last 30 days' },
  { id: 'YEAR', label: 'This year' },
  { id: 'CUSTOM', label: 'Choose days' },
];

const pkToday = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
const daysBefore = (day: string, n: number) => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10);
const rangeOf = (p: Exclude<Period, 'CUSTOM'>): { from: string; to: string } => {
  const today = pkToday();
  if (p === 'DAYS30') return { from: daysBefore(today, 29), to: today };
  if (p === 'YEAR') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const first = `${today.slice(0, 8)}01`;
  if (p === 'MONTH') return { from: first, to: today };
  const lastDay = daysBefore(first, 1);
  return { from: `${lastDay.slice(0, 8)}01`, to: lastDay };
};
const niceDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

type Line = { label: string; hint?: string; value: number; total?: boolean };

const linesOf = (r: ProfitReport): Line[] => [
  { label: 'Sales', hint: `${count(r.pieces, 'piece')} in ${count(r.orders.delivered, 'delivered order')}, after your own discounts`, value: r.sales },
  { label: 'Store commission', value: -r.commission },
  ...(r.deliveryKept ? [{ label: 'Delivery fee you kept', hint: 'Parcels you sent yourself. Your courier’s bill is not known here, so take it off yourself.', value: r.deliveryKept }] : []),
  ...(r.otherCorrections ? [{ label: 'Other corrections on orders', value: r.otherCorrections }] : []),
  { label: 'Your earning', value: r.earning, total: true },
  {
    label: 'Cost of goods',
    hint: r.costFromTodayPieces
      ? `Cost price × pieces. For ${count(r.costFromTodayPieces, 'piece')} no cost was saved with the order, so today’s cost price is used.`
      : 'Cost price × pieces',
    value: -r.goodsCost,
  },
  ...(r.returnCharges ? [{ label: 'Return charges', hint: 'Returns that were your side’s fault', value: -r.returnCharges }] : []),
  ...(r.storeCharges ? [{ label: 'Other store charges', hint: 'Penalties, courier’s extra weight and corrections on your balance', value: -r.storeCharges }] : []),
];

const saveCsv = (r: ProfitReport) =>
  downloadCsv(`profit_${r.from}_to_${r.to}.csv`, [
    ['Profit report', `${r.from} to ${r.to}`, 'Orders by the day they were placed, amounts in PKR'],
    [],
    ...linesOf(r).map((l) => [l.label, l.value, l.hint || '']),
    [r.missingCost.length ? 'Profit without the missing costs' : 'Profit', r.profit, r.missingCost.length ? `Cost price missing for ${count(r.missingCost.length, 'product')}` : ''],
    [],
    ['Paid out', r.money.paidOut],
    ['Ready for payout', r.money.ready],
    ['On hold (return period)', r.money.onHold],
    ['Cash you collected', r.money.cashWithSeller],
    ['Still on the way (expected, not in the profit)', r.expected, count(r.orders.onTheWay, 'order')],
    [],
    ['Product', 'Pieces', 'Sales', 'Commission', 'Cost of goods', 'Profit', 'Note'],
    ...r.products.map((p) => [
      p.name,
      p.pieces,
      p.sales,
      p.commission,
      p.goodsCost === null ? '' : p.goodsCost,
      p.profit === null ? '' : p.profit,
      p.missingPieces ? `Cost price missing for ${count(p.missingPieces, 'piece')}` : '',
    ]),
  ]);

const signed = (v: number) => `${v < 0 ? '− ' : ''}${formatPKR(Math.abs(v))}`;

/** The cost price of one product, typed in where it is missed */
const CostInput: React.FC<{ name: string; busy: boolean; onSave: (cost: number) => void }> = ({ name, busy, onSave }) => {
  const [v, setV] = useState('');
  const cost = Number(v.replace(/,/g, ''));
  const ok = cost > 0 && cost <= 10_000_000;
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) onSave(cost);
      }}
    >
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        inputMode="decimal"
        placeholder="Cost of 1 piece"
        aria-label={`Cost price of one piece of ${name}`}
        className={`${ui.field} w-[124px] !py-1.5`}
      />
      <button type="submit" disabled={!ok || busy} className={`${ui.primary} !px-3 !py-1.5`}>
        {busy ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
};

const SellerProfitPanelOpen: React.FC<{ api: Api; showToast: (m: string) => void }> = ({ api, showToast }) => {
  const [period, setPeriod] = useState<Period>('MONTH');
  const [days, setDays] = useState(() => rangeOf('MONTH'));
  const [data, setData] = useState<{ report: ProfitReport; notAllOrders: number } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [all, setAll] = useState(false);
  const asked = useRef(0);

  const load = useCallback(
    async (from: string, to: string) => {
      const n = ++asked.current;
      setError('');
      try {
        const d = await api<{ report: ProfitReport; notAllOrders: number }>(`/api/seller/profit?from=${from}&to=${to}`);
        // Only the newest question counts when the seller changes the days quickly
        if (n === asked.current) setData(d);
      } catch (err: any) {
        if (n === asked.current) setError(err?.message || 'Could not work out your profit.');
      }
    },
    [api]
  );
  const { from, to } = days;
  const daysOk = Boolean(from && to && from <= to);
  useEffect(() => {
    if (daysOk) void load(from, to);
  }, [load, from, to, daysOk]);

  const pick = (p: Period) => {
    setPeriod(p);
    if (p !== 'CUSTOM') setDays(rangeOf(p));
  };
  const saveCost = async (id: string, cost: number) => {
    setSaving(id);
    try {
      await api('/api/seller/products/costs', { method: 'POST', body: JSON.stringify({ items: [{ id, cost }] }) });
      await load(from, to);
    } catch (err: any) {
      showToast(err?.message || 'Could not save the cost price.');
    } finally {
      setSaving('');
    }
  };

  const r = data?.report;
  const missing = r?.missingCost.length || 0;
  const places = r
    ? [
        { label: 'Paid out', value: r.money.paidOut },
        { label: 'Ready for payout', value: r.money.ready },
        { label: 'On hold (return period)', value: r.money.onHold },
        ...(r.money.cashWithSeller ? [{ label: 'Cash you collected', value: r.money.cashWithSeller }] : []),
      ]
    : [];
  const shown = r ? (all ? r.products : r.products.slice(0, 8)) : [];

  return (
    <Panel
      title="Profit report"
      subtitle="What is really left of your sales"
      help={<HelpDot id="seller.earnings.profit" />}
      actions={
        r && r.orders.delivered > 0 ? (
          <button type="button" onClick={() => saveCsv(r)} className={ui.secondary}>
            <Download className="w-4 h-4" /> Download CSV
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4" data-profit>
        <SegTabs value={period} onChange={pick} items={PERIODS} />
        {period === 'CUSTOM' && (
          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label>
              <span className={ui.fieldLabel}>From</span>
              <input type="date" value={from} max={to || undefined} onChange={(e) => setDays((d) => ({ ...d, from: e.target.value }))} className={ui.field} />
            </label>
            <label>
              <span className={ui.fieldLabel}>To</span>
              <input type="date" value={to} min={from || undefined} onChange={(e) => setDays((d) => ({ ...d, to: e.target.value }))} className={ui.field} />
            </label>
            {!daysOk && <span className="pb-2 text-mute">Choose the first and the last day.</span>}
          </div>
        )}

        {error ? (
          <Callout
            tone="warning"
            action={
              <button type="button" onClick={() => void load(from, to)} className={ui.secondary}>
                Try again
              </button>
            }
          >
            {error}
          </Callout>
        ) : !r ? (
          <Loading text="Working out your profit..." rows={2} />
        ) : (
          <>
            <p className="text-xs text-mute">
              Orders placed from {niceDay(r.from)} to {niceDay(r.to)}.
              {r.orders.onTheWay > 0 && ` ${count(r.orders.onTheWay, 'order')} still open: about ${formatPKR(r.expected)} more once delivered (not in the profit).`}
              {r.orders.cameBack > 0 && ` ${r.orders.cameBack} came back.`}
              {r.orders.cancelled > 0 && ` ${r.orders.cancelled} cancelled.`}
            </p>
            {data.notAllOrders > 0 && (
              <Callout tone="warning">
                Your shop has more than {data.notAllOrders} orders. This report reads {data.notAllOrders} of them, so the numbers can be too low.
              </Callout>
            )}

            {r.orders.delivered === 0 ? (
              <Empty icon="📦" title="No delivered orders in these days" text="Your profit shows here as soon as an order is delivered." />
            ) : (
              <>
                <ul className="rounded-xl border border-line divide-y divide-line text-xs" data-profit-lines>
                  {linesOf(r).map((l) => (
                    <li key={l.label} className={`px-3.5 py-2.5 flex items-start justify-between gap-3 ${l.total ? 'bg-page' : ''}`}>
                      <div className="min-w-0">
                        <div className={l.total ? 'font-bold' : 'font-semibold'}>{l.label}</div>
                        {l.hint && <div className="text-2xs text-mute leading-snug">{l.hint}</div>}
                      </div>
                      <span className="font-bold tabular-nums whitespace-nowrap">{signed(l.value)}</span>
                    </li>
                  ))}
                  <li className={`px-3.5 py-3 flex items-center justify-between gap-3 rounded-b-xl ${missing ? 'bg-amber-50' : r.profit < 0 ? 'bg-rose-50' : 'bg-emerald-50'}`}>
                    <div>
                      <div className="text-[14px] font-bold">{missing ? 'Profit without the missing costs' : r.profit < 0 ? 'Loss' : 'Your profit'}</div>
                      {missing > 0 && <div className="text-2xs text-amber-900">Your real profit is lower. Add the cost prices below.</div>}
                    </div>
                    <span
                      data-profit-total
                      className={`text-[20px] font-bold tabular-nums whitespace-nowrap ${missing ? 'text-amber-900' : r.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}
                    >
                      {signed(r.profit)}
                    </span>
                  </li>
                </ul>

                <div>
                  <div className={ui.label}>Where your earning is now</div>
                  <div className="mt-1.5 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    {places.map((p) => (
                      <div key={p.label} className="px-3 py-2 rounded-xl border border-line">
                        <div className="text-2xs text-mute">{p.label}</div>
                        <div className="text-[14px] font-bold tabular-nums">{formatPKR(p.value)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className={ui.label}>Profit of each product</div>
                  <p className="text-2xs text-mute">Sales − commission − cost of goods. Charges and delivery fees are not split over products.</p>
                  <ul className="mt-1.5 rounded-xl border border-line divide-y divide-line text-xs">
                    {shown.map((p) => (
                      <li key={p.productId || p.name} className="px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5" data-profit-product={p.productId}>
                        <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                          <div className="font-semibold line-clamp-2">{p.name}</div>
                          <div className="text-2xs text-mute">
                            {count(p.pieces, 'piece')} · sales {formatPKR(p.sales)}
                            {p.goodsCost !== null && ` · cost ${formatPKR(p.goodsCost)}`}
                          </div>
                        </div>
                        {p.profit === null ? (
                          <CostInput name={p.name} busy={saving === p.productId} onSave={(c) => void saveCost(p.productId, c)} />
                        ) : (
                          <span className={`ml-auto font-bold tabular-nums whitespace-nowrap ${p.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{signed(p.profit)}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {r.products.length > 8 && (
                    <button type="button" onClick={() => setAll((v) => !v)} className={`${ui.secondary} w-full mt-2`}>
                      {all ? 'Show fewer' : `Show all ${r.products.length} products`}
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Panel>
  );
};

export const SellerProfitPanel = controlled('seller.profit', SellerProfitPanelOpen);
