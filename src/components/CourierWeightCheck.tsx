import React, { useState } from 'react';
import { Scale } from 'lucide-react';
import { courierApi } from '../services/courierClient';
import { HelpDot } from './HelpDot';

type Result = { declaredKg: number; chargedKg: number; atDeclared: number; atCharged: number; extra: number; charged: boolean; balance?: number };

// Admin, on a seller's order booked with the store's courier: the courier weighed the parcel and
// charged more than for the weight the seller wrote. Enter the courier's weight, check the extra, then
// charge it to the seller's commission balance (once per order).
export const CourierWeightCheck: React.FC<{ orderId: string; declaredKg?: number }> = ({ orderId, declaredKg }) => {
  const [open, setOpen] = useState(false);
  const [kg, setKg] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);

  const send = async (confirm: boolean) => {
    setBusy(true);
    setError('');
    try {
      const r = await courierApi<Result>('/api/admin/wallet/courier-weight', {
        method: 'POST',
        body: JSON.stringify({ orderId, chargedWeightKg: Number(kg), confirm }),
      });
      setResult(r);
    } catch (e: any) {
      setError(e?.message || 'Could not check the weight.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-[11px] underline text-[#575653] cursor-pointer inline-flex items-center gap-1">
        <Scale className="w-3 h-3" /> Courier charged more weight?
      </button>
    );
  }

  return (
    <div className="p-2.5 bg-amber-50 border border-amber-300 space-y-2 text-xs">
      <div className="font-semibold text-amber-950 flex items-center gap-1">
        <Scale className="w-3.5 h-3.5" /> Courier weight check {declaredKg ? `(seller wrote ${declaredKg} kg)` : ''} <HelpDot id="admin.order.courierWeight" />
      </div>
      {result?.charged ? (
        <p className="text-emerald-800 font-semibold">
          Rs {result.extra} charged to the seller's commission balance (new balance Rs {result.balance}). The seller was told why.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1">
              Weight the courier charged
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={kg}
                onChange={(e) => {
                  setKg(e.target.value);
                  setResult(null);
                }}
                className="w-20 px-2 py-1.5 rounded-lg border border-[#DCD9D2] bg-white"
              />
              kg
            </label>
            <button type="button" disabled={busy || !(Number(kg) > 0)} onClick={() => send(false)} className="px-3 py-1.5 border border-[#141413] rounded-lg font-semibold cursor-pointer disabled:opacity-50">
              {busy && !result ? 'Checking...' : 'Check extra'}
            </button>
          </div>
          {result && (
            <div className="space-y-1.5">
              <p className="text-amber-950">
                Courier rate at {result.declaredKg} kg: Rs {result.atDeclared} · at {result.chargedKg} kg: Rs {result.atCharged} ·{' '}
                <strong>extra Rs {result.extra}</strong>
              </p>
              {result.extra > 0 ? (
                <button type="button" disabled={busy} onClick={() => send(true)} className="px-3 py-1.5 bg-[#141413] text-white rounded-lg font-semibold cursor-pointer disabled:opacity-50">
                  {busy ? 'Charging...' : `Charge Rs ${result.extra} to the seller`}
                </button>
              ) : (
                <p className="text-[#575653]">The courier's rate is the same at both weights: nothing to charge.</p>
              )}
            </div>
          )}
        </>
      )}
      {error && <p className="text-rose-700">{error}</p>}
    </div>
  );
};
