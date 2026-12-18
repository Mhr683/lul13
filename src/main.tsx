/// <reference types="vite-plugin-pwa/client" />
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import {applyPortalBranding} from './portalBranding';
import {captureInstallPrompt} from './hooks/usePWAInstall';
import {takeLinkSecrets} from './services/linkSecrets';

// Private keys in a link (order tracking token, cart reminder key) leave the address bar before any
// analytics or advertising tag can read the page address (src/services/linkSecrets.ts)
takeLinkSecrets();

// seller.<domain>/ and admin.<domain>/ answered from the offline cache skip the server's move to
// /seller or /admin, and a page outside the app's scope cannot be installed: go there now.
const portalHome = /^(seller|admin)\./i.exec(location.hostname)?.[1]?.toLowerCase();
if (portalHome && (location.pathname === '/' || location.pathname === '/index.html')) {
  location.replace(`/${portalHome}${location.search}${location.hash}`);
}

// Point the page at the right app (store / Seller Center / admin) before the browser decides what
// "Install" means, and keep the install prompt even if it fires before the page has rendered.
applyPortalBranding();
captureInstallPrompt();

// The installed app keeps a copy of the store's code. Check for a new version on start, every hour
// and whenever the app comes back to the foreground, and reload as soon as it is installed, so
// customers and admins never keep running an old version.
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    const check = () => {
      if (navigator.onLine) registration.update().catch(() => {});
    };
    setInterval(check, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  },
});

createRoot(document.getElementById('root')!).render(<App />);
