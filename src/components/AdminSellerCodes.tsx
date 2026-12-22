import React, { useState } from 'react';
import { auth } from '../lib/firebase';
import { codeDetails, codeState, type SellerCode } from './SellerCodesTab';
import { chipTone, ui } from './SellerUi';

// Admin → Promotions & Coupons: the codes sellers made for their own products (server/sellerCodes.ts). They are
// loaded only when asked for; the store can stop one, and the seller cannot switch it on again.

const call = async (path: string, init?: RequestInit) => {
  const res = await fetch(path, { ...init, headers: { Authorization: `Bearer ${(await auth.currentUser?.getIdToken()) || ''}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
};

export const AdminSellerCodes: React.FC<{ showToast: (text: string) => void }> = ({ showToast }) => {
  const [codes, setCodes] = useState<SellerCode[] | null>(null);
  const [busy, setBusy] = useState('');
  const load = async () => {
    setBusy('list');
    try {
      setCodes((await call('/api/admin/seller-codes')).codes || []);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };
  const stop = async (code: string) => {
    if (!window.confirm(`Stop the code ${code}? Customers cannot use it any more, and the seller cannot switch it on again.`)) return;
    setBusy(code);
    try {
      const d = await call(`/api/admin/seller-codes/${encodeURIComponent(code)}/stop`, { method: 'POST' });
      setCodes((list) => (list || []).map((c) => (c.code === code ? d.code : c)));
      showToast(`Code ${code} is stopped.`);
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
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#141413]">Codes made by sellers</h2>
          <p className="text-xs text-[#575653] mt-1">For their own products only. The seller pays for the discount.</p>
        </div>
        <button type="button" disabled={busy === 'list'} onClick={load} className={ui.secondary}>
          {busy === 'list' ? 'Loading...' : codes ? 'Refresh' : 'Show codes'}
        </button>
      </div>
      {codes && !codes.length && <p className="text-xs text-[#575653]">No seller has made a code yet.</p>}
      {codes && codes.length > 0 && (
        <ul className="divide-y divide-black/[0.08]">
          {codes.map((c) => {
            const state = codeState(c);
            return (
              <li key={c.code} data-code={c.code} className="py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
                <div className="min-w-0 flex-1 basis-56">
                  <span className="font-mono font-semibold text-sm text-[#86672A] break-all">{c.code}</span>
                  <span className={`ml-2 ${ui.chip} ${chipTone[state.tone]}`}>{state.text}</span>
                  <p className="mt-1 text-[#575653]">
                    {c.shopName} · {codeDetails(c)}
                  </p>
                </div>
                {(state.text === 'Working' || state.text === 'Off') && (
                  <button type="button" disabled={busy === c.code} onClick={() => stop(c.code)} className={ui.danger}>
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
