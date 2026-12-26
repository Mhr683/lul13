import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, CheckCircle2, XCircle, Ban, Wallet } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { auth } from '../lib/firebase';
import { formatPKR } from '../services/abstractions';
import type { SellerShop, SellerPrivate, SellerPayout } from '../types/store';
import { SellerAvatar } from './SellerAvatar';
import { AdminSellerDetail, HEALTH_STYLE } from './AdminSellerDetail';
import { payoutSummary } from '../services/vendorRules';
import { ALL_WORLD_COUNTRIES } from '../services/addressAndPaymentVerification';
import { HelpDot } from './HelpDot';
import { AdminSellerBalances } from './AdminSellerBalances';
import { breakState, dayText } from '../services/shopBreak';

// Admin: marketplace sellers from any country (applications, approval, suspension, commission) and payouts.

const countryName = (iso: string) => {
  const c = ALL_WORLD_COUNTRIES.find((x) => x.isoCode === String(iso || '').toUpperCase());
  return c ? `${c.flag} ${c.name}` : iso;
};

type AdminSeller = SellerShop & {
  privateData: SellerPrivate | null;
  summary: { pending: number; available: number; paid: number; commission: number };
  productCount: number;
  overview: null | {
    health: { level: 'GREEN' | 'YELLOW' | 'RED'; score: number; reason: string };
    counts: { total: number; new: number; toPack: number; packed: number; inTransit: number; delivered: number; cancelled: number; returned: number; refunded: number };
    unitsSold: number;
    sales: number;
    lateToShip: number;
  };
};

async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  // Wait until Firebase has restored the saved sign-in: right after the app opens (often on a fast
  // laptop) the request otherwise went out without the admin's token and failed
  await auth.authStateReady();
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Something went wrong.');
  return data as T;
}

const SELLERS_CACHE_KEY = 'admin_sellers_cache_v1';

const tone: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-900 border-amber-400',
  APPROVED: 'bg-emerald-100 text-emerald-900 border-emerald-400',
  REJECTED: 'bg-rose-100 text-rose-900 border-rose-400',
  SUSPENDED: 'bg-slate-200 text-slate-900 border-slate-500',
};

export const AdminSellersPanel: React.FC = () => {
  const { showToast, settings, updateStoreSettings } = useStore();
  const [sellers, setSellers] = useState<AdminSeller[] | null>(null);
  const [defaultCommission, setDefaultCommission] = useState<number>(10);
  const [payouts, setPayouts] = useState<SellerPayout[]>([]);
  const [filter, setFilter] = useState<'PENDING' | 'APPROVED' | 'OTHER' | 'ALL'>('PENDING');
  const [busy, setBusy] = useState<string | null>(null);
  const [commissionDraft, setCommissionDraft] = useState('');
  const [search, setSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState<'ALL' | 'GREEN' | 'YELLOW' | 'RED'>('ALL');
  const [detailId, setDetailId] = useState<string | null>(null);

  // The last list that loaded is kept on this device and shown when the database cannot answer
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    try {
      // The payouts list failing must not hide the sellers
      const [s, p] = await Promise.all([api('/api/admin/sellers'), api('/api/admin/payouts').catch(() => ({ payouts: [] }))]);
      setSellers(s.sellers);
      setDefaultCommission(s.defaultCommission);
      setCommissionDraft(String(s.defaultCommission));
      setPayouts(p.payouts);
      setSavedAt(null);
      setLoadError('');
      try {
        localStorage.setItem(
          SELLERS_CACHE_KEY,
          JSON.stringify({ at: new Date().toISOString(), sellers: s.sellers, defaultCommission: s.defaultCommission, payouts: p.payouts })
        );
      } catch {}
    } catch (err: any) {
      showToast(err.message);
      setLoadError(err.message || '');
      let cached: any = null;
      try {
        cached = JSON.parse(localStorage.getItem(SELLERS_CACHE_KEY) || 'null');
      } catch {}
      if (cached?.sellers) {
        setSellers(cached.sellers);
        setDefaultCommission(cached.defaultCommission ?? 10);
        setCommissionDraft(String(cached.defaultCommission ?? 10));
        setPayouts(cached.payouts || []);
        setSavedAt(cached.at);
      } else {
        setSellers((prev) => prev || []);
        setSavedAt('never');
      }
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (sellers && filter === 'PENDING' && !sellers.some((s) => s.status === 'PENDING') && sellers.length > 0) setFilter('APPROVED');
  }, [sellers]); // eslint-disable-line react-hooks/exhaustive-deps

  // Search by shop / owner name, email, phone or city (e.g. the shop a complaint is about)
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = sellers || [];
    if (q) {
      list = list.filter((s) =>
        [s.shopName, s.ownerName, s.ownerEmail, s.phone, s.city].some((v) => String(v || '').toLowerCase().includes(q))
      );
    } else if (filter === 'OTHER') list = list.filter((s) => s.status === 'REJECTED' || s.status === 'SUSPENDED');
    else if (filter !== 'ALL') list = list.filter((s) => s.status === filter);
    if (healthFilter !== 'ALL') list = list.filter((s) => s.overview?.health.level === healthFilter);
    return list;
  }, [sellers, filter, search, healthFilter]);

  const shopById = useMemo(() => new Map((sellers || []).map((s) => [s.id, s.shopName])), [sellers]);

  const update = async (s: AdminSeller, body: Record<string, any>, done: string) => {
    setBusy(s.id);
    try {
      const r = await api(`/api/admin/sellers/${encodeURIComponent(s.id)}`, { method: 'POST', body: JSON.stringify(body) });
      showToast(done + (r.changedProducts ? ` (${r.changedProducts} product${r.changedProducts === 1 ? '' : 's'})` : ''));
      await load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(null);
    }
  };

  const payout = async (s: AdminSeller) => {
    const reference = window.prompt(
      `Send ${formatPKR(s.summary.available)} to ${s.shopName}.\n\n` +
        `Pay to: ${payoutSummary(s.privateData?.payout, s.privateData || undefined)}\n\n` +
        'After the transfer, enter the bank reference / TID:'
    );
    if (reference === null || !reference.trim()) return;
    setBusy(s.id);
    try {
      const r = await api('/api/admin/payouts', { method: 'POST', body: JSON.stringify({ sellerId: s.id, reference: reference.trim() }) });
      showToast(`Payout recorded: ${formatPKR(r.amount)} (${r.orders} order${r.orders === 1 ? '' : 's'}).`);
      await load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(null);
    }
  };

  const counts = {
    PENDING: (sellers || []).filter((s) => s.status === 'PENDING').length,
    APPROVED: (sellers || []).filter((s) => s.status === 'APPROVED').length,
    OTHER: (sellers || []).filter((s) => s.status === 'REJECTED' || s.status === 'SUSPENDED').length,
  };
  const healthCount = (level: string) => (sellers || []).filter((s) => s.overview?.health.level === level).length;
  const totals = (sellers || []).reduce(
    (a, s) => ({
      toShip: a.toShip + (s.overview ? s.overview.counts.new + s.overview.counts.toPack + s.overview.counts.packed : 0),
      inTransit: a.inTransit + (s.overview?.counts.inTransit || 0),
      delivered: a.delivered + (s.overview?.counts.delivered || 0),
      returned: a.returned + (s.overview ? s.overview.counts.returned + s.overview.counts.refunded : 0),
      sales: a.sales + (s.overview?.sales || 0),
    }),
    { toShip: 0, inTransit: 0, delivered: 0, returned: 0, sales: 0 }
  );

  if (detailId) {
    return (
      <AdminSellerDetail
        id={detailId}
        onBack={() => {
          setDetailId(null);
          load();
        }}
      />
    );
  }

  return (
    <div className="space-y-5 text-ink">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold">Sellers &amp; Payouts <HelpDot id="admin.tab.SELLERS" /></h1>
          <p className="text-xs text-soft">
            Seller Center link: <a href="/seller" className="underline font-mono">{window.location.origin}/seller</a> — sellers
            apply here.
          </p>
        </div>
        <button type="button" onClick={load} className="px-3 py-2 border border-line-2 bg-white text-xs cursor-pointer rounded-btn">
          <RefreshCw className="w-3.5 h-3.5 inline mr-1" /> Refresh
        </button>
      </div>

      {savedAt && (
        <div className="p-3 bg-amber-50 border-2 border-amber-500 text-amber-950 text-xs flex flex-wrap items-center gap-3 rounded-lg">
          <span className="flex-1 min-w-[200px]">
            <strong>
              {savedAt === 'never'
                ? 'The seller list could not be loaded.'
                : `OLD LIST: saved on ${new Date(savedAt).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}. New sellers may be missing.`}
            </strong>{' '}
            Reason: {loadError || 'the server did not answer'}.
          </span>
          <button type="button" onClick={load} className="px-3 py-1.5 bg-amber-600 text-white font-semibold cursor-pointer rounded-btn">
            Try again
          </button>
        </div>
      )}

      {/* Deposits to approve and who owes the store (own-courier COD orders) */}
      <AdminSellerBalances />

      {/* All sellers at a glance */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
        {(
          [
            ['Sellers', (sellers || []).length, ''],
            ['Active', counts.APPROVED, ''],
            ['New applications', counts.PENDING, counts.PENDING > 0 ? 'bg-amber-50 border-amber-400' : ''],
            ['Orders to ship', totals.toShip, ''],
            ['In transit', totals.inTransit, ''],
            ['Delivered', totals.delivered, ''],
            ['Returned', totals.returned, ''],
            ['Sales (all sellers)', formatPKR(totals.sales), ''],
          ] as [string, React.ReactNode, string][]
        ).map(([label, value, cls]) => (
          <div key={label} className={`p-3 border rounded-btn ${cls || 'bg-white border-line'}`}>
            <div className="text-2xs text-soft">{label}</div>
            <div className="text-lg font-bold font-mono">{value}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-bold">Account health:</span>
        {(['ALL', 'GREEN', 'YELLOW', 'RED'] as const).map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => setHealthFilter(lvl)}
            className={`px-3 py-1.5 border font-semibold cursor-pointer rounded-btn ${
              healthFilter === lvl ? 'bg-brand text-white border-brand' : 'bg-white border-line-2'
            }`}
          >
            {lvl === 'ALL' ? 'All' : `${HEALTH_STYLE[lvl].label} (${healthCount(lvl)})`}
          </button>
        ))}
      </div>

      {/* Default commission */}
      <div className="p-4 bg-white border border-line flex flex-wrap items-end gap-3 text-xs rounded-btn">
        <div>
          <label className="block font-bold mb-1">Default commission (% of each seller sale) <HelpDot id="admin.sellers.commission" /></label>
          <input
            value={commissionDraft}
            onChange={(e) => setCommissionDraft(e.target.value)}
            inputMode="decimal"
            className="w-24 px-3 py-2 border border-line-2"
          />
        </div>
        <button
          type="button"
          onClick={async () => {
            const pct = Number(commissionDraft);
            if (!(pct >= 0 && pct <= 100)) return showToast('Enter a commission between 0 and 100.');
            await updateStoreSettings({ marketplaceCommissionPercent: pct });
            setDefaultCommission(pct);
          }}
          className="px-4 py-2 bg-brand text-white font-bold cursor-pointer rounded-btn"
        >
          Save
        </button>
        <span className="text-soft">
          Current: {settings.marketplaceCommissionPercent ?? defaultCommission}%. Set a different commission for a seller below.
          Applies to new orders.
        </span>
      </div>

      {/* Search and filters */}
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search a shop by name, owner, email, phone or city (e.g. the shop a complaint is about)"
        className="w-full px-3 py-2.5 bg-white border border-line-2 text-xs"
      />
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['PENDING', `New applications (${counts.PENDING})`],
            ['APPROVED', `Active sellers (${counts.APPROVED})`],
            ['OTHER', `Rejected / suspended (${counts.OTHER})`],
            ['ALL', 'All'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer rounded-btn ${
              filter === id ? 'bg-brand text-white border-brand' : 'bg-white border-line-2'
            } ${id === 'PENDING' && counts.PENDING > 0 && filter !== id ? 'border-amber-500 text-amber-900' : ''}`}
          >
            {label}
          </button>
        ))}
      </div>

      {sellers === null ? (
        <p className="text-xs text-soft">Loading...</p>
      ) : visible.length === 0 ? (
        <p className="p-6 bg-white border border-line text-xs text-center text-soft">No sellers in this list.</p>
      ) : (
        <div className="space-y-3">
          {visible.map((s) => (
            <div key={s.id} className="p-4 bg-white border border-line text-xs space-y-3 rounded-btn">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setDetailId(s.id)}
                  title="Open the full seller report"
                  className="flex items-center gap-2 cursor-pointer text-left"
                >
                  <SellerAvatar src={s.logoUrl} name={s.shopName} size={32} />
                  <strong className="text-sm underline decoration-dotted">{s.shopName}</strong>
                  <span className={`rounded-full px-2 py-0.5 border text-3xs font-bold ${tone[s.status]}`}>{s.status}</span>
                  {s.overview && (
                    <span className={`px-2 py-0.5 rounded text-3xs font-bold ${HEALTH_STYLE[s.overview.health.level].badge}`}>
                      {HEALTH_STYLE[s.overview.health.level].label} · {s.overview.health.score}
                    </span>
                  )}
                  {s.changeAskedAt && <span className="px-2 py-0.5 rounded text-3xs font-bold bg-amber-500 text-black">New details to check</span>}
                  {s.closeAskedAt && <span className="px-2 py-0.5 rounded text-3xs font-bold bg-rose-600 text-white">Asks to close</span>}
                  {breakState(s.shopBreak) === 'NOW' && <span className="px-2 py-0.5 rounded text-3xs font-bold bg-sky-600 text-white">Closed until {dayText(s.shopBreak!.backOn)}</span>}
                </button>
                <span className="text-soft">Apply: {new Date(s.createdAt).toLocaleDateString('en-PK')}</span>
              </div>
              {s.overview && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 p-2 bg-mist border border-line rounded-btn">
                  <span>To ship: <strong>{s.overview.counts.new + s.overview.counts.toPack + s.overview.counts.packed}</strong></span>
                  <span>In transit: <strong>{s.overview.counts.inTransit}</strong></span>
                  <span>Delivered: <strong>{s.overview.counts.delivered}</strong></span>
                  <span>Returned: <strong>{s.overview.counts.returned + s.overview.counts.refunded}</strong></span>
                  <span>Cancelled: <strong>{s.overview.counts.cancelled}</strong></span>
                  <span>Units sold: <strong>{s.overview.unitsSold}</strong></span>
                  {s.overview.lateToShip > 0 && <span className="text-rose-800 font-bold">{s.overview.lateToShip} late to ship</span>}
                  {s.overview.health.level !== 'GREEN' && <span className="text-soft">· {s.overview.health.reason}</span>}
                  <button type="button" onClick={() => setDetailId(s.id)} className="ml-auto font-bold underline cursor-pointer">
                    Full report →
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <div className="font-bold">Owner</div>
                  <div>
                    {s.ownerName}{' '}
                    <span className="px-1 border border-line-2 text-3xs rounded">{s.sellerType === 'BUSINESS' ? 'Business' : 'Individual'}</span>
                  </div>
                  {s.businessName && <div className="font-semibold">{s.businessName}</div>}
                  <div>{s.ownerEmail}</div>
                  <div className="font-mono">{s.phone}</div>
                  <div>
                    {s.city}
                    {s.countryCode ? `, ${countryName(s.countryCode)}` : ''}
                  </div>
                  {s.vendorId && (
                    <div className="mt-1">
                      Vendor ID: <strong className="font-mono">{s.vendorId}</strong>
                    </div>
                  )}
                </div>
                <div>
                  <div className="font-bold">Verification / payout</div>
                  <div>
                    {(s.countryCode || 'PK') === 'PK' ? 'CNIC' : 'ID / passport'}:{' '}
                    <span className="font-mono">{s.privateData?.idNumber || s.privateData?.cnic || '-'}</span>
                  </div>
                  <div>
                    Tax ID / VAT: <span className="font-mono">{s.privateData?.taxId || '—'}</span>
                  </div>
                  <div className="break-all">{payoutSummary(s.privateData?.payout, s.privateData || undefined)}</div>
                  {s.payoutChangedAt && <div className="text-amber-700 font-semibold">Account changed by the seller on {new Date(s.payoutChangedAt).toLocaleDateString('en-PK')}</div>}
                  <div className="text-soft">Pickup: {s.privateData?.address || '—'}</div>
                  {s.privateData?.returnSameAsPickup === false && s.privateData?.returnAddress && (
                    <div className="text-soft">
                      Returns: {[s.privateData.returnAddress, s.privateData.returnCity].filter(Boolean).join(', ')}
                    </div>
                  )}
                  <div>
                    Ships from:{' '}
                    <strong>
                      {s.warehouseCity ? `${s.warehouseCity}, ` : ''}
                      {countryName(s.shipsFromCountry || s.warehouseCountry || s.countryCode || 'PK')}
                    </strong>
                  </div>
                </div>
                <div>
                  <div className="font-bold">Account</div>
                  <div>Products: {s.productCount}</div>
                  <div>Commission: {typeof s.commissionPercent === 'number' ? `${s.commissionPercent}% (custom)` : `${defaultCommission}% (default)`}</div>
                  <div>Store earnings: {formatPKR(s.summary.commission)}</div>
                  <div>Upcoming seller earnings: {formatPKR(s.summary.pending)}</div>
                  <div className="font-bold text-emerald-800">Payout due: {formatPKR(s.summary.available)}</div>
                  <div>Paid out so far: {formatPKR(s.summary.paid)}</div>
                </div>
              </div>
              {s.statusReason && <div className="text-soft">Note: {s.statusReason}</div>}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
                {s.status !== 'APPROVED' && (
                  <button
                    type="button"
                    disabled={busy === s.id}
                    onClick={() => update(s, { status: 'APPROVED', statusReason: '' }, `${s.shopName} approved.`)}
                    className="px-3 py-1.5 bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50 rounded-btn"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" /> Approve <HelpDot id="admin.sellers.approve" />
                  </button>
                )}
                {s.status === 'PENDING' && (
                  <button
                    type="button"
                    disabled={busy === s.id}
                    onClick={() => {
                      const reason = window.prompt('Reason for rejecting (shown to the seller):');
                      if (reason !== null) update(s, { status: 'REJECTED', statusReason: reason.trim() }, 'Application rejected.');
                    }}
                    className="px-3 py-1.5 border border-rose-500 text-rose-800 font-semibold cursor-pointer disabled:opacity-50 rounded-btn"
                  >
                    <XCircle className="w-3.5 h-3.5 inline mr-1" /> Reject
                  </button>
                )}
                {s.status === 'APPROVED' && (
                  <button
                    type="button"
                    disabled={busy === s.id}
                    onClick={() => {
                      const reason = window.prompt(`Reason for suspending ${s.shopName}? (all their products will be removed from the store)`);
                      if (reason !== null) update(s, { status: 'SUSPENDED', statusReason: reason.trim() }, `${s.shopName} suspended.`);
                    }}
                    className="px-3 py-1.5 border border-slate-500 text-slate-900 font-semibold cursor-pointer disabled:opacity-50 rounded-btn"
                  >
                    <Ban className="w-3.5 h-3.5 inline mr-1" /> Suspend
                  </button>
                )}
                {(s.status === 'APPROVED' || s.status === 'SUSPENDED') && (
                  <button
                    type="button"
                    disabled={busy === s.id}
                    onClick={() => {
                      const v = window.prompt(
                        `Commission % for ${s.shopName} (leave empty to use the default ${defaultCommission}%):`,
                        typeof s.commissionPercent === 'number' ? String(s.commissionPercent) : ''
                      );
                      if (v !== null) update(s, { commissionPercent: v.trim() === '' ? null : Number(v) }, 'Commission saved.');
                    }}
                    className="px-3 py-1.5 border border-black/30 font-semibold cursor-pointer disabled:opacity-50 rounded-btn"
                  >
                    Commission %
                  </button>
                )}
                {s.summary.available > 0 && (
                  <button
                    type="button"
                    disabled={busy === s.id}
                    onClick={() => payout(s)}
                    className="px-3 py-1.5 bg-brand text-white font-semibold cursor-pointer disabled:opacity-50 ml-auto rounded-btn"
                  >
                    <Wallet className="w-3.5 h-3.5 inline mr-1" /> Record payout ({formatPKR(s.summary.available)})
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Payout history */}
      <div className="bg-white border border-line rounded-card">
        <div className="px-4 py-2 border-b border-line text-xs font-bold">Payout history <HelpDot id="admin.sellers.payout" /></div>
        {payouts.length === 0 ? (
          <p className="p-4 text-xs text-soft">No payouts yet.</p>
        ) : (
          <ul className="divide-y divide-line text-xs">
            {payouts.map((p) => (
              <li key={p.id} className="px-4 py-2 flex flex-wrap justify-between gap-2">
                <span className="font-semibold">{shopById.get(p.sellerId) || p.sellerId}</span>
                <span>{new Date(p.paidAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                <span className="font-mono font-bold">{formatPKR(p.amount)}</span>
                <span className="text-soft">
                  {p.orderIds.length} orders · Ref {p.reference} · {p.paidBy}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
