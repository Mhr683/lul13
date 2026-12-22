import React, { useState } from 'react';
import { auth } from '../lib/firebase';
import { formatPKR } from '../services/abstractions';
import { bundleChip, type SellerBundle } from './SellerBundlesTab';
import { chipTone, ui } from './SellerUi';

// Admin → Promotions & Coupons: the bundles sellers made from their own products (server/bundles.ts). They are
// loaded only when asked for; the store can stop one, and the seller cannot switch it on again.

const call = async (path: string, init?: RequestInit) => {
  const res = await fetch(path, { ...init, headers: { Authorization: `Bearer ${(await auth.currentUser?.getIdToken()) || ''}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
};

export const AdminSellerBundles: React.FC<{ showToast: (text: string) => void }> = ({ showToast }) => {
  const [list, setList] = useState<Array<SellerBundle & { products: string[] }> | null>(null);
  const [busy, setBusy] = useState('');
  const load = async () => {
    setBusy('list');
    try {
      setList((await call('/api/admin/seller-bundles')).bundles || []);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };
  const stop = async (b: SellerBundle) => {
    if (!window.confirm(`Stop the bundle "${b.name}"? Customers do not get its price any more, and the seller cannot switch it on again.`)) return;
    setBusy(b.id);
    try {
      const d = await call(`/api/admin/seller-bundles/${encodeURIComponent(b.id)}/stop`, { method: 'POST' });
      setList((all) => (all || []).map((x) => (x.id === b.id ? { ...x, ...d.bundle } : x)));
      showToast(`"${b.name}" is stopped.`);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="lg:col-span-12 bg-white border border-black/[0.08] p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#141413]">Bundles made by sellers</h2>
          <p className="text-xs text-[#575653] mt-1">Their own products together at one price. The seller pays for the discount.</p>
        </div>
        <button type="button" disabled={busy === 'list'} onClick={load} className={ui.secondary}>
          {busy === 'list' ? 'Loading...' : list ? 'Refresh' : 'Show bundles'}
        </button>
      </div>
      {list && !list.length && <p className="text-xs text-[#575653]">No seller has made a bundle yet.</p>}
      {list && list.length > 0 && (
        <ul className="divide-y divide-black/[0.08]">
          {list.map((b) => {
            const chip = bundleChip(b);
            return (
              <li key={b.id} data-bundle={b.id} className="py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
                <div className="min-w-0 flex-1 basis-56">
                  <span className="font-semibold text-sm text-[#141413] break-words">{b.name}</span>
                  <span className={`ml-2 ${ui.chip} ${chipTone[chip.tone]}`}>{chip.text}</span>
                  <p className="mt-1 text-[#575653] break-words">
                    {b.shopName} · {b.products.join(' + ')}
                  </p>
                  <p className="text-[#575653]">
                    {formatPKR(b.price)}
                    {b.state.separately > b.price ? ` instead of ${formatPKR(b.state.separately)}` : ''} · in {b.usedCount || 0} {b.usedCount === 1 ? 'order' : 'orders'}
                  </p>
                </div>
                {!b.stoppedByStore && (
                  <button type="button" disabled={busy === b.id} onClick={() => stop(b)} className={ui.danger}>
                    Stop
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
