import React, { useEffect, useMemo, useState } from 'react';
import { Package, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatPKR } from '../services/abstractions';
import { OrderTimeline } from './OrderTimeline';
import type { Order } from '../types/store';
import { isDirectSource, normalizeSource } from '../services/productSource';
import { CourierBookBox } from './CourierBookBox';
import { CourierWeightCheck } from './CourierWeightCheck';
import { courierApi } from '../services/courierClient';
import { COURIER_CATALOG } from '../services/courierCatalog';
import { HelpDot } from './HelpDot';
import { Empty } from './SellerUi';

// Admin: every order of every seller, read-only. Sellers confirm, pack and ship their own orders in
// Seller Center; the store only steps in to stop an order (cancel before shipping), or to record a
// return or a refund.

const OPEN = ['PENDING_CONFIRMATION', 'PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED'];
const MOVING = ['SHIPPED', 'OUT_FOR_DELIVERY'];
const CLOSED = ['CANCELLED', 'RETURNED', 'REFUNDED', 'QUOTE_REJECTED', 'QUOTE_EXPIRED'];
const PAGE = 50;

const tone = (s: string) =>
  s === 'DELIVERED'
    ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
    : CLOSED.includes(s)
    ? 'bg-rose-100 text-rose-900 border-rose-400'
    : MOVING.includes(s)
    ? 'bg-sky-100 text-sky-900 border-sky-400'
    : 'bg-amber-100 text-amber-900 border-amber-400';

type Filter = 'OPEN' | 'MOVING' | 'DELIVERED' | 'CLOSED' | 'ALL';

export const AdminOrdersOverview: React.FC = () => {
  const { orders, updateOrderState } = useStore();
  const [filter, setFilter] = useState<Filter>('OPEN');
  const [seller, setSeller] = useState('ALL');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Orders that came in while the database was full: placed by themselves later (server/orderQueue.ts)
  const [queue, setQueue] = useState<{ pending: any[]; problems: any[]; asking?: any[] }>({ pending: [], problems: [] });
  const loadQueue = () => courierApi<any>('/api/admin/order-queue').then(setQueue).catch(() => {});
  useEffect(() => {
    loadQueue();
  }, []);

  // Connected courier accounts ("Book & ship" on orders that are not shipped yet)
  const [couriers, setCouriers] = useState<{ list: Array<{ id: string; label: string }>; def: string | null }>({ list: [], def: null });
  useEffect(() => {
    courierApi<any>('/api/couriers/settings')
      .then((s) =>
        setCouriers({
          list: (s.couriers || []).filter((c: any) => c.enabled).map((c: any) => ({ id: c.id, label: COURIER_CATALOG.find((x) => x.id === c.id)?.label || c.id })),
          def: s.defaultCourier || null,
        })
      )
      .catch(() => {});
  }, []);

  const sellers = useMemo(
    () => Array.from(new Set(orders.map((o) => o.sellerName || 'Store'))).sort((a, b) => a.localeCompare(b)),
    [orders]
  );

  const inFilter = (o: Order, f: Filter) =>
    f === 'ALL' ||
    (f === 'OPEN' && OPEN.includes(o.status)) ||
    (f === 'MOVING' && MOVING.includes(o.status)) ||
    (f === 'DELIVERED' && o.status === 'DELIVERED') ||
    (f === 'CLOSED' && CLOSED.includes(o.status));

  const bySeller = useMemo(() => orders.filter((o) => seller === 'ALL' || (o.sellerName || 'Store') === seller), [orders, seller]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bySeller.filter(
      (o) =>
        inFilter(o, filter) &&
        (!q ||
          [o.orderNumber, o.customerName, o.customerPhone, o.trackingNumber, o.sellerName].some((v) =>
            String(v || '').toLowerCase().includes(q)
          ))
    );
  }, [bySeller, filter, search]);

  const count = (f: Filter) => bySeller.filter((o) => inFilter(o, f)).length;

  const setStatus = async (o: Order, status: 'CANCELLED' | 'RETURNED' | 'REFUNDED', question: string) => {
    if (!window.confirm(question)) return;
    setBusy(o.id);
    try {
      await updateOrderState(o.id, status);
    } finally {
      setBusy(null);
    }
  };

  const filters: [Filter, string][] = [
    ['OPEN', 'To be shipped'],
    ['MOVING', 'On the way'],
    ['DELIVERED', 'Delivered'],
    ['CLOSED', 'Cancelled / returned'],
    ['ALL', 'All'],
  ];

  return (
    <div className="space-y-4 text-ink">
      <div>
        <h1 className="text-2xl font-display font-bold">Orders (all sellers) <HelpDot id="admin.tab.ORDERS" /></h1>
        <p className="text-xs text-soft">
          Sellers confirm, pack and ship their own orders in Seller Center. Here you can follow every order, stop one before it is
          shipped, or record a return or a refund. Stock is restored automatically.
        </p>
      </div>

      {queue.pending.length > 0 && (
        <div className="p-3 bg-sky-50 border border-sky-300 text-xs text-sky-950 space-y-1 rounded-btn">
          <p className="font-semibold">
            {queue.pending.length} order(s) came in while the database was full. They are saved on the store computer and will be placed
            automatically (checked every 5 minutes). <HelpDot id="admin.orderQueue" />
          </p>
          <p>{queue.pending.map((q) => `${q.orderNumbers.join(', ')} (${q.customerName})`).join(' · ')}</p>
          <button
            type="button"
            onClick={() => courierApi('/api/admin/order-queue/retry', { method: 'POST' }).then(() => setTimeout(loadQueue, 15000))}
            className="px-3 py-1.5 border border-sky-500 font-semibold cursor-pointer rounded-btn"
          >
            Try now
          </button>
        </div>
      )}
      {!!queue.asking?.length && (
        <div className="p-3 bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1 rounded-btn">
          <p className="font-semibold">
            {queue.asking.length} waiting order(s) would cost more than the customer agreed to. The customer was asked by e-mail; nothing is
            placed without their yes. <HelpDot id="admin.orderQueue" />
          </p>
          {queue.asking.map((q) => (
            <p key={q.id}>
              {q.orderNumbers.join(', ')} · {q.customerName} · <span className="font-mono">{q.customerPhone}</span> — now PKR {Math.round(q.ask?.total || 0).toLocaleString('en-US')}
              {q.ask?.agreed != null && <>, agreed PKR {Math.round(q.ask.agreed).toLocaleString('en-US')}</>}. {q.ask?.why}
            </p>
          ))}
        </div>
      )}
      {queue.problems.length > 0 && (
        <div className="p-3 bg-rose-50 border border-rose-300 text-xs text-rose-950 space-y-2 rounded-btn">
          <p className="font-semibold">These waiting orders could not be placed later. Please call the customer:</p>
          {queue.problems.map((q) => (
            <div key={q.id} className="flex flex-wrap items-center gap-2">
              <span>
                {q.orderNumbers.join(', ')} · {q.customerName} · <span className="font-mono">{q.customerPhone}</span> — {q.lastError}
              </span>
              <button
                type="button"
                onClick={() => courierApi('/api/admin/order-queue/dismiss', { method: 'POST', body: JSON.stringify({ id: q.id }) }).then(loadQueue)}
                className="px-2 py-1 border border-rose-400 font-semibold cursor-pointer rounded-btn"
              >
                Done
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-soft" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Search order #, customer, phone, tracking or seller"
            className="w-full pl-8 pr-3 py-2 bg-white border border-line-2 text-xs"
          />
        </div>
        <select
          value={seller}
          onChange={(e) => {
            setSeller(e.target.value);
            setShown(PAGE);
          }}
          className="px-3 py-2 bg-white border border-line-2 text-xs"
        >
          <option value="ALL">All sellers</option>
          {sellers.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        {filters.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setFilter(id);
              setShown(PAGE);
            }}
            className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer rounded-btn ${
              filter === id ? 'bg-brand text-white border-brand' : 'bg-white border-line-2 text-ink'
            }`}
          >
            {label} ({count(id)})
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-card bg-white border border-line">
          <Empty icon={<Package className="w-6 h-6" />} title="No orders in this list." text="Choose another list above, or change the words in the search." />
        </div>
      ) : (
        <div className="bg-white border border-line divide-y divide-line rounded-card">
          {visible.slice(0, shown).map((o) => {
            const open = openId === o.id;
            const shipped = MOVING.includes(o.status) || o.status === 'DELIVERED';
            return (
              <div key={o.id} className="text-xs">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : o.id)}
                  className="w-full px-4 py-3 grid grid-cols-2 md:grid-cols-6 gap-2 text-left items-center cursor-pointer hover:bg-black/[0.02]"
                >
                  <span className="font-mono font-bold">{o.orderNumber}</span>
                  <span>
                    <span className={`rounded-full px-2 py-0.5 border text-3xs font-bold ${tone(o.status)}`}>{o.status.replace(/_/g, ' ')}</span>
                    {o.cancelRequest?.status === 'PENDING' && !CLOSED.includes(o.status) && (
                      <span className="ml-1 px-2 py-0.5 border border-rose-300 bg-rose-50 text-rose-800 text-3xs font-bold rounded">Cancel requested</span>
                    )}
                  </span>
                  <span className="truncate">{o.customerName}</span>
                  <span className="truncate text-soft">{o.sellerName || 'Store'}</span>
                  <span className="font-mono">{formatPKR(o.total)}</span>
                  <span className="text-soft">
                    {new Date(o.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}
                  </span>
                </button>
                {open && (
                  <div className="px-4 pb-4 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <div className="font-bold">Customer</div>
                        <div>{o.customerName}</div>
                        <div className="font-mono">{o.customerPhone}</div>
                        <div className="text-soft">{o.shippingAddressSummary}</div>
                      </div>
                      <div>
                        <div className="font-bold">Items</div>
                        {(o.items || []).map((it, i) => (
                          <div key={i}>
                            {it.quantity} × {it.name}
                            {it.variant ? ` (${it.variant})` : ''}{' '}
                            {it.productType && it.productType !== 'PHYSICAL' ? <span className="text-3xs font-bold text-sky-800">[{it.productType}] </span> : null}
                            {it.optionsText ? <span className="text-2xs text-amber-900">· {it.optionsText} </span> : null}
                            {it.bundles?.length ? <span className="text-2xs text-emerald-900">· Bundle: {it.bundles.join(', ')} (−PKR {Number(it.bundleOff || 0).toLocaleString('en-PK')}) </span> : null}
                            {/* Source of the product (admin-only data merged from order_private) */}
                            <span
                              className={`inline-block px-1.5 py-0.5 border text-3xs font-bold ${
                                isDirectSource(it.supplierName) ? 'bg-emerald-50 border-emerald-400 text-emerald-900' : 'bg-violet-100 border-violet-400 text-violet-950'
                              }`}
                            >
                              {isDirectSource(it.supplierName) ? 'Direct seller' : `From ${normalizeSource(it.supplierName)}`}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div>
                        <div className="font-bold">Payment &amp; shipping</div>
                        <div>
                          {o.paymentMethod} · {o.paymentStatus}
                        </div>
                        <div>
                          {o.courierName ? `${o.courierName}: ` : ''}
                          <span className="font-mono">{o.trackingNumber || 'not shipped yet'}</span>
                        </div>
                        {o.cancellationReason && <div className="text-rose-800">Reason: {o.cancellationReason}</div>}
                        {o.cancelRequest && (
                          <div className={o.cancelRequest.status === 'PENDING' ? 'text-rose-800 font-semibold' : 'text-soft'}>
                            Customer cancel request ({o.cancelRequest.status.toLowerCase()}): {o.cancelRequest.reason}
                            {o.cancelRequest.note ? ` — "${o.cancelRequest.note}"` : ''}
                            {o.cancelRequest.reply ? ` · Seller: ${o.cancelRequest.reply}` : ''}
                          </div>
                        )}
                      </div>
                    </div>
                    {!CLOSED.includes(o.status) && (o.courierBooking?.trackingNumber || (!shipped && o.status !== 'PENDING_CONFIRMATION')) && (
                      <CourierBookBox
                        orderId={o.id}
                        couriers={couriers.list}
                        defaultCourier={couriers.def}
                        preferredCourier={(o as any).deliveryCourier}
                        apiBase="/api/couriers"
                        defaultWeightKg={o.shippingCalculationSnapshot?.actualWeightKg || o.shippingCalculationSnapshot?.billableWeightKg}
                        booking={o.courierBooking}
                        onBooked={(p) => updateOrderState(o.id, 'SHIPPED', p.trackingNumber, p.courierName)}
                      />
                    )}
                    {o.courierBooking?.trackingNumber && o.sellerId && o.sellerId !== 'house' && (
                      <CourierWeightCheck orderId={o.id} declaredKg={o.shippingCalculationSnapshot?.actualWeightKg} />
                    )}
                    <OrderTimeline order={o} compact />
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
                      {!shipped && !CLOSED.includes(o.status) && (
                        <button
                          type="button"
                          disabled={busy === o.id}
                          onClick={() => setStatus(o, 'CANCELLED', `Stop (cancel) order ${o.orderNumber}? The seller and the customer will see it as cancelled.`)}
                          className="px-3 py-1.5 border border-rose-500 text-rose-800 font-semibold cursor-pointer disabled:opacity-50 rounded-btn"
                        >
                          Cancel order
                        </button>
                      )}
                      {shipped && (
                        <button
                          type="button"
                          disabled={busy === o.id}
                          onClick={() => setStatus(o, 'RETURNED', `Mark order ${o.orderNumber} as returned? The stock goes back to the seller.`)}
                          className="px-3 py-1.5 border border-black/30 font-semibold cursor-pointer disabled:opacity-50 rounded-btn"
                        >
                          Mark returned
                        </button>
                      )}
                      {(o.paymentStatus === 'PAID' || o.status === 'RETURNED') && o.status !== 'REFUNDED' && (
                        <button
                          type="button"
                          disabled={busy === o.id}
                          onClick={() => setStatus(o, 'REFUNDED', `Record a refund for order ${o.orderNumber}? Send the money to the customer first.`)}
                          className="px-3 py-1.5 border border-black/30 font-semibold cursor-pointer disabled:opacity-50 rounded-btn"
                        >
                          Record refund
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {visible.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="w-full py-2.5 bg-white border border-line-2 text-xs font-bold cursor-pointer rounded-btn"
        >
          Show more ({visible.length - shown} more)
        </button>
      )}
    </div>
  );
};
