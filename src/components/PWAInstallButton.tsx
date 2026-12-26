import React, { Suspense, lazy, useState } from 'react';
import { Download, Laptop, Smartphone, Apple, CheckCircle2, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
// The install guide's code loads only when someone opens it
const PWAInstallModalLazy = lazy(() => import('./PWAInstallModal').then((m) => ({ default: m.PWAInstallModal })));
const PWAInstallModal: React.FC<{ isOpen: boolean; onClose: () => void }> = (props) =>
  props.isOpen ? (
    <Suspense fallback={null}>
      <PWAInstallModalLazy {...props} />
    </Suspense>
  ) : null;
import { useStore } from '../context/StoreContext';
import { portalAppName, portalFromLocation } from '../portalBranding';
import { useOff } from '../services/functionSwitches';

const BANNER_CLOSED_KEY = 'pwa_banner_closed';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'pill' | 'footer' | 'onDark' | 'block';
  className?: string;
}

const PWAInstallButtonOpen: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { settings } = useStore();
  const { isInstallable, isInstalled, isIOS, isAndroid, isDesktop, install } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);
  // The strip can be hidden for this visit; it comes back the next time the site is opened
  const [bannerClosed, setBannerClosed] = useState(() => {
    try {
      return sessionStorage.getItem(BANNER_CLOSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const closeBanner = () => {
    setBannerClosed(true);
    try {
      sessionStorage.setItem(BANNER_CLOSED_KEY, '1');
    } catch {}
  };

  // Opens the browser's own install box straight away; the how-to guide only when the browser has none
  const [busy, setBusy] = useState(false);
  const handleClick = async () => {
    if (busy) return;
    setBusy(true);
    const result = await install();
    setBusy(false);
    if (result === 'unavailable') setModalOpen(true);
  };

  // Get device icon
  const DeviceIcon = isIOS ? Apple : isAndroid ? Smartphone : Laptop;
  const deviceLabel = isIOS ? 'iPhone / iPad' : isAndroid ? 'Android' : 'PC / Laptop';
  const storeName = portalAppName(settings?.storeName || 'Store');

  // Top strip on every portal (store, Seller Center, admin), also before signing in
  if (variant === 'banner') {
    if (isInstalled || bannerClosed) return null;
    const portal = portalFromLocation();
    const why =
      portal === 'SELLER' ? 'manage your shop and orders' : portal === 'ADMIN' ? 'run your store' : 'shop in 1 tap';
    return (
      <>
        <div className={`bg-ink text-white py-2 pl-3 pr-1.5 sm:px-4 flex items-center justify-between gap-2 text-xs border-b border-white/10 ${className}`}>
          <div className="flex items-center gap-2 min-w-0">
            <DeviceIcon className="w-4 h-4 text-gold shrink-0" />
            <span className="leading-snug max-[380px]:hidden">
              Get the <strong>{storeName}</strong> app on your {deviceLabel} to {why}
            </span>
            {/* Narrow phones: a short line, so the strip does not fill half the screen */}
            <span className="hidden max-[380px]:block leading-snug truncate">
              Get the <strong>{storeName.split(' ')[0]}</strong> app
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleClick}
              className="px-3 py-1.5 bg-gold hover:bg-[#ffbe3d] text-ink rounded-md text-2xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </button>
            <button
              type="button"
              onClick={closeBanner}
              aria-label="Hide"
              className="w-7 h-7 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <PWAInstallModal isOpen={modalOpen} onClose={() => setModalOpen(false)} />
      </>
    );
  }

  if (variant === 'footer') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          className={`flex items-center gap-1.5 text-xs text-white/70 hover:text-white transition-colors cursor-pointer ${className}`}
        >
          <DeviceIcon className="w-3.5 h-3.5 text-gold" />
          <span>{isInstalled ? '✓ App Installed' : `Install on ${deviceLabel}`}</span>
        </button>
        <PWAInstallModal isOpen={modalOpen} onClose={() => setModalOpen(false)} />
      </>
    );
  }

  // Seller Center header (dark bar) and admin sidebar (full-width)
  if (variant === 'onDark' || variant === 'block') {
    if (isInstalled) return null;
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          title={`Install ${storeName} on ${deviceLabel}`}
          className={
            variant === 'onDark'
              ? `px-2.5 py-1.5 border border-white/30 text-white text-xs flex items-center gap-1 cursor-pointer hover:bg-white/10 rounded-btn ${className}`
              : `w-full py-2 rounded-btn bg-brand text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:bg-brand-2 ${className}`
          }
        >
          <Download className="w-3.5 h-3.5" />
          <span className={variant === 'onDark' ? 'hidden sm:inline' : ''}>Install App</span>
        </button>
        <PWAInstallModal isOpen={modalOpen} onClose={() => setModalOpen(false)} />
      </>
    );
  }

  // Header button (default)
  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs ${
          isInstalled
            ? 'bg-black/5 text-ink/70 hover:bg-black/10 border border-line'
            : 'bg-gold/15 hover:bg-gold/25 text-gold-deep border border-gold/40'
        } ${className}`}
        title={`Install ${storeName} on ${deviceLabel}`}
      >
        <DeviceIcon className="w-3.5 h-3.5 text-brand shrink-0" />
        <span className="hidden sm:inline">
          {isInstalled ? 'Installed' : 'Install App'}
        </span>
        {!isInstalled && (
          <span className="w-1.5 h-1.5 rounded-full bg-gold animate-pulse"></span>
        )}
      </button>
      <PWAInstallModal isOpen={modalOpen} onClose={() => setModalOpen(false)} />
    </>
  );
};

/** Customers' buttons can be switched off (Admin → Control); Seller Center and Admin keep theirs */
export const PWAInstallButton: React.FC<PWAInstallButtonProps> = (props) =>
  useOff('store.installApp') && portalFromLocation() === 'STOREFRONT' ? null : <PWAInstallButtonOpen {...props} />;
