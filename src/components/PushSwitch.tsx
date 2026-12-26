import React, { useEffect, useState } from 'react';
import { auth } from '../lib/firebase';
import { PUSH_CHANGED, pushIsOn, pushSupported, turnPushOff, turnPushOn } from '../services/pushAlerts';
import { useOff } from '../services/functionSwitches';

// "Notifications on this device, also while the store is closed": one line with a button. Nothing is shown where the
// browser cannot do it (an iPhone can only after the store was added to the Home Screen).

const PushSwitchOpen: React.FC<{ kind: 'CUSTOMER' | 'SELLER'; className?: string; onChange?: (on: boolean) => void; children?: React.ReactNode }> = ({ kind, className = '', onChange, children }) => {
  const [on, setOn] = useState(() => pushIsOn(auth.currentUser?.uid, kind));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const look = () => setOn(pushIsOn(auth.currentUser?.uid, kind));
    window.addEventListener(PUSH_CHANGED, look);
    return () => window.removeEventListener(PUSH_CHANGED, look);
  }, [kind]);
  // A browser has one address: where it brings the news of the own shop, the bell does not take it away
  if (!pushSupported() || (kind === 'CUSTOMER' && pushIsOn(auth.currentUser?.uid, 'SELLER'))) return null;
  const blocked = Notification.permission === 'denied';

  const change = async () => {
    setBusy(true);
    setError('');
    if (on) {
      await turnPushOff(true);
      setOn(false);
      onChange?.(false);
    } else {
      const r = await turnPushOn(kind);
      setOn(r.on);
      setError(r.error || '');
      if (r.on) onChange?.(true);
    }
    setBusy(false);
  };

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink ${className}`}>
      <div className="flex-1 min-w-[180px]">
        <strong>{kind === 'SELLER' ? 'Notifications on this device' : 'Order updates on this device'}</strong> {children}
        <p className="text-soft">
          {blocked
            ? 'Notifications are blocked for this site. Allow them in your browser settings (the icon next to the address).'
            : on
              ? kind === 'SELLER'
                ? 'On: new orders and customer messages show here, also when Seller Center is closed.'
                : 'On: they show here, also when the store is closed.'
              : kind === 'SELLER'
                ? 'Hear about a new order or message, also when Seller Center is closed.'
                : 'Hear when your parcel is sent or delivered, also when the store is closed.'}
        </p>
        {error && !blocked && (
          <p role="alert" className="text-[#991B1B]">
            {error}
          </p>
        )}
      </div>
      {!blocked && (
        <button
          type="button"
          onClick={change}
          disabled={busy}
          aria-pressed={on}
          className={`min-h-[36px] px-3 rounded-lg border font-semibold cursor-pointer disabled:opacity-60 ${on ? 'bg-white border-line-2 text-ink' : 'bg-brand border-brand text-white'}`}
        >
          {busy ? 'Please wait…' : on ? 'Turn off' : 'Turn on'}
        </button>
      )}
    </div>
  );
};

export const PushSwitch: React.FC<React.ComponentProps<typeof PushSwitchOpen>> = (props) =>
  useOff(props.kind === 'SELLER' ? 'seller.phoneAlerts' : 'store.phoneAlerts') ? null : <PushSwitchOpen {...props} />;
