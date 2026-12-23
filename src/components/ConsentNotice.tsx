import { useEffect, useState } from 'react';
import { consent } from '../services/consent';

// Cookie notice for the customer store. Shown only when the store has an analytics tool (Google
// Analytics, Microsoft Clarity) and / or an ad pixel (Meta, TikTok) on and the shopper has not chosen
// yet; it names the tools that are on. "Cookie settings" in the footer opens it again (event
// 'open-consent'), where "No thanks" withdraws an earlier OK. Nothing is sent to any of them before the
// matching choice (src/services/ga4.ts, clarity.ts, metaPixel.ts, tiktokPixel.ts).
// `waiting`: the bag is open. On phones the question would lie over its promo code, total and checkout button; it comes
// back as soon as the bag is closed, and until then nothing is measured, as before any choice.
export default function ConsentNotice({ onPrivacy, waiting = false }: { onPrivacy?: () => void; waiting?: boolean }) {
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const check = () => {
      setOpen(consent.needsChoice());
      setTick((t) => t + 1);
    };
    const reopen = () => (consent.isActive('analytics') || consent.isActive('marketing')) && setOpen(true);
    check();
    window.addEventListener('consent-changed', check);
    window.addEventListener('open-consent', reopen);
    return () => {
      window.removeEventListener('consent-changed', check);
      window.removeEventListener('open-consent', reopen);
    };
  }, []);
  if (!open || waiting) return null;
  const ga = consent.isActive('analytics');
  const fb = consent.isActive('marketing');
  const choose = (analytics: boolean, marketing: boolean) => {
    consent.set({ analytics: analytics ? 'granted' : 'denied', marketing: marketing ? 'granted' : 'denied' });
    setOpen(false);
  };
  const now = ga && consent.analytics() === 'granted' ? (fb && consent.marketing() === 'granted' ? 'all' : 'analytics') : consent.analytics() || consent.marketing() ? 'none' : '';
  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie choice"
      className="fixed inset-x-2 bottom-[calc(0.5rem+var(--tabs))] z-[60] mx-auto max-w-xl rounded-xl border border-line bg-white p-3 text-[13px] leading-snug text-ink-2 shadow-lg sm:inset-x-4 sm:bottom-[calc(1rem+var(--tabs))] sm:p-4"
    >
      <p>
        {ga && `We use ${consent.toolNames('analytics') || 'analytics'} cookies to see which pages and products shoppers find useful. `}
        {fb && `With "Accept all", ${consent.toolNames('marketing') || 'advertising'} ad cookies also help us show our products to people who visited. `}
        Your name, phone and email are never shared.{' '}
        {onPrivacy && (
          <button type="button" onClick={onPrivacy} className="underline underline-offset-2">
            Privacy policy
          </button>
        )}
      </p>
      {now && <p className="mt-1 text-xs text-soft">Your current choice: {now === 'all' ? 'Accept all' : now === 'analytics' ? 'Analytics only' : 'No thanks'}. You can change it at any time.</p>}
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => choose(false, false)} className="min-h-[40px] rounded-lg border border-line-2 px-4 font-medium">
          No thanks
        </button>
        {ga && fb && (
          <button type="button" onClick={() => choose(true, false)} className="min-h-[40px] rounded-lg border border-line-2 px-4 font-medium">
            Analytics only
          </button>
        )}
        <button type="button" onClick={() => choose(ga, fb)} className="min-h-[40px] rounded-lg bg-ink-2 px-4 font-medium text-white">
          {ga && fb ? 'Accept all' : 'Accept'}
        </button>
      </div>
    </div>
  );
}
