import { useEffect, useState } from 'react';
import { gaConsent } from '../services/ga4';

// Cookie notice for Google Analytics (customer store). Shown only when the store has GA4 on and the
// shopper has not chosen yet; "Cookie settings" in the footer opens it again (event 'open-consent').
// Until "Accept", Analytics runs without cookies (Consent Mode, src/services/ga4.ts).
export default function ConsentNotice({ onPrivacy }: { onPrivacy?: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => setOpen(gaConsent.active() && !gaConsent.get());
    const reopen = () => gaConsent.active() && setOpen(true);
    check();
    window.addEventListener('consent-changed', check);
    window.addEventListener('open-consent', reopen);
    return () => {
      window.removeEventListener('consent-changed', check);
      window.removeEventListener('open-consent', reopen);
    };
  }, []);
  if (!open) return null;
  const choose = (c: 'granted' | 'denied') => {
    gaConsent.set(c);
    setOpen(false);
  };
  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie choice"
      className="fixed inset-x-2 bottom-2 z-[60] mx-auto max-w-xl rounded-xl border border-[#e5e3df] bg-white p-3 text-[13px] leading-snug text-[#37352f] shadow-lg sm:inset-x-4 sm:bottom-4 sm:p-4"
    >
      <p>
        We use Google Analytics cookies to see which pages and products shoppers find useful. Your name, phone and email are never
        shared.{' '}
        {onPrivacy && (
          <button type="button" onClick={onPrivacy} className="underline underline-offset-2">
            Privacy policy
          </button>
        )}
      </p>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={() => choose('denied')} className="min-h-[40px] rounded-lg border border-[#d3d1cb] px-4 font-medium">
          No thanks
        </button>
        <button type="button" onClick={() => choose('granted')} className="min-h-[40px] rounded-lg bg-[#37352f] px-4 font-medium text-white">
          Accept
        </button>
      </div>
    </div>
  );
}
