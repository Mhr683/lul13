// Microsoft Clarity (heatmaps and session recordings) for the customer store. The project ID comes
// from the server (CLARITY_PROJECT_ID in .env, sent with /api/catalog/bootstrap); without it nothing
// is loaded. Seller Center and the admin panel never load it.
//
// Privacy: it counts as "analytics" on the store's cookie notice (src/services/consent.ts), like GA4.
// Before the shopper chooses "Analytics only" or "Accept all", Clarity's file is not loaded at all.
// Choosing "No thanks" later tells Clarity the consent is withdrawn (it stops recording and drops
// its cookies) and removes the _clck / _clsk cookies. Ad storage is always reported as denied.
// Text the shopper types (name, phone, address) is masked by Clarity in its default and Strict
// masking modes; the store's Clarity project should use Strict (set in clarity.microsoft.com).

import { consent, dropCookies } from './consent';

let projectId = '';
let loaded = false;
const isStore = () => typeof window !== 'undefined' && !/^\/(seller|admin)(\/|$)/i.test(window.location.pathname) && !/^(seller|admin)\./i.test(window.location.hostname);
const allowed = () => consent.analytics() === 'granted';

const clarity = (...args: unknown[]) => {
  try {
    (window as any).clarity?.(...args);
  } catch {
    /* a blocked or failed tag must never break the store */
  }
};

const applyChoice = () => {
  if (!projectId) return;
  if (allowed()) {
    if (!loaded) {
      loaded = true;
      // Microsoft's published loader: a small queue, then the tag file for this project
      const w = window as any;
      w.clarity = w.clarity || function () {
        // eslint-disable-next-line prefer-rest-params
        (w.clarity.q = w.clarity.q || []).push(arguments);
      };
      const s = document.createElement('script');
      s.async = true;
      s.src = `https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`;
      document.head.appendChild(s);
    }
    clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
  } else if (loaded || consent.analytics() === 'denied') {
    if (loaded) clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
    if (consent.analytics() === 'denied') dropCookies(/^_cl(ck|sk)$/);
  }
};

export function startClarity(id: unknown) {
  const s = String(id || '').trim();
  if (projectId || !/^[a-z0-9]{6,20}$/i.test(s) || !isStore()) return;
  projectId = s;
  window.addEventListener('consent-changed', applyChoice);
  applyChoice();
  consent.setActive('analytics', 'Microsoft Clarity');
}
