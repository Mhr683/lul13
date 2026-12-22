// Microsoft Clarity (heatmaps and session recordings) for the customer store. The project ID comes
// from the server (CLARITY_PROJECT_ID in .env, sent with /api/catalog/bootstrap); without it nothing
// is loaded. Seller Center and the admin panel never load it.
//
// Privacy: it counts as "analytics" on the store's cookie notice (src/services/consent.ts), like GA4.
// Before the shopper chooses "Analytics only" or "Accept all", Clarity's file is not loaded at all.
// Choosing "No thanks" later tells Clarity the consent is withdrawn and stops it: without "stop" it only
// drops its cookies and goes on sending what happens on the page (measured 2026-12-22). The _clck / _clsk
// cookies are removed. Ad storage is always reported as denied.
// Text the shopper types is masked by Clarity itself. The pages that show the customer's own name, phone,
// address and orders carry data-clarity-mask="true" (StorefrontView, OrderTrackingPage, AuthPanel, CustomerHelplineDrawer), so
// they are masked in every masking mode of the Clarity project.

import { consent, dropCookies } from './consent';

let projectId = '';
let loaded = false;
let stopped = false;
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
    if (stopped) clarity('start');
    stopped = false;
    clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
  } else if (loaded || consent.analytics() === 'denied') {
    if (loaded && !stopped) {
      clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
      clarity('stop');
      stopped = true;
    }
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
