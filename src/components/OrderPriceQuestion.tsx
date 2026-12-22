import React, { useState } from 'react';
import { auth } from '../lib/firebase';

// A waiting order would cost more than the customer agreed to: it is placed only after their yes (server/orderQueue.ts)
export interface PriceQuestion {
  total: number;
  agreed: number | null;
  why: string;
  orderNumbers: string[];
}

const money = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;

export const OrderPriceQuestion: React.FC<{ orderNumber: string; token: string; question: PriceQuestion; onAnswered: () => void }> = ({ orderNumber, token, question, onAnswered }) => {
  const [q, setQ] = useState(question);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [done, setDone] = useState('');
  const answer = async (accept: boolean) => {
    if (!accept && !window.confirm('Do not place this order?')) return;
    setBusy(true);
    setNote('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/orders/waiting/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken || ''}` },
        body: JSON.stringify({ order: orderNumber, token, accept, total: q.total }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Your answer could not be saved. Please try again.');
      if (d.state === 'CHANGED') {
        setQ({ ...q, ...d.ask });
        setNote('The total has changed again. Please look at the new total.');
      } else if (d.state === 'PLACED') onAnswered();
      else if (d.state === 'CANCELLED') setDone('The order was not placed. You pay nothing.');
      else if (d.state === 'WAITING') setDone(`Thank you. Your order is placed for ${money(q.total)} in a few minutes. You get an e-mail.`);
      else setDone(`Your order could not be placed: ${d.error || 'something changed meanwhile'}. We will contact you.`);
    } catch (err: any) {
      setNote(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (done)
    return (
      <p role="status" className="p-4 sm:p-5 bg-white border border-black/[0.08] rounded-2xl text-sm font-medium">
        {done}
      </p>
    );
  return (
    <section aria-label="Question about the total" className="p-4 sm:p-6 bg-amber-50 border-2 border-amber-400 rounded-2xl space-y-3">
      <h2 className="text-base sm:text-lg font-semibold text-amber-950">Do you still want this order?</h2>
      <p className="text-sm text-amber-950 leading-relaxed">
        {q.why} {q.agreed !== null && <>You ordered for {money(q.agreed)}. </>}The total would now be <strong>{money(q.total)}</strong>
        {q.orderNumbers.length > 1 && <> for your {q.orderNumbers.length} parcels ({q.orderNumbers.join(', ')})</>}. Nothing is ordered until you say yes.
      </p>
      {note && (
        <p role="alert" className="text-sm font-medium text-rose-800">
          {note}
        </p>
      )}
      <div className="flex flex-col sm:flex-row gap-2">
        <button type="button" disabled={busy} onClick={() => answer(true)} className="h-11 px-5 rounded-xl bg-[#141413] hover:bg-[#2A2A28] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer">
          {busy ? 'Please wait...' : `Yes, order for ${money(q.total)}`}
        </button>
        <button type="button" disabled={busy} onClick={() => answer(false)} className="h-11 px-5 rounded-xl bg-white border border-black/20 hover:border-[#141413] disabled:opacity-50 text-sm font-semibold cursor-pointer">
          No, do not order
        </button>
      </div>
    </section>
  );
};
