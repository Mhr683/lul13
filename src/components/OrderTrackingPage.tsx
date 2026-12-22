import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Lock,
  MapPin,
  MessageCircle,
  Package,
  Receipt,
  Search,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import type { Order, StoreSettings } from '../types/store';
import { OrderTimeline } from './OrderTimeline';
import { OrderDownloads } from './OrderDownloads';
import { OrderChat } from './OrderChat';
import { RateSellerCard } from './RateSellerCard';
import { ReturnRequestCard } from './ReturnRequestCard';
import { OrderCancelBox } from './OrderCancelBox';
import { CardPaymentStatus } from './CardPaymentStatus';
import { OrderPriceQuestion } from './OrderPriceQuestion';
import { tokenForOrder } from '../services/myOrders';
import { linkOrderToken } from '../services/linkSecrets';
import { discountFrom } from '../services/bundles';
import { useStore } from '../context/StoreContext';
import { auth } from '../lib/firebase';
import { AuthModal } from './AuthPanel';

// The customer's order tracking page (#track). One order at a time: a header with the status and the
// seller chat, then progress, items, shipment, address and payment as separate cards. The lookup form
// folds away once an order is open. The order refreshes by itself every minute while the page is visible.

type Nav = (page: 'HOME' | 'CATALOG' | 'REFUND_POLICY') => void;

const STATUS: Record<string, { label: string; tone: string }> = {
  PENDING_CONFIRMATION: { label: 'Order received', tone: 'amber' },
  PENDING: { label: 'Order received', tone: 'amber' },
  QUOTE_REQUESTED: { label: 'Working out delivery cost', tone: 'amber' },
  QUOTE_READY: { label: 'Delivery quote ready', tone: 'amber' },
  QUOTE_ACCEPTED: { label: 'Quote accepted', tone: 'amber' },
  CONFIRMED: { label: 'Confirmed', tone: 'blue' },
  PROCESSING: { label: 'Being prepared', tone: 'blue' },
  PACKED: { label: 'Packed', tone: 'blue' },
  SHIPPED: { label: 'Shipped', tone: 'blue' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', tone: 'blue' },
  DELIVERED: { label: 'Delivered', tone: 'green' },
  CANCELLED: { label: 'Cancelled', tone: 'red' },
  RETURNED: { label: 'Returned', tone: 'red' },
  REFUNDED: { label: 'Refunded', tone: 'red' },
  QUOTE_REJECTED: { label: 'Quote declined', tone: 'red' },
  QUOTE_EXPIRED: { label: 'Quote expired', tone: 'red' },
};
const TONE: Record<string, string> = {
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  blue: 'bg-blue-50 text-blue-800 ring-blue-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  red: 'bg-rose-50 text-rose-800 ring-rose-200',
};
const statusOf = (s: string) => STATUS[s] || { label: s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), tone: 'amber' };

const StatusPill: React.FC<{ status: string; small?: boolean }> = ({ status, small }) => {
  const s = statusOf(status);
  const Icon = s.tone === 'green' ? CheckCircle2 : s.tone === 'red' ? XCircle : s.tone === 'blue' ? Truck : Clock3;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full ring-1 font-semibold whitespace-nowrap ${small ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'} ${TONE[s.tone]}`}>
      <Icon className={small ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      {s.label}
    </span>
  );
};

const Card: React.FC<{ title?: string; icon?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }> = ({
  title,
  icon,
  right,
  children,
  className = '',
}) => (
  <section className={`bg-white border border-black/[0.08] rounded-2xl ${className}`}>
    {title && (
      <div className="px-4 sm:px-5 pt-4 pb-3 flex items-center gap-2 border-b border-black/[0.06]">
        {icon && <span className="text-[#6B6963]">{icon}</span>}
        <h3 className="flex-1 text-sm font-semibold text-[#141413]">{title}</h3>
        {right}
      </div>
    )}
    <div className="p-4 sm:p-5">{children}</div>
  </section>
);

export const OrderTrackingPage: React.FC<{
  settings: StoreSettings;
  onNavigate: Nav;
  initialOrderNumber?: string;
  initialPhone?: string;
  initialToken?: string;
}> = ({ settings, onNavigate, initialOrderNumber = '', initialPhone = '', initialToken = '' }) => {
  const cleanWa = String(settings.whatsappNumber || settings.helplineWhatsApp || '').replace(/[^0-9]/g, '');

  // Orders belong to the signed-in account that placed them: signed out, nothing is shown
  // (server/orderAccess.ts checks the same on every request)
  const { firebaseUser, authReady, orders: accountOrders } = useStore() as any;
  const uid: string = firebaseUser?.uid || '';
  const [loginOpen, setLoginOpen] = useState(false);

  const [orderInput, setOrderInput] = useState(initialOrderNumber);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [related, setRelated] = useState<Array<{ orderNumber: string; status: string; total: number; createdAt: string }>>([]);
  const [copied, setCopied] = useState(false);
  const [showLookup, setShowLookup] = useState(false);
  const lastRef = useRef<{ order: string; token: string } | null>(null);

  const track = async (orderRef: string, silent = false, tokenRef = '') => {
    if (!orderRef.trim()) {
      setError('Please enter your order number (e.g. ORD-104928).');
      return;
    }
    if (!auth.currentUser) {
      setLoginOpen(true);
      return;
    }
    // Orders from before login was required also need the private token from their e-mail link
    const token = tokenRef || tokenForOrder(orderRef.trim().toUpperCase()) || linkOrderToken(orderRef);
    lastRef.current = { order: orderRef, token };
    if (!silent) setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('order', orderRef.trim().toUpperCase());
      if (token) params.set('token', token);
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch(`/api/orders/track?${params.toString()}`, { headers: { Authorization: `Bearer ${idToken}` } });
      const data = await res.json();
      if (res.status === 401) {
        setOrder(null);
        setLoginOpen(true);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'We could not find this order in your account.');
      setOrder(data.order);
      setRelated(Array.isArray(data.relatedOrders) ? data.relatedOrders : []);
      if (!silent) {
        setShowLookup(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err: any) {
      // A failed background refresh keeps showing the last known status
      if (silent) return;
      setError(err.message || 'We could not find this order in your account.');
      setOrder(null);
    } finally {
      setLoading(false);
    }
  };

  // Signed out (or another account signed in): forget the order on screen
  useEffect(() => {
    if (!uid) {
      setOrder(null);
      setRelated([]);
    }
  }, [uid]);

  // Open the order given in the link straight away (once signed in)
  useEffect(() => {
    if (!authReady) return;
    if (initialOrderNumber.trim()) {
      setOrderInput(initialOrderNumber.trim());
      if (uid) track(initialOrderNumber.trim(), false, initialToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOrderNumber, initialToken, uid, authReady]);

  // Keep the open order live: re-check every minute while the page is visible
  useEffect(() => {
    if (!order) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && lastRef.current) {
        const l = lastRef.current;
        track(l.order, true, l.token);
      }
    }, 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.orderNumber]);

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const money = (n: number | undefined) => `${order?.currency || 'PKR'} ${Math.round(Number(n) || 0).toLocaleString('en-PK')}`;
  const tokenOf = (o: Order, key: 'orderAccessToken' | 'reviewToken') =>
    (o as any)[key] || lastRef.current?.token || tokenForOrder(o.orderNumber) || '';
  const refresh = () => lastRef.current && track(lastRef.current.order, true, lastRef.current.token);
  const openOther = (orderNumber: string) => {
    setOrderInput(orderNumber);
    track(orderNumber, false, tokenForOrder(orderNumber) || '');
  };

  const lookupForm = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        track(orderInput);
      }}
      className="flex flex-col sm:flex-row gap-3 sm:items-end"
    >
      <label className="block flex-1">
        <span className="block text-xs font-medium text-[#444340] mb-1">Order number</span>
        <input
          type="text"
          required
          value={orderInput}
          onChange={(e) => setOrderInput(e.target.value.toUpperCase())}
          placeholder="ORD-104928"
          className="w-full h-11 px-3.5 bg-white border border-black/20 rounded-xl text-sm font-mono uppercase focus:border-[#141413] focus:outline-none"
        />
      </label>
      <button
        type="submit"
        disabled={loading || !orderInput.trim()}
        className="w-full sm:w-auto h-11 px-6 bg-[#141413] hover:bg-[#2A2A28] disabled:opacity-40 text-white font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        <Search className="w-4 h-4" />
        {loading ? 'Finding your order...' : 'Track order'}
      </button>
    </form>
  );

  const errorBox = error && (
    <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-sm flex items-start gap-2.5">
      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
      <div>
        <p className="font-medium">{error}</p>
        <p className="text-xs text-rose-700 mt-0.5">Only orders placed with this account show here. Need help? Ask us on WhatsApp.</p>
      </div>
    </div>
  );

  // This account's other orders (live from the account, plus what the server listed), newest first
  const mine = new Map<string, { orderNumber: string; createdAt: string; status: string; total: number }>();
  for (const o of (accountOrders || []) as Order[]) {
    if (uid && o.userId === uid) mine.set(o.orderNumber, { orderNumber: o.orderNumber, createdAt: o.createdAt, status: o.status, total: Number(o.total) || 0 });
  }
  for (const r of related) if (!mine.has(r.orderNumber)) mine.set(r.orderNumber, r);
  const otherOrders = [...mine.values()]
    .filter((o) => o.orderNumber !== order?.orderNumber)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 20);

  const orderList = (list: typeof otherOrders) => (
    <ul className="divide-y divide-black/[0.06] -my-2">
      {list.map((o) => (
        <li key={o.orderNumber}>
          <button
            type="button"
            onClick={() => openOther(o.orderNumber)}
            className="w-full py-3 flex items-center gap-3 text-left cursor-pointer group"
          >
            <span className="w-9 h-9 rounded-lg bg-[#F3F2EE] flex items-center justify-center shrink-0">
              <Package className="w-4 h-4 text-[#6B6963]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block font-mono text-sm font-semibold text-[#141413]">{o.orderNumber}</span>
              <span className="block text-xs text-[#6B6963]">
                {new Date(o.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                {o.total > 0 && ` · PKR ${Math.round(o.total).toLocaleString('en-PK')}`}
              </span>
            </span>
            {o.status && <StatusPill status={o.status} small />}
            <ChevronRight className="w-4 h-4 text-[#9A9893] group-hover:text-[#141413] shrink-0" />
          </button>
        </li>
      ))}
    </ul>
  );

  // no number yet (settings still loading) = a link that does nothing, never somebody else's number
  const waHelp = (o?: Order | null) =>
    cleanWa
      ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(
          o
            ? `Assalam-o-Alaikum! I am checking on my order #${o.orderNumber}.${o.trackingNumber ? ` Tracking: ${o.trackingNumber}.` : ''} Please give me an update.`
            : `Assalam-o-Alaikum! I need help tracking my order.`
        )}`
      : undefined;

  return (
    <div data-clarity-mask="true" className="min-h-screen bg-[#F5F4F0] text-[#141413]">
      {/* Slim page bar */}
      <div className="bg-white border-b border-black/[0.08]">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-3 flex items-center gap-3 text-xs">
          <nav className="flex-1 min-w-0 flex items-center gap-1.5 text-[#787774]">
            <button onClick={() => onNavigate('HOME')} className="hover:text-[#141413] cursor-pointer">
              Home
            </button>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[#141413] font-semibold truncate">Track order</span>
          </nav>
          <a
            href={waHelp(order)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-black/15 text-[#141413] font-medium hover:border-[#141413]"
          >
            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden sm:inline">Help on WhatsApp</span>
            <span className="sm:hidden">Help</span>
          </a>
        </div>
      </div>

      <div className="max-w-[1180px] mx-auto px-3 sm:px-6 py-5 sm:py-8">
        {authReady && !uid ? (
          /* ---------- Signed out: orders are only shown inside the buyer's own account ---------- */
          <div className="max-w-md mx-auto">
            <section className="bg-white border border-black/[0.08] rounded-2xl p-6 sm:p-8 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#141413] text-white flex items-center justify-center">
                <Lock className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-2xl font-display font-medium">Log in to see your orders</h1>
                <p className="text-sm text-[#6B6963]">
                  Your orders, tracking and seller chat are kept private in your account. Log in with the account you ordered with.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="w-full h-11 bg-[#141413] hover:bg-[#2A2A28] text-white font-semibold text-sm rounded-xl cursor-pointer"
              >
                Log in / Sign up
              </button>
            </section>
          </div>
        ) : !order ? (
          /* ---------- No order open: pick one of this account's orders ---------- */
          <div className="max-w-xl mx-auto space-y-4">
            <div className="text-center space-y-1.5 pb-2">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#141413] text-white flex items-center justify-center">
                <Truck className="w-7 h-7" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-medium">Track your order</h1>
              <p className="text-sm text-[#6B6963]">See where your parcel is, chat with the seller and get help.</p>
            </div>
            {loading && <p className="text-center text-sm text-[#6B6963]">Opening your order...</p>}
            {otherOrders.length > 0 && (
              <Card title="Your orders" icon={<Package className="w-4 h-4" />}>
                {orderList(otherOrders)}
              </Card>
            )}
            {otherOrders.length === 0 && !loading && (
              <p className="text-center text-sm text-[#6B6963]">No orders in this account yet.</p>
            )}
            <Card title="Find an order by number" icon={<Search className="w-4 h-4" />}>
              {lookupForm}
            </Card>
            {errorBox}
          </div>
        ) : (
          /* ---------- One order open ---------- */
          <div className="space-y-4">
            {(order as any).priceQuestion && (
              <OrderPriceQuestion key={(order as any).priceQuestion.at} orderNumber={order.orderNumber} token={lastRef.current?.token || ''} question={(order as any).priceQuestion} onAnswered={refresh} />
            )}
            {/* Order header */}
            <section className="bg-white border border-black/[0.08] rounded-2xl p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-6">
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-lg sm:text-2xl font-semibold font-mono tracking-tight">#{order.orderNumber}</h1>
                    <StatusPill status={order.status} />
                  </div>
                  <p className="text-xs sm:text-sm text-[#6B6963]">
                    Placed on {new Date(order.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })}
                    {order.sellerName && (
                      <>
                        {' · '}
                        <Store className="inline w-3.5 h-3.5 -mt-0.5" /> Sold by <strong className="text-[#141413] font-medium">{order.sellerName}</strong>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-1 pt-1 sm:pt-0 border-t sm:border-0 border-black/[0.06]">
                  <span className="text-xs text-[#6B6963]">Order total</span>
                  <span className="text-lg sm:text-xl font-semibold tabular-nums">{money(order.total)}</span>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-stretch">
                {/* The seller chat opens as its own full panel */}
                <OrderChat key={order.orderNumber} mode="customer" orderNumber={order.orderNumber} token={tokenOf(order, 'orderAccessToken')} />
                <button
                  type="button"
                  onClick={() => setShowLookup((v) => !v)}
                  className="h-11 md:h-auto px-4 rounded-xl border border-black/15 text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer hover:border-[#141413]"
                >
                  <Search className="w-4 h-4" /> Track another order
                  <ChevronDown className={`w-4 h-4 transition-transform ${showLookup ? 'rotate-180' : ''}`} />
                </button>
              </div>
              {showLookup && (
                <div className="mt-4 pt-4 border-t border-black/[0.06] space-y-3">
                  {lookupForm}
                  {errorBox}
                  {otherOrders.length > 0 && (
                    <div className="pt-2">
                      <div className="text-xs font-medium text-[#6B6963] mb-2">Or pick one of your orders</div>
                      {orderList(otherOrders)}
                    </div>
                  )}
                </div>
              )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              {/* Main column */}
              <div className="lg:col-span-2 space-y-4 min-w-0">
                {/* Back from the card payment page: shows whether the payment went through */}
                {order.paymentMethod === 'CARD' && order.checkoutId && tokenOf(order, 'orderAccessToken') && (
                  <CardPaymentStatus
                    checkoutId={order.checkoutId}
                    token={tokenOf(order, 'orderAccessToken')}
                    onPaid={() => order.paymentStatus !== 'PAID' && refresh()}
                  />
                )}

                <Card title="Order progress" icon={<Truck className="w-4 h-4" />}>
                  <OrderTimeline order={order} />
                  {/* Cancel within the free-cancel time, or ask the seller (src/services/cancelPolicy.ts) */}
                  <div className="mt-4 empty:hidden">
                    <OrderCancelBox key={order.orderNumber} order={order} token={tokenOf(order, 'orderAccessToken')} onDone={() => refresh()} />
                  </div>
                </Card>

                <OrderDownloads order={order} />

                {order.status === 'DELIVERED' && (
                  <RateSellerCard
                    orderNumber={order.orderNumber}
                    token={tokenOf(order, 'reviewToken')}
                    sellerId={(order as any).sellerId}
                    sellerName={(order as any).sellerName}
                  />
                )}

                {['DELIVERED', 'RETURNED', 'REFUNDED'].includes(order.status) && (
                  <ReturnRequestCard order={order} token={tokenOf(order, 'reviewToken')} onPolicy={() => onNavigate('REFUND_POLICY')} />
                )}

                {Array.isArray(order.items) && order.items.length > 0 && (
                  <Card title={`Items (${order.items.reduce((n, i) => n + (Number(i.quantity) || 0), 0)})`} icon={<Package className="w-4 h-4" />}>
                    <ul className="divide-y divide-black/[0.06] -my-3">
                      {order.items.map((item, idx) => (
                        <li key={idx} className="py-3 flex items-center gap-3">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#F3F2EE] overflow-hidden shrink-0 flex items-center justify-center">
                            {item.image ? (
                              <img src={item.image} alt={item.name} loading="lazy" className="w-full h-full object-cover" />
                            ) : (
                              <Package className="w-6 h-6 text-[#B5B3AD]" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-[#141413] line-clamp-2">{item.name}</div>
                            <div className="text-xs text-[#6B6963] mt-0.5">
                              {item.variant ? `${item.variant} · ` : ''}
                              {item.quantity} × {money(item.price)}
                            </div>
                          </div>
                          <div className="text-sm font-semibold tabular-nums whitespace-nowrap shrink-0">{money(Number(item.price) * Number(item.quantity))}</div>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </div>

              {/* Side column (sticky on big screens) */}
              <aside className="space-y-4 min-w-0 lg:sticky lg:top-4">
                <Card title="Shipment" icon={<Truck className="w-4 h-4" />}>
                  <div className="space-y-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#6B6963]">Courier</span>
                      <span className="font-medium text-right">{order.courierName || 'Not assigned yet'}</span>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[#6B6963]">Tracking number</span>
                      {order.trackingNumber ? (
                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F5F4F0] border border-black/[0.06]">
                          <span className="flex-1 font-mono font-semibold break-all">{order.trackingNumber}</span>
                          <button
                            type="button"
                            onClick={() => copy(order.trackingNumber || '')}
                            className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-[#141413] hover:text-emerald-700 cursor-pointer"
                          >
                            {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            {copied ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs text-[#6B6963]">You get it as soon as the seller hands the parcel to the courier.</p>
                      )}
                    </div>
                    {['SHIPPED', 'OUT_FOR_DELIVERY'].includes(order.status) && (
                      <p className="text-xs text-blue-900 bg-blue-50 rounded-xl px-3 py-2">
                        Your parcel is with {order.courierName || 'the courier'}. The rider will call you before delivery.
                      </p>
                    )}
                  </div>
                </Card>

                <Card title="Delivery address" icon={<MapPin className="w-4 h-4" />}>
                  <p className="text-sm text-[#141413] leading-relaxed break-words">
                    {order.customerName && <strong className="block font-medium">{order.customerName}</strong>}
                    {order.shippingAddressSummary || 'Delivery address on file.'}
                  </p>
                </Card>

                <Card title="Payment" icon={<Receipt className="w-4 h-4" />}>
                  <dl className="space-y-1.5 text-sm">
                    {Number(order.subtotal) > 0 && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#6B6963]">Subtotal</dt>
                        <dd className="tabular-nums">{money(order.subtotal)}</dd>
                      </div>
                    )}
                    {order.shippingFee !== undefined && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#6B6963]">Delivery</dt>
                        <dd className="tabular-nums">{Number(order.shippingFee) > 0 ? money(order.shippingFee) : 'Free'}</dd>
                      </div>
                    )}
                    {Number(order.discount) > 0 && (
                      <div className="flex justify-between gap-3 text-emerald-700">
                        <dt className="min-w-0 break-words">Discount{discountFrom(order as any) ? ` (${discountFrom(order as any)})` : ''}</dt>
                        <dd className="tabular-nums">-{money(order.discount)}</dd>
                      </div>
                    )}
                    {Number(order.tax) > 0 && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-[#6B6963]">Tax</dt>
                        <dd className="tabular-nums">{money(order.tax)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-3 pt-2 mt-1 border-t border-black/[0.06] font-semibold">
                      <dt>Total</dt>
                      <dd className="tabular-nums">{money(order.total)}</dd>
                    </div>
                    <div className="flex justify-between gap-3 pt-1">
                      <dt className="text-[#6B6963]">Method</dt>
                      <dd>{order.paymentMethod === 'COD' ? 'Cash on delivery' : String(order.paymentMethod || 'COD').replace(/_/g, ' ')}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6B6963]">Status</dt>
                      <dd className={`font-medium ${order.paymentStatus === 'PAID' ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {order.paymentStatus === 'PAID'
                          ? 'Paid'
                          : order.paymentMethod === 'COD'
                          ? 'Pay when it arrives'
                          : String(order.paymentStatus || 'Pending').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}
                      </dd>
                    </div>
                  </dl>
                </Card>

                <a
                  href={waHelp(order)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 p-4 bg-white border border-black/[0.08] rounded-2xl hover:border-emerald-600 transition"
                >
                  <span className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-5 h-5" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold">Need help with this order?</span>
                    <span className="block text-xs text-[#6B6963]">Our support team on WhatsApp</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#9A9893] shrink-0" />
                </a>
              </aside>
            </div>
          </div>
        )}
      </div>
      <AuthModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={() => setLoginOpen(false)}
        subtitle="Log in with the account you ordered with to see your orders."
      />
    </div>
  );
};
