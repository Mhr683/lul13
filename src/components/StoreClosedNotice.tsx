import React from 'react';
import { ORDER_INTERRUPTED, ORDERS_CLOSED, useStoreClosed } from '../services/storeOpen';
import { useOff } from '../services/functionSwitches';

const when = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

/** The line above the store while its server is off (saved copy of the pages) */
export const StoreClosedNotice: React.FC = () => {
  const { closed, asOf } = useStoreClosed();
  const paused = useOff('store.orders'); // Admin → Control
  if (!closed && paused)
    return (
      <div role="status" data-orders-paused className="bg-amber-100 text-amber-950 border-b border-amber-300 px-3 sm:px-6 py-2.5 text-xs sm:text-sm text-center">
        <strong>{ORDERS_CLOSED}.</strong> You can look around and fill your bag. Orders already placed go on as usual.
      </div>
    );
  if (!closed) return null;
  const at = when(asOf);
  return (
    <div role="status" aria-live="polite" data-store-closed className="bg-amber-100 text-amber-950 border-b border-amber-300 px-3 sm:px-6 py-2.5 text-xs sm:text-sm text-center">
      <strong>{ORDERS_CLOSED}.</strong> You can look around and fill your bag. Prices and stock are {at ? `from ${at}` : 'from our last saved copy'} and are checked again when orders open.
    </div>
  );
};

/** Shown in place of the checkout while the store is closed. What the customer typed stays. */
export const CheckoutClosed: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { sending } = useStoreClosed();
  return (
  <div className="max-w-xl mx-auto px-4 sm:px-6 py-10 sm:py-16" data-checkout-closed>
    <div role="alert" className="bg-white border border-amber-300 rounded-2xl p-6 sm:p-8 text-center space-y-3">
      <h1 className="text-xl sm:text-2xl font-display font-bold text-ink">{ORDERS_CLOSED}</h1>
      <p className="text-sm text-mute">
        {sending
          ? ORDER_INTERRUPTED
          : 'The store is closed for the moment. No order was placed and nothing was charged. Your bag is kept on this device, and checkout opens here by itself when the store is back, with the current prices and stock.'}
      </p>
      <button type="button" onClick={onBack} className="px-6 py-3 rounded-btn bg-brand text-white text-sm font-bold hover:bg-brand-2 transition-colors cursor-pointer">
        Continue shopping
      </button>
    </div>
  </div>
  );
};
