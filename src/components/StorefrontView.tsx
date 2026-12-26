import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback, Suspense, lazy } from 'react';
import {
  Search,
  ShoppingBag,
  Heart,
  User,
  ArrowRight,
  Star,
  Check,
  Minus,
  Plus,
  Trash2,
  ShieldCheck,
  Truck,
  RotateCcw,
  SlidersHorizontal,
  X,
  Mail,
  Printer,
  Copy,
  ExternalLink,
  CreditCard,
  Smartphone,
  Calendar,
  Building2,
  HelpCircle,
  Info,
  Tag,
  ChevronDown,
  ChevronUp,
  Lock,
  MapPin,
  ArrowLeft,
  Edit3,
  CheckCircle2,
  AlertCircle,
  Package,
  Headphones,
  MessageCircle,
  Phone,
  Menu,
  Loader2,
  Store,
  QrCode,
} from 'lucide-react';
import { walletQrReady } from '../services/walletQr';
import { codForProduct, codMaxOf, codName, codOver, codProblem, codRs } from '../services/codLimit';
import { WalletQrPanel } from './WalletQrPayment';
import { findShops, listShops } from '../services/shopCode';
import { useStore } from '../context/StoreContext';
import { auth } from '../lib/firebase';
import { Product, PaymentMethod, Order } from '../types/store';
import { loadDescription } from '../services/catalogTexts';
import { ProductImage } from './ProductImage';
import { OrderTimeline } from './OrderTimeline';
import { CustomerNotificationsBell } from './CustomerNotificationsBell';
import { OrderChat } from './OrderChat';
import { rememberOrder, tokenForOrder } from '../services/myOrders';
import { linkOrderToken, takeLinkCartKey } from '../services/linkSecrets';
import { GlobalHeaderSearch, searchPage } from './GlobalHeaderSearch';
import { HeaderNavDropdowns } from './HeaderNavDropdowns';
import { buildNavSections, productMatchesNav } from '../data/navMatch';
import type { DetectedAddressPayload } from './GoogleMapsAddressDetector';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo } from './BrandLogo';
import { ProductTypeBadge, ProductTypeIcon } from './ProductTypeIcon';
import { ProductTypePanel } from './ProductTypePanel';
import { PRODUCT_TYPES, optionsKey, optionsSummary, productTypeOf, typeInfo, wholesaleUnitPrice, type LineOptions, type ProductType } from '../services/productTypes';
import { ProductReactions } from './ProductReactions';
import { ProductRatingBadge, SellerRatingBadge, SellerScoreCards, useShopInfo, rankScore } from './SellerRating';
import { ProductGallery } from './ProductGallery';
import { ProductInfoTabs } from './ProductInfoTabs';
import { BundleOffers } from './BundleOffers';
import { BackInStockForm, BoughtTogether, RecentlyViewedStrip, useRecentlyViewed } from './ProductExtras';
import { FollowStoreButton } from './FollowStoreButton';
import { NO_BRAND_LABEL } from '../services/brandRules';
import { statedSize, statedWeight } from '../services/productInfo';
import { CardShareButton, ShareProductButton } from './ShareProductButton';
import { callingCodeOf, postalRuleFor } from '../services/intlAddress';
import { CurrencyNote, CurrencySelector, LocalPrice } from './CurrencyDisplay';
import { setVisitorCountry, useCurrency, useVisitorCountry } from '../services/currency';
import { routingScore } from '../services/productShipping';
import { ShipsBadge } from './ShipsBadge';
import { CheckoutClosed, StoreClosedNotice } from './StoreClosedNotice';
import { ORDERS_CLOSED, useCheckOpen, useStoreClosed } from '../services/storeOpen';
import { useOff } from '../services/functionSwitches';
import { CardPaymentStatus } from './CardPaymentStatus';
import { OrderCancelBox } from './OrderCancelBox';
import { HeroSlider, TrendingTicker } from './HeroSlider';
import { TopSellersStrip } from './TopSellersStrip';
import { BecomeSellerBanner, sellerCenterUrl } from './BecomeSellerBanner';
import { QuestionAnswerNotifier } from './QuestionAnswerNotifier';
import { PolicyDocument } from './PolicyDocument';
import { ShopByCategory } from './ShopByCategory';
import { EmptyBox, ProductSkeleton, ProductsWait } from './StoreStates';
import { StoreTabs, type StoreTab } from './StoreTabs';
import { CUSTOMER_PROTECTION } from '../data/policies';
import { withFlashPrices, referralOf, type Campaign, campaignProducts } from '../services/promotions';
import { findVariant, hasVariants, variantPrice } from '../services/productVariants';
import { track } from '../services/analytics';
import { catSlug, categoryPath, productPath, shopPath, spaClick } from '../services/storeLinks';
import { showPageHead } from '../services/pageHead';
import { consent } from '../services/consent';
import ConsentNotice from './ConsentNotice';
import {
  WelcomeOfferPopup,
  DailyDeals,
  SocialProofToast,
  CampaignPage,
  ReferAndEarnCard,
  liveCampaigns,
  fetchReferral,
  type ReferralInfo,
} from './GrowthWidgets';

// The seller's customer rating under "Sold & shipped by" on the product page
const PdpSellerRating: React.FC<{ sellerId: string }> = ({ sellerId }) => {
  const shop = useShopInfo(sellerId);
  return shop ? (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-soft">Seller rating:</span>
        <SellerRatingBadge shop={shop} />
      </div>
      <SellerScoreCards shop={shop} />
    </div>
  ) : null;
};
import { SHIPPING_METHODS, calculateShippingFee, formatDualPrice, formatPKR } from '../services/abstractions';
import { ShippingCalculationService, ShippingCalculationResponse } from '../services/shippingService';
import {
  ALL_WORLD_COUNTRIES,
  getStatesForCountry,
  getCitiesForState,
  getSuggestedPakistanPostalCode,
  getTehsilsForDistrict,
  verifyAddressAndIdentity,
  verifyPaymentInstrument,
  detectCardBrand,
} from '../services/addressAndPaymentVerification';
import type { PolicyPageType } from './StorePolicyPages';
import { formatMoney } from '../services/currency';

// Loaded only when needed (checkout map, policy/tracking pages) to keep the first download small
const GoogleMapsAddressDetector = lazy(() =>
  import('./GoogleMapsAddressDetector').then((m) => ({ default: m.GoogleMapsAddressDetector }))
);
const StorePolicyPages = lazy(() => import('./StorePolicyPages').then((m) => ({ default: m.StorePolicyPages })));
// Opened only on a tap (help drawer) or on a shop's own page
const CustomerHelplineDrawer = lazy(() => import('./CustomerHelplineDrawer').then((m) => ({ default: m.CustomerHelplineDrawer })));
const SellerShopPage = lazy(() => import('./SellerShopPage').then((m) => ({ default: m.SellerShopPage })));
import { AuthModal } from './AuthPanel';
import { CheckoutEmailVerify, loadVerifiedEmails } from './CheckoutEmailVerify';
import { FieldHint, FieldStatus, fieldBorder, fieldLook } from './CheckoutField';
import { MyProfilePanel, useCustomerBook } from './MyProfilePanel';
import { AccountDeletionRow } from './DeleteAccount';
import type { SavedAddress } from '../services/customerProfile';
import type { ShippingAddress } from '../services/intlAddress';
import { dayText, soldOutText } from '../services/shopBreak';

// Last delivery address used on this device (prefills the next checkout)
const SAVED_ADDRESS_KEY = 'store_checkout_address_v1';

/** How many different pictures a product has (0-9); the default store order shows the fullest first */
function picCount(p: { primaryImage?: string; images?: string[] }): number {
  const set = new Set<string>();
  if (p.primaryImage) set.add(p.primaryImage);
  for (const u of p.images || []) if (u) set.add(u);
  return Math.min(9, set.size);
}

type StoreSubView =
  | 'HOME'
  | 'CATALOG'
  | 'PRODUCT_DETAIL'
  | 'CHECKOUT'
  | 'ACCOUNT'
  | 'WISHLIST'
  | 'REFUND_POLICY'
  | 'TERMS'
  | 'PRIVACY_POLICY'
  | 'SHIPPING_POLICY'
  | 'CONTACT_US'
  | 'DELETE_ACCOUNT'
  | 'ORDER_TRACKING'
  | 'SHOP'
  | 'CAMPAIGN';

// Reads the screen from the address bar (#product/<id>, #catalog, #track, /refund-policy, ...)
function parseStoreRoute(): { view: StoreSubView; arg: string } {
  const rawHash = window.location.hash;
  const path = window.location.pathname.toLowerCase();
  const hash = rawHash.toLowerCase().split('?')[0];
  // The store's real page addresses: /p/<productId>, /s/<sellerId> and /c/<category-slug> (the server
  // opens the store itself at these addresses). Old "#product/..", "#shop/.." and "#catalog?cat=.."
  // links keep working (read below) and are rewritten to these addresses.
  const shared = /^\/(p|s|c)\/([^/]+)\/?$/i.exec(window.location.pathname);
  if (shared && !rawHash) {
    let arg = shared[2];
    try {
      arg = decodeURIComponent(arg);
    } catch {
      /* kept as it is */
    }
    const kind = shared[1].toLowerCase();
    return kind === 'p' ? { view: 'PRODUCT_DETAIL', arg } : kind === 's' ? { view: 'SHOP', arg } : { view: 'CATALOG', arg: catSlug(arg) };
  }
  const oldCatalog = /^#catalog\?(.*)$/i.exec(rawHash);
  if (oldCatalog) return { view: 'CATALOG', arg: catSlug(new URLSearchParams(oldCatalog[1]).get('cat') || '') };
  // Product, seller and campaign ids are case-sensitive, so they are read from the original hash
  const withArg = /^#(product|shop|campaign)\/(.+)$/i.exec(rawHash);
  if (withArg) {
    const kind = withArg[1].toLowerCase();
    const arg = decodeURIComponent(withArg[2]);
    if (kind === 'product') return { view: 'PRODUCT_DETAIL', arg };
    if (kind === 'shop') return { view: 'SHOP', arg };
    return { view: 'CAMPAIGN', arg };
  }
  const is = (...names: string[]) => names.some((n) => path === `/${n}` || hash === `#${n}`);
  if (is('catalog')) return { view: 'CATALOG', arg: '' };
  if (is('checkout')) return { view: 'CHECKOUT', arg: '' };
  if (hash === '#checkout/address') return { view: 'CHECKOUT', arg: 'address' };
  if (hash === '#checkout/payment') return { view: 'CHECKOUT', arg: 'payment' };
  if (hash === '#order-placed') return { view: 'CHECKOUT', arg: 'done' };
  if (is('account')) return { view: 'ACCOUNT', arg: '' };
  if (is('wishlist')) return { view: 'WISHLIST', arg: '' };
  if (is('refund-policy')) return { view: 'REFUND_POLICY', arg: '' };
  if (is('terms', 'terms-and-conditions')) return { view: 'TERMS', arg: '' };
  if (is('privacy-policy')) return { view: 'PRIVACY_POLICY', arg: '' };
  if (is('shipping-policy')) return { view: 'SHIPPING_POLICY', arg: '' };
  if (is('contact', 'contact-us')) return { view: 'CONTACT_US', arg: '' };
  if (is('delete-account')) return { view: 'DELETE_ACCOUNT', arg: '' };
  if (is('track', 'track-order', 'order-tracking')) return { view: 'ORDER_TRACKING', arg: '' };
  return { view: 'HOME', arg: '' };
}

// The "order placed" page: a copy of what was ordered (the cart is emptied once the order is placed)
const DONE_KEY = 'order_done_v1';
type DoneSummary = {
  orderNumbers: string[];
  items: { name: string; variantLabel?: string; quantity: number; price: number; image?: string }[];
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  /** A price or the delivery charge rose while the checkout was open, and the customer agreed */
  changed?: number;
  total: number;
  paymentMethod: string;
  address: string;
  email: string;
  digital: boolean;
  quote: boolean;
};

// Checkout step from the address: #checkout = order summary, #checkout/address, #checkout/payment,
// #order-placed = the "your order has been placed" page
function checkoutStepFromArg(arg: string): 0 | 1 | 2 | 3 {
  return arg === 'done' ? 3 : arg === 'payment' ? 2 : arg === 'address' ? 1 : 0;
}
function checkoutStepFromHash(): 0 | 1 | 2 | 3 {
  const r = parseStoreRoute();
  return r.view === 'CHECKOUT' ? checkoutStepFromArg(r.arg) : 0;
}

// The screen drawn first. A shared link or a refresh opens its screen straight away, so the home page
// does not flash first (a refresh stays on the same screen).
function firstStoreRoute(): { view: StoreSubView; arg: string } {
  return parseStoreRoute();
}

// The address of a screen (the opposite of parseStoreRoute)
function storeRouteUrl(view: StoreSubView, arg: string): string {
  // Public pages have real addresses (the same ones the server, the sitemap and Google use); the
  // customer's own screens (checkout, account, wishlist, tracking) stay after "#" on the home address
  const fixed: Partial<Record<StoreSubView, string>> = {
    CHECKOUT: '/#checkout',
    ACCOUNT: '/#account',
    WISHLIST: '/#wishlist',
    REFUND_POLICY: '/refund-policy',
    TERMS: '/terms',
    PRIVACY_POLICY: '/privacy-policy',
    SHIPPING_POLICY: '/shipping-policy',
    CONTACT_US: '/contact',
    DELETE_ACCOUNT: '/delete-account',
    ORDER_TRACKING: '/#track',
  };
  if (view === 'CHECKOUT' && (arg === 'address' || arg === 'payment')) return `/#checkout/${arg}`;
  if (view === 'CHECKOUT' && arg === 'done') return '/#order-placed';
  if (view === 'PRODUCT_DETAIL') return productPath(arg);
  if (view === 'SHOP') return shopPath(arg);
  if (view === 'CATALOG') return arg ? `/c/${arg}` : '/catalog';
  if (view === 'CAMPAIGN') return `/#campaign/${encodeURIComponent(arg)}`;
  return fixed[view] || '/';
}


// Secret of this device's "finish my order" link in the cart reminder e-mail (a new one every 7 days)
function cartLinkToken(): string {
  const KEY = 'cart_link_token_v1';
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && /^[a-f0-9]{32}$/.test(saved.t) && Date.now() - saved.at < 7 * 86400_000) return saved.t;
  } catch {}
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const t = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    localStorage.setItem(KEY, JSON.stringify({ t, at: Date.now() }));
  } catch {}
  return t;
}

/** Opens / closes the phone menu from anywhere in the store page */
type MobileMenuApi = { open: () => void; close: () => void };
/** The phone menu with its own state: opening it, or a section inside it, re-draws only the menu.
 * render() is the menu itself (written in StorefrontView, so it uses the page's current values). */
const MobileMenuHost: React.FC<{
  apiRef: React.MutableRefObject<MobileMenuApi | null>;
  render: (expanded: string | null, setExpanded: (id: string | null) => void, ready: boolean) => React.ReactNode;
}> = ({ apiRef, render }) => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  // "ready": the longer part of the menu (sections, policies, the ~150-option currency list) is added
  // one frame after the menu has appeared, so the tap shows the menu at once on slow phones
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!open) return setReady(false);
    let t = 0;
    const f = requestAnimationFrame(() => (t = window.setTimeout(() => setReady(true), 0)));
    // no frames (e.g. a hidden window): shown after 0.1 s anyway
    const backup = window.setTimeout(() => setReady(true), 100);
    return () => {
      cancelAnimationFrame(f);
      clearTimeout(t);
      clearTimeout(backup);
    };
  }, [open]);
  apiRef.current = { open: () => setOpen(true), close: () => setOpen(false) };
  return open ? <>{render(expanded, setExpanded, ready)}</> : null;
};

// The customer store. The admin console (/admin) and Seller Center (/seller) are separate apps with
// their own links, so nothing here leads to the admin console.
export const StorefrontView: React.FC = () => {
  const {
    products: catalogProducts,
    categories: savedCategories,
    reviews,
    orders,
    cart,
    wishlist,
    appliedCoupon,
    couponAmount,
    couponProblem,
    bundles,
    loadBundles,
    bundleUses,
    bundleAmount,
    settings,
    firebaseUser,
    codeSignIn,
    userProfile,
    isAdmin,
    emailVerified,
    signInWithGoogle,
    signOut,
    resendVerificationEmail,
    refreshAccount,
    addToCart,
    removeFromCart,
    updateCartQuantity,
    clearCart,
    applyCouponCode,
    removeCoupon,
    toggleWishlist,
    placeOrder,
    acceptOrRejectShippingQuote,
    submitReview,
    showToast,
    authReady,
    loadDescriptions,
  } = useStore();

  // Live flash deals become the price (the normal price shows crossed out); re-checked every minute
  const [minuteTick, setMinuteTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMinuteTick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const products = useMemo(() => withFlashPrices(catalogProducts), [catalogProducts, minuteTick]);
  // Category filters: the saved categories plus any category a live product uses that is not saved
  // (a seller's product in "Crochet" or "Women's Clothing" must be reachable from the filter too)
  const categories = useMemo(() => {
    const known = new Set(savedCategories.map((c) => c.name.trim().toLowerCase()));
    const extra = new Map<string, string>();
    for (const p of catalogProducts) {
      const name = String(p.category || '').trim();
      if (p.status === 'ACTIVE' && name && !known.has(name.toLowerCase()) && !extra.has(name.toLowerCase())) extra.set(name.toLowerCase(), name);
    }
    const added = [...extra.values()]
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ id: `auto-${name}`, name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }));
    return [...savedCategories, ...added];
  }, [savedCategories, catalogProducts]);
  const campaignsLive = useMemo(() => liveCampaigns(settings), [settings, minuteTick]);
  const [openCampaign, setOpenCampaign] = useState<Campaign | null>(null);

  // Prices are shown in the shopper's currency (formatMoney); re-render when it or the rates change
  useCurrency();
  const [firstRoute] = useState(firstStoreRoute);
  const [subView, setSubView] = useState<StoreSubView>(firstRoute.view === 'PRODUCT_DETAIL' || firstRoute.view === 'CAMPAIGN' ? 'HOME' : firstRoute.view);
  // A product link waits for the catalog: a loader is shown meanwhile instead of the home page
  const [openingProductLink, setOpeningProductLink] = useState(firstRoute.view === 'PRODUCT_DETAIL');
  useEffect(() => {
    if (!openingProductLink) return;
    const t = setTimeout(() => setOpeningProductLink(false), 12_000);
    return () => clearTimeout(t);
  }, [openingProductLink]);
  const subViewRef = useRef<StoreSubView>('HOME');
  subViewRef.current = subView;

  // "Leave the store?" question shown when the back button would close the site
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const leavingRef = useRef(false);
  const stayInStore = () => {
    setExitConfirmOpen(false);
    // Puts the entry back on top of the marker (done on a tap, so Chrome keeps it)
    if (window.history.state?.exitMarker) {
      window.history.pushState({ inSite: true, y: window.scrollY }, '', '/');
    }
  };
  const leaveStore = () => {
    leavingRef.current = true;
    setExitConfirmOpen(false);
    // From the marker to the page before the store; an installed app closes
    window.history.back();
    setTimeout(() => {
      // Nothing before the store in this tab: the window is closed where the browser allows it
      window.close();
      leavingRef.current = false;
    }, 600);
  };
  // The seller whose shop page is open (#shop/<sellerId>)
  const [shopSellerId, setShopSellerId] = useState<string | null>(firstRoute.view === 'SHOP' ? firstRoute.arg : null);
  const openShop = (sellerId: string) => {
    setShopSellerId(sellerId);
    setSubView('SHOP');
    window.history.pushState({ inSite: true, y: 0 }, '', shopPath(sellerId));
    window.scrollTo({ top: 0 });
  };
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [isHelplineOpen, setIsHelplineOpen] = useState(false);
  // the help drawer's code is downloaded the first time it opens; it then stays (keeps its chat)
  const helplineUsed = useRef(false);
  if (isHelplineOpen) helplineUsed.current = true;
  const [helplineInitialTab, setHelplineInitialTab] = useState<'AI_CHAT' | 'WHATSAPP' | 'EMAIL' | 'PHONE'>('AI_CHAT');
  const [helplineOrderNumber, setHelplineOrderNumber] = useState<string | undefined>(undefined);

  // WhatsApp number normalization for store links
  const cleanWa = String(settings.whatsappNumber || settings.helplineWhatsApp || '').replace(/[^0-9]/g, '');
  const storeEmail = settings.helplineEmail || settings.contactEmail || settings.supportEmail || '';

  // The bag as the analytics services take it
  const cartForGa = () => cart.map((i) => ({ id: i.productId, name: i.name, category: i.category, price: i.price, quantity: i.quantity, variant: i.variantLabel }));
  // Footer "Buying guides" link once a guide is published (flag from the catalog bootstrap)
  const [hasBlog, setHasBlog] = useState(() => !!(window as any).__hasBlog);
  useEffect(() => {
    const on = () => setHasBlog(true);
    window.addEventListener('has-blog', on);
    return () => window.removeEventListener('has-blog', on);
  }, []);
  // GA4 view_cart when the bag opens
  useEffect(() => {
    if (cartDrawerOpen) track.viewCart(cartForGa());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartDrawerOpen]);
  useEffect(() => {
    if (subView === 'SHOP' && shopSellerId) track.shopView(shopSellerId);
  }, [subView, shopSellerId]);

  // Festival campaign page (#campaign/<slug>)
  const campaignSlugRef = useRef('');
  useEffect(() => {
    if (subView !== 'CAMPAIGN' || openCampaign) return;
    const c = campaignsLive.find((x) => x.slug.toLowerCase() === campaignSlugRef.current);
    if (c) setOpenCampaign(c);
  }, [subView, openCampaign, campaignsLive]);
  const showCampaign = (c: Campaign) => {
    setOpenCampaign(c);
    campaignSlugRef.current = c.slug.toLowerCase();
    setSubView('CAMPAIGN');
    window.history.pushState({ inSite: true, y: 0 }, '', `/#campaign/${encodeURIComponent(c.slug)}`);
    window.scrollTo({ top: 0 });
  };

  const pendingProductIdRef = useRef('');
  const [pendingProductTick, setPendingProductTick] = useState(0);
  // The category of a /c/<slug> address (null: nothing to choose; '': all products)
  const pendingCatSlugRef = useRef<string | null>(firstRoute.view === 'CATALOG' ? firstRoute.arg : null);
  const [catSlugTick, setCatSlugTick] = useState(0);
  // An order was just placed: the back button never returns to the (now empty) checkout steps
  const orderDoneRef = useRef(false);

  // URL routing. Every screen has its own address, so the browser's and the phone's back button
  // return to the previous screen (product -> list -> home) instead of leaving the site.
  useEffect(() => {
    // A refresh stays on the same screen: the address is kept and read below.
    // The first history entry of the visit becomes a "leave the store" marker (the home page) with the
    // real entry on top, so the back button asks before leaving. Chrome's back button skips entries a
    // page adds before the visitor has touched it, so the marker is added on the first tap.
    const armEvents = ['pointerup', 'touchend', 'keydown', 'click'] as const;
    const armExitGuard = () => {
      armEvents.forEach((n) => window.removeEventListener(n, armExitGuard, true));
      const st = window.history.state;
      if (st?.inSite || st?.exitMarker) return;
      const href = window.location.href;
      const landedOn = parseStoreRoute().view;
      // Written past the listeners the tags put on history.pushState: these entries are not pages the
      // customer opened, and the Meta Pixel would count each of them
      const put = (how: 'pushState' | 'replaceState', state: unknown, url: string) => History.prototype[how].call(window.history, state, '', url);
      put('replaceState', { exitMarker: true }, '/');
      // Came from a shared link (a shop, product, campaign...): back goes to the store's home page
      // first, so the customer can look at the rest of the store; back again asks before leaving
      if (landedOn !== 'HOME') put('pushState', { inSite: true, y: 0 }, '/');
      put('pushState', { ...(st || {}), inSite: true }, href);
    };
    armEvents.forEach((n) => window.addEventListener(n, armExitGuard, true));

    const handleUrlRoute = (e?: Event) => {
      if (typeof window === 'undefined') return;
      if (e?.type === 'popstate' && searchPage.open) return; // only the search page was closed
      if (window.history.state?.exitMarker) {
        if (e?.type !== 'popstate' || leavingRef.current) return;
        // Back pressed on the first screen: the home page is shown with the "Leave?" question.
        // Pressing back again leaves; "Stay" puts the entry back.
        setSubView('HOME');
        setCartDrawerOpen(false);
        setMobileMenuOpen(false);
        setExitConfirmOpen(true);
        return;
      }
      const route = parseStoreRoute();
      // Back from the "order placed" page (or past it): the home page, not the old checkout steps
      if (route.view === 'CHECKOUT' && route.arg !== 'done' && orderDoneRef.current) {
        window.history.replaceState({ inSite: true, y: 0 }, '', '/');
        setCheckoutStep(0);
        setSubView('HOME');
        window.scrollTo(0, 0);
        return;
      }
      if (route.view === 'PRODUCT_DETAIL') {
        // Opened once the catalog is loaded (also for links such as a back-in-stock email)
        pendingProductIdRef.current = route.arg;
        setPendingProductTick((n) => n + 1);
      } else {
        // /c/<slug> (or /catalog): the category is chosen once the catalog has loaded
        if (route.view === 'CATALOG') {
          pendingCatSlugRef.current = route.arg;
          setCatSlugTick((n) => n + 1);
        }
        if (route.view === 'SHOP') setShopSellerId(route.arg);
        if (route.view === 'CAMPAIGN') {
          campaignSlugRef.current = route.arg.toLowerCase();
          setOpenCampaign(null);
        }
        if (route.view === 'ORDER_TRACKING') {
          const ord = new URLSearchParams(window.location.search).get('order');
          if (ord) setTrackingOrderInput(ord);
        }
        if (route.view === 'CHECKOUT') setCheckoutStep(checkoutStepFromArg(route.arg));
        setSubView(route.view);
      }
      if (e?.type === 'popstate') {
        // Going back closes open panels and returns to where the customer was on that screen
        setCartDrawerOpen(false);
        setMobileMenuOpen(false);
        const y = Number((e as PopStateEvent).state?.y) || 0;
        setTimeout(() => window.scrollTo(0, y), 80);
        setTimeout(() => window.scrollTo(0, y), 450);
      }
    };

    handleUrlRoute();
    window.addEventListener('popstate', handleUrlRoute);
    window.addEventListener('hashchange', handleUrlRoute);
    return () => {
      armEvents.forEach((n) => window.removeEventListener(n, armExitGuard, true));
      window.removeEventListener('popstate', handleUrlRoute);
      window.removeEventListener('hashchange', handleUrlRoute);
    };
  }, []);

  // The scroll position is kept in the current history entry, so going back lands at the same place
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const keep = () => {
      clearTimeout(t);
      t = undefined;
      try {
        window.history.replaceState({ ...(window.history.state || {}), y: window.scrollY }, '');
      } catch {
        /* some browsers limit how often this may be called */
      }
    };
    const onScroll = () => {
      clearTimeout(t);
      t = setTimeout(keep, 300);
    };
    // Who puts the page back at its place after back / forward: inside the store the page itself (above), as the
    // browser remembers the place only once the next screen is drawn. A page that is left or refreshed: the browser
    const placeBy = (who: ScrollRestoration) => {
      try {
        if (window.history.scrollRestoration !== who) window.history.scrollRestoration = who;
      } catch {
        /* an old browser without this setting */
      }
    };
    // A click may open another screen: the place is kept before, also right after scrolling
    const onClick = () => {
      if (t) keep();
      placeBy('manual');
    };
    const onLeave = () => placeBy('auto');
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('click', onClick, true);
    window.addEventListener('pagehide', onLeave);
    document.addEventListener('visibilitychange', onLeave);
    return () => {
      clearTimeout(t);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('pagehide', onLeave);
      document.removeEventListener('visibilitychange', onLeave);
    };
  }, []);

  // Search & Filter states
  const [searchQuery, setSearchQuery] = useState('');
  // GA4 search: sent once the shopper stops typing (1.5 s); phone numbers / e-mails are never sent
  useEffect(() => {
    if (searchQuery.trim().length < 2) return;
    const t = setTimeout(() => track.search(searchQuery), 1500);
    return () => clearTimeout(t);
  }, [searchQuery]);
  // A category page (/c/<slug>, or an old #catalog?cat=<name> link) opens the catalog filtered to it
  const [activeCategory, setActiveCategory] = useState<string>(() => {
    const slug = pendingCatSlugRef.current;
    if (!slug) return 'ALL';
    const name = categories.find((c) => catSlug(c.name) === slug)?.name || products.find((p) => catSlug(p.category) === slug)?.category;
    if (name) pendingCatSlugRef.current = null;
    return name || 'ALL';
  });
  const [activeSubcategory, setActiveSubcategory] = useState<string>('ALL');
  // The category named by the address, as soon as the catalog has it (an unknown one: all products)
  useEffect(() => {
    const slug = pendingCatSlugRef.current;
    if (slug === null) return;
    if (!slug) {
      pendingCatSlugRef.current = null;
      setActiveCategory('ALL');
      return;
    }
    const name = categories.find((c) => catSlug(c.name) === slug)?.name || products.find((p) => catSlug(p.category) === slug)?.category;
    if (name) {
      pendingCatSlugRef.current = null;
      setActiveCategory(name);
      setActiveSubcategory('ALL');
    } else if (products.length) {
      pendingCatSlugRef.current = null;
      setActiveCategory('ALL');
    }
  }, [catSlugTick, categories, products]);
  const [activeCollection, setActiveCollection] = useState<'ALL' | 'NEW_ARRIVALS' | 'BEST_SELLERS' | 'OFFERS'>('ALL');
  // "Shop by type": physical, digital products, services, wholesale, rent, ... (src/services/productTypes.ts)
  const [activeType, setActiveType] = useState<ProductType | 'ALL'>('ALL');
  // The phone menu keeps its open/closed state (and which section is open) in MobileMenuHost, so a
  // tap on ☰ re-draws only the menu, not the whole store page (that took ~0.5 s on a slow phone)
  const menuApi = useRef<MobileMenuApi | null>(null);
  const setMobileMenuOpen = useCallback((open: boolean) => (open ? menuApi.current?.open() : menuApi.current?.close()), []);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [activeBrand, setActiveBrand] = useState<string>('ALL');
  const [priceCeiling, setPriceCeiling] = useState<number>(500000);
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  // Phones: the category / brand / price filters stay folded behind a button, so products show first
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<'RELEVANCE' | 'NEWEST' | 'PRICE_ASC' | 'PRICE_DESC' | 'RATING'>('RELEVANCE');

  // Product Detail state
  const [selectedVariant, setSelectedVariant] = useState<string>('Standard Edition');
  // The seller's colour / size choice on the product page decides the price and stock shown
  const detailHasVariants = Boolean(selectedProduct && hasVariants(selectedProduct));
  const detailVariant = selectedProduct && detailHasVariants ? findVariant(selectedProduct, selectedVariant) : undefined;
  const detailPrice = selectedProduct ? variantPrice(selectedProduct.price, detailVariant) : 0;
  const detailStock = selectedProduct ? (detailHasVariants ? detailVariant?.stock ?? 0 : selectedProduct.stock) : 0;
  const [detailQty, setDetailQty] = useState<number>(1);
  // The kind of product (src/services/productTypes.ts): the customer's choices (rental days, text to
  // print, job details) and the smallest quantity (wholesale minimum)
  const detailType: ProductType = productTypeOf(selectedProduct);
  const [detailOptions, setDetailOptions] = useState<LineOptions>({});
  const detailMinQty = detailType === 'WHOLESALE' ? selectedProduct?.typeDetails?.minOrderQty || 1 : 1;
  useEffect(() => {
    setDetailOptions({});
    setDetailQty(selectedProduct && productTypeOf(selectedProduct) === 'WHOLESALE' ? selectedProduct.typeDetails?.minOrderQty || 1 : 1);
  }, [selectedProduct?.id]);
  // Products this browser opened (saved on the device; shown on the home and product pages)
  const recentlyViewed = useRecentlyViewed();

  // Review Form state
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');

  // Coupon Input in Cart
  const [couponInput, setCouponInput] = useState('');
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);
  useEffect(() => {
    if (!appliedCoupon) setCouponFeedback((text) => (text && / applied/.test(text) ? null : text));
  }, [appliedCoupon]);

  // Multi-Step Checkout & Anti-Fraud Verification State (All 250+ World Countries, 5,000+ States, 150,000+ Cities)
  // 0 order summary · 1 address · 2 payment · 3 confirmation (0–2 are kept in the address, so a refresh stays on the step)
  const [checkoutStep, setCheckoutStep] = useState<0 | 1 | 2 | 3>(() => checkoutStepFromHash());
  // The profile of an account without a name holds the part of the e-mail before the @: not a name for a parcel
  const profileName = userProfile?.name && userProfile.name !== (userProfile.email || '').split('@')[0] ? userProfile.name : '';
  const [customerName, setCustomerName] = useState(profileName);
  const [customerEmail, setCustomerEmail] = useState(userProfile?.email || '');
  const [countryIso, setCountryIso] = useState('PK');
  // Shopper's country for smart routing (link / IP guess); a delivery country chosen at checkout replaces it
  const visitorCountry = useVisitorCountry();
  const countryTouched = useRef(false);
  useEffect(() => {
    if (!countryTouched.current) {
      countryTouched.current = true;
      return;
    }
    setVisitorCountry(countryIso);
  }, [countryIso]);
  const [country, setCountry] = useState('Pakistan');
  const [stateIso, setStateIso] = useState('PB');
  const [stateProvince, setStateProvince] = useState('Punjab');
  const [district, setDistrict] = useState('Lahore');
  const [tehsil, setTehsil] = useState('Model Town');
  const [customTehsil, setCustomTehsil] = useState('');
  const [isCustomTehsil, setIsCustomTehsil] = useState(false);
  const city = district;
  const setCity = setDistrict;
  const [streetAddress, setStreetAddress] = useState('');
  // International addresses: the city is typed (Pakistan picks a district from the list), plus a
  // second address line (apartment, floor, area) for every country
  const [intlCity, setIntlCity] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [customerPhone, setCustomerPhone] = useState(userProfile?.phone || '');

  // Prefill checkout contact details once a signed-in customer's profile loads
  useEffect(() => {
    if (!userProfile) return;
    setCustomerName((prev) => prev || profileName);
    setCustomerEmail((prev) => prev || userProfile.email || '');
    setCustomerPhone((prev) => prev || userProfile.phone || '');
  }, [userProfile]);

  // Last delivery address: this device's saved one first, else the one on the customer's account
  // (users/{uid}.defaultAddress, kept by the server with each order). Applied once, before typing.
  const addressPrefilledRef = useRef(false);
  useEffect(() => {
    if (addressPrefilledRef.current || streetAddress.trim()) return;
    let saved: any = null;
    try {
      saved = JSON.parse(localStorage.getItem(SAVED_ADDRESS_KEY) || 'null');
    } catch {}
    const fromAccount = userProfile?.defaultAddress;
    if (!saved && !fromAccount) return;
    addressPrefilledRef.current = true;
    if (saved && saved.countryIso) {
      setCountryIso(saved.countryIso);
      setCountry(saved.country || saved.countryIso);
      setStateIso(saved.stateIso || '');
      setStateProvince(saved.stateProvince || '');
      setDistrict(saved.district || '');
      setTehsil(saved.tehsil || '');
      setIntlCity(saved.intlCity || '');
      setStreetAddress(saved.streetAddress || '');
      setAddressLine2(saved.addressLine2 || '');
      setPostalCode(saved.postalCode || '');
      setCustomerPhone((p) => p || saved.phone || '');
      setCustomerName((p) => p || saved.name || '');
      setCustomerEmail((p) => p || saved.email || '');
      return;
    }
    fillAddress(fromAccount!);
  }, [userProfile]);

  // Puts a saved address into the checkout form (account's last address, or one from the address book)
  function fillAddress(a: ShippingAddress, opts: { name?: string; overwritePhone?: boolean } = {}) {
    const iso = String(a.countryCode || 'PK').toUpperCase();
    setCountryIso(iso);
    setCountry(a.countryName || iso);
    const st = getStatesForCountry(iso).find((s) => s.name === a.state);
    setStateIso(st?.isoCode || 'CENTRAL');
    setStateProvince(a.state || '');
    setIsCustomTehsil(false);
    setCustomTehsil('');
    if (iso === 'PK') {
      setDistrict(a.city);
      if (a.area && !getTehsilsForDistrict(a.city).includes(a.area)) {
        setIsCustomTehsil(true);
        setCustomTehsil(a.area);
      } else setTehsil(a.area || '');
    } else setIntlCity(a.city);
    setStreetAddress(a.line1 || '');
    setAddressLine2(a.line2 || '');
    setPostalCode(a.postalCode || '');
    const phone = a.phoneNumber?.startsWith('+92') ? `0${a.phoneNumber.slice(3)}` : a.phoneNumber || '';
    if (opts.overwritePhone) setCustomerPhone(phone);
    else setCustomerPhone((p) => p || phone);
    if (opts.name) setCustomerName(opts.name);
  }

  // Signed-in customer's saved addresses (My Account): the default one fills the checkout, and the
  // customer can switch with one tap (read only while the checkout is open)
  const addressBook = useCustomerBook(!!firebaseUser && subView === 'CHECKOUT');
  // The server is off: saved pages only, no orders (src/services/storeOpen.ts)
  const { closed: serverOff } = useStoreClosed();
  // Functions the owner switched off (Admin → Control): the server refuses them, here their buttons are not shown
  const ordersOff = useOff('store.orders');
  const codesOff = useOff('store.codes');
  const likesOff = useOff('store.likes');
  const shareOff = useOff('store.share');
  const wishlistOff = useOff('store.wishlist');
  const recentOff = useOff('store.recentlyViewed');
  const finderOff = useOff('store.addressFinder');
  const currencyOff = useOff('store.currency');
  const newShopsOff = useOff('seller.apply');
  const storeClosed = serverOff || ordersOff;
  useCheckOpen(subView === 'CHECKOUT' || cartDrawerOpen);
  const [chosenAddressId, setChosenAddressId] = useState('');
  const chooseSavedAddress = (a: SavedAddress) => {
    setChosenAddressId(a.id);
    fillAddress(a, { name: a.name, overwritePhone: true });
  };
  useEffect(() => {
    if (!addressBook?.addresses.length || chosenAddressId) return;
    chooseSavedAddress(addressBook.addresses.find((a) => a.id === addressBook.defaultId) || addressBook.addresses[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressBook]);

  // Owner's rule: only signed-in customers go past the order summary. "Proceed" asks a guest to log
  // in or sign up, then carries on to the delivery address by itself.
  const [proceedAfterLogin, setProceedAfterLogin] = useState(false);
  useEffect(() => {
    if (!firebaseUser || !proceedAfterLogin) return;
    setProceedAfterLogin(false);
    setAuthModalOpen(false);
    track.checkoutStep('loginDone');
    // The e-mail just proved by signing in goes on the order (not an older one kept on this device)
    if (firebaseUser.emailVerified && firebaseUser.email) setCustomerEmail(firebaseUser.email);
    setCheckoutStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [firebaseUser, proceedAfterLogin]);
  // A guest who lands on the address / payment step (refresh, old link) goes back to the summary
  useEffect(() => {
    if (authReady && !firebaseUser && subView === 'CHECKOUT' && (checkoutStep === 1 || checkoutStep === 2)) setCheckoutStep(0);
  }, [authReady, firebaseUser, subView, checkoutStep]);

  // Where shoppers stop (Admin → Traffic): each step counts once per checkout visit
  const countedSteps = useRef(new Set<string>());
  useEffect(() => {
    if (subView !== 'CHECKOUT') return countedSteps.current.clear();
    const step = proceedAfterLogin && authModalOpen ? 'loginAsked' : firebaseUser && checkoutStep === 1 ? 'address' : firebaseUser && checkoutStep === 2 ? 'payment' : null;
    if (!step || countedSteps.current.has(step)) return;
    countedSteps.current.add(step);
    track.checkoutStep(step);
  }, [subView, checkoutStep, firebaseUser, proceedAfterLogin, authModalOpen]);

  // E-mail proved with a 6-digit code (server/checkoutEmail.ts); the account's own proved e-mail counts
  const [verifiedEmails, setVerifiedEmails] = useState<string[]>([]);
  useEffect(() => {
    if (!firebaseUser || subView !== 'CHECKOUT') return;
    let live = true;
    loadVerifiedEmails()
      .then((list) => live && setVerifiedEmails(list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [firebaseUser, subView]);
  // The account's own proved e-mail counts at once, also while the list is loading or cannot be loaded
  // (the server checks it again when the order is placed)
  const orderEmail = customerEmail.trim().toLowerCase();
  const emailProved = verifiedEmails.includes(orderEmail) || (Boolean(firebaseUser?.emailVerified) && firebaseUser?.email?.toLowerCase() === orderEmail);
  const [shippingMethodId, setShippingMethodId] = useState(SHIPPING_METHODS[0].id);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('COD');
  const [paymentSubMethod, setPaymentSubMethod] = useState<'RAAST' | 'RAAST_SWIFT' | 'NAYAPAY' | 'BANK' | 'JAZZCASH_EASYPAISA'>('RAAST');

  // Customer TID & Manual Transfer Submission States
  const [bankAccountName, setBankAccountName] = useState('Meezan Bank');
  const [walletMobileNumber, setWalletMobileNumber] = useState('');
  const [walletAccountTitle, setWalletAccountTitle] = useState('');
  const [wireReferenceNumber, setWireReferenceNumber] = useState('');
  const [checkoutErrorBanner, setCheckoutErrorBanner] = useState<string | null>(null);
  // Checkout fields the customer has left with something in them; "Continue" pressed (then all of them are looked at)
  const [leftFields, setLeftFields] = useState<Record<string, boolean>>({});
  const [askedToContinue, setAskedToContinue] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const submittingOrderRef = useRef(false);

  const [orderNotes, setOrderNotes] = useState('');
  const [confirmedOrderNumber, setConfirmedOrderNumber] = useState<string | null>(null);
  // What the "order placed" page shows; kept for this browser tab so a refresh shows it again
  const [doneSummary, setDoneSummary] = useState<DoneSummary | null>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(DONE_KEY) || 'null');
      return s && Array.isArray(s.orderNumbers) && s.orderNumbers.length ? s : null;
    } catch {
      return null;
    }
  });
  // A new cart means a new checkout: its steps are normal again
  useEffect(() => {
    if (cart.length > 0) orderDoneRef.current = false;
  }, [cart.length]);
  // The "order placed" address without an order to show (old link): the home page
  useEffect(() => {
    // On the "order placed" page (also after a refresh), back leads home, not to the old steps
    if (subView === 'CHECKOUT' && checkoutStep === 3 && doneSummary) orderDoneRef.current = true;
    if (subView === 'CHECKOUT' && checkoutStep === 3 && !doneSummary) {
      window.history.replaceState({ inSite: true, y: 0 }, '', '/');
      setCheckoutStep(0);
      setSubView('HOME');
    }
  }, [subView, checkoutStep, doneSummary]);
  const [confirmedSplitOrders, setConfirmedSplitOrders] = useState<Order[]>([]);
  const [confirmedOrderAccessToken, setConfirmedOrderAccessToken] = useState<string | null>(null);
  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<any | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [trackingOrderInput, setTrackingOrderInput] = useState('');

  // Opens the tracking page for one of the customer's orders (from the notification bell / order lists)
  const openOrderTracking = (orderNumber: string) => {
    setTrackingOrderInput(orderNumber);
    setTrackingTokenInput(tokenForOrder(orderNumber) || '');
    setSubView('ORDER_TRACKING');
    window.history.pushState({ inSite: true, y: 0 }, '', '/#track');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // The store's one "Track order" button: in the ☰ menu (phones, tablets, small laptops) and, on
  // large screens where the ☰ menu is not shown, in the navigation row instead
  const openTrackPage = () => {
    setMobileMenuOpen(false);
    setSubView('ORDER_TRACKING');
    window.history.pushState({ inSite: true, y: 0 }, '', '/#track');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const [trackingTokenInput, setTrackingTokenInput] = useState('');
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [isResendingReceipt, setIsResendingReceipt] = useState(false);

  const handleTrackOrder = async (orderNum: string, tokenStr?: string) => {
    if (!orderNum || !orderNum.trim()) return;
    setTrackingLoading(true);
    setTrackingError(null);
    setTrackedOrder(null);
    try {
      const qToken = tokenStr || confirmedOrderAccessToken || '';
      const url = `/api/orders/track?order=${encodeURIComponent(orderNum.trim())}${qToken ? `&token=${encodeURIComponent(qToken)}` : ''}`;
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch(url, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await res.json();
      if (data.success && data.order) {
        setTrackedOrder(data.order);
      } else {
        setTrackingError(data.error || 'Unable to locate order tracking details.');
      }
    } catch {
      setTrackingError('Network error while looking up order tracking details.');
    } finally {
      setTrackingLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const orderParam = params.get('order');
      // The link's token was taken out of the address bar when the page started (linkSecrets.ts).
      // Back from the card payment page the link has no token: this device remembered it
      const tokenParam = orderParam ? linkOrderToken(orderParam) || tokenForOrder(orderParam) : '';
      if (orderParam) {
        setTrackingOrderInput(orderParam);
        if (tokenParam) setTrackingTokenInput(tokenParam);
        // The order opens on the tracking page (#track), which has everything: status, chat, cancel, returns
        setSubView('ORDER_TRACKING');
      }
    }
  }, []);

  const handleResendReceipt = async (orderNumber: string, toEmail: string) => {
    setIsResendingReceipt(true);
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch('/api/email/resend-receipt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ orderNumber, toEmail }),
      });
      const data = await res.json();
      if (res.ok) {
        setResendStatus(`Receipt email successfully re-dispatched to ${toEmail}!`);
      } else {
        setResendStatus(data.error || 'Failed to re-dispatch email.');
      }
    } catch {
      setResendStatus('Failed to reach email server.');
    } finally {
      setIsResendingReceipt(false);
    }
  };

  const selectedCountryRecord = useMemo(
    () => ALL_WORLD_COUNTRIES.find((c) => c.isoCode === countryIso) || ALL_WORLD_COUNTRIES[0],
    [countryIso]
  );

  const isNationalPakistan = selectedCountryRecord.isNational;

  // Checkout Payment Gateways: Only Cash on Delivery & Manual Bank / NayaPay / Raast with TID
  // Downloads, services, software and subscriptions in the bag are paid first (no COD for the checkout)
  const cartPayFirst = cart.filter((i) => !typeInfo(i.productType).cod);
  const isRaastAvailable = Boolean((settings.raastEnabled ?? true) || isNationalPakistan);
  const isNayaPayAvailable = Boolean(settings.nayapayEnabled ?? true);
  // JazzCash / Easypaisa QR (Pakistan only; src/services/walletQr.ts)
  const isWalletQrAvailable = Boolean(isNationalPakistan && walletQrReady(settings));
  const isManualQuoteAvailable = Boolean(!isNationalPakistan && settings.allowInternationalManualQuotes);
  // International card payment, offered once the store has set up the gateway (one request per visit)
  type CardGatewayInfo = { id: string; label: string; note: string; sandbox: boolean };
  const [cardConfig, setCardConfig] = useState<{ enabled: boolean; currency: string; sandbox: boolean; usdToPkr: number; gateways: CardGatewayInfo[] } | null>(null);
  useEffect(() => {
    if (subView !== 'CHECKOUT' || cardConfig) return;
    fetch('/api/payments/card-config')
      .then((r) => r.json())
      .then((d) =>
        setCardConfig({
          enabled: !!d.enabled,
          currency: d.currency || 'USD',
          sandbox: !!d.sandbox,
          usdToPkr: Number(d.usdToPkr) || 0,
          gateways: Array.isArray(d.gateways) ? d.gateways : [],
        })
      )
      .catch(() => setCardConfig({ enabled: false, currency: 'USD', sandbox: false, usdToPkr: 0, gateways: [] }));
  }, [subView, cardConfig]);
  const isCardAvailable = Boolean(!isNationalPakistan && cardConfig?.enabled);
  // Gateway chosen for an online payment (Tazapay / Verifone / Payoneer, whichever are set up)
  const [cardGateway, setCardGateway] = useState('');
  const selectedCardGateway = cardConfig?.gateways.find((g) => g.id === cardGateway) || cardConfig?.gateways[0];

  const availableStates = useMemo(
    () => getStatesForCountry(countryIso),
    [countryIso]
  );

  const availableDistricts = useMemo(
    () => getCitiesForState(countryIso, stateIso),
    [countryIso, stateIso]
  );
  const availableCities = availableDistricts;

  const availableTehsils = useMemo(
    () => getTehsilsForDistrict(district),
    [district]
  );

  const effectiveTehsil = isCustomTehsil && customTehsil.trim() ? customTehsil.trim() : tehsil;

  // Postal code: hidden where the country has none, optional / required and its format per country
  const postalRule = useMemo(() => postalRuleFor(countryIso), [countryIso]);
  const phoneCallingCode = useMemo(() => callingCodeOf(countryIso), [countryIso]);
  // A real state / province list exists for this country (not just the "Metropolitan Region" stand-in)
  const hasStateList = availableStates.length > 0 && availableStates[0].isoCode !== 'CENTRAL';

  const suggestedPakistanPostalCode = useMemo(() => {
    if (!isNationalPakistan) return null;
    return getSuggestedPakistanPostalCode(effectiveTehsil) || getSuggestedPakistanPostalCode(district);
  }, [isNationalPakistan, effectiveTehsil, district]);

  const handleDistrictChange = (nextDistrict: string) => {
    setDistrict(nextDistrict);
    const tehsils = getTehsilsForDistrict(nextDistrict);
    if (tehsils.length > 0) {
      setTehsil(tehsils[0]);
      setIsCustomTehsil(false);
      setCustomTehsil('');
    }
  };

  const handleSelectCountryByIso = (nextIso: string) => {
    const foundCountry =
      ALL_WORLD_COUNTRIES.find((c) => c.isoCode === nextIso) || ALL_WORLD_COUNTRIES[0];
    setCountryIso(foundCountry.isoCode);
    setCountry(foundCountry.name);

    const states = getStatesForCountry(foundCountry.isoCode);
    const firstState = states[0];
    const nextStateIso = firstState?.isoCode || 'CENTRAL';
    const nextStateName = firstState?.name || foundCountry.name;
    setStateIso(nextStateIso);
    setStateProvince(nextStateName);

    const districts = getCitiesForState(foundCountry.isoCode, nextStateIso);
    const defaultDistrict = districts[0]?.name || nextStateName;
    setDistrict(defaultDistrict);
    const tehsils = getTehsilsForDistrict(defaultDistrict);
    setTehsil(tehsils[0] || 'Center');
    setIsCustomTehsil(false);
    setCustomTehsil('');

    const initialPostal = foundCountry.isNational
      ? getSuggestedPakistanPostalCode(tehsils[0] || defaultDistrict) || getSuggestedPakistanPostalCode(defaultDistrict) || ''
      : '';
    setPostalCode(initialPostal);
    // The city belongs to the old country; the phone is kept (the check shows if it fits the new one)
    setIntlCity('');
  };

  // A shopper from abroad without a saved address starts checkout with their own country
  // (smart routing's country), so shipping, the card option and the address form fit at once
  // Shopper's choice: location auto-detect ON (map / GPS fills the address) or OFF (type any address by hand)
  const [autoDetectLocation, setAutoDetectLocation] = useState<boolean>(() => {
    try { return localStorage.getItem('checkout_auto_detect_location') !== 'off'; } catch { return true; }
  });
  const toggleAutoDetectLocation = () => {
    setAutoDetectLocation((prev) => {
      const next = !prev;
      try { localStorage.setItem('checkout_auto_detect_location', next ? 'on' : 'off'); } catch { /* private mode */ }
      return next;
    });
  };

  const visitorCountryApplied = useRef(false);
  useEffect(() => {
    if (!autoDetectLocation) return;
    if (subView !== 'CHECKOUT' || visitorCountryApplied.current || addressPrefilledRef.current || streetAddress.trim()) return;
    if (!visitorCountry || visitorCountry === countryIso || countryIso !== 'PK') return;
    if (!ALL_WORLD_COUNTRIES.some((c) => c.isoCode === visitorCountry)) return;
    visitorCountryApplied.current = true;
    handleSelectCountryByIso(visitorCountry);
  }, [subView, visitorCountry, countryIso, streetAddress, autoDetectLocation]);

  const handleAddressAutoDetected = (payload: DetectedAddressPayload) => {
    if (!autoDetectLocation) return;
    // 1. Synchronize Country
    let currentCountryIso = countryIso;
    if (payload.countryIso) {
      const targetIso = payload.countryIso.toUpperCase();
      const foundCountry =
        ALL_WORLD_COUNTRIES.find((c) => c.isoCode === targetIso) ||
        ALL_WORLD_COUNTRIES.find(
          (c) => c.name.toLowerCase() === payload.countryName?.toLowerCase()
        );
      if (foundCountry) {
        currentCountryIso = foundCountry.isoCode;
        if (foundCountry.isoCode !== countryIso) {
          setCountryIso(foundCountry.isoCode);
          setCountry(foundCountry.name);
        }
      }
    }

    // 2. Synchronize State / Province
    const availableSts = getStatesForCountry(currentCountryIso);
    let targetStateIso = stateIso;
    let targetStateName = stateProvince;

    if (payload.stateProvince && availableSts.length > 0) {
      const stQuery = payload.stateProvince.toLowerCase().trim();
      const matchedState = availableSts.find(
        (s) =>
          s.name.toLowerCase() === stQuery ||
          stQuery.includes(s.name.toLowerCase()) ||
          s.name.toLowerCase().includes(stQuery) ||
          s.isoCode.toLowerCase() === stQuery
      );
      if (matchedState) {
        targetStateIso = matchedState.isoCode;
        targetStateName = matchedState.name;
        setStateIso(matchedState.isoCode);
        setStateProvince(matchedState.name);
      } else {
        targetStateName = payload.stateProvince;
        setStateProvince(payload.stateProvince);
      }
    }

    // 3. Synchronize District / City & Tehsil
    const curDistricts = getCitiesForState(currentCountryIso, targetStateIso);
    let finalDistrict = district;

    if (payload.district || payload.cityDistrict) {
      const rawCity = (payload.district || payload.cityDistrict || '').trim();
      const cleanTarget = rawCity
        .replace(/\b(District|Tehsil|City|Division|Sub-District)\b/gi, '')
        .trim();

      const matchedDistrict = curDistricts.find(
        (d) =>
          d.name.toLowerCase() === cleanTarget.toLowerCase() ||
          cleanTarget.toLowerCase().includes(d.name.toLowerCase()) ||
          d.name.toLowerCase().includes(cleanTarget.toLowerCase())
      );

      finalDistrict = matchedDistrict ? matchedDistrict.name : (cleanTarget || rawCity);
      setDistrict(finalDistrict);
      // Outside Pakistan the city is typed, so the detected one goes into the City box
      if (currentCountryIso !== 'PK') setIntlCity(cleanTarget || rawCity);

      const tehsils = getTehsilsForDistrict(finalDistrict);
      if (tehsils.length > 0) {
        const matchedTehsil = tehsils.find(
          (t) =>
            payload.streetAddress?.toLowerCase().includes(t.toLowerCase()) ||
            payload.formattedAddress?.toLowerCase().includes(t.toLowerCase())
        );
        setTehsil(matchedTehsil || tehsils[0]);
        setIsCustomTehsil(false);
      }
    }

    // 4. Synchronize Postal / ZIP Code (Guaranteed Auto-Fill!)
    const autoPostal =
      payload.postalCode?.trim() ||
      getSuggestedPakistanPostalCode(finalDistrict) ||
      (finalDistrict ? getSuggestedPakistanPostalCode(getTehsilsForDistrict(finalDistrict)[0]) : null) ||
      '';

    if (autoPostal) {
      setPostalCode(autoPostal);
    }

    // 5. Synchronize Complete Street Address
    if (payload.streetAddress && payload.streetAddress.trim()) {
      setStreetAddress(payload.streetAddress.trim());
    } else if (payload.formattedAddress && payload.formattedAddress.trim()) {
      setStreetAddress(payload.formattedAddress.trim());
    }
  };

  const addressVerification = useMemo(
    () =>
      verifyAddressAndIdentity({
        countryIsoCode: countryIso,
        countryName: country,
        stateName: isNationalPakistan || hasStateList ? stateProvince : '',
        cityName: isNationalPakistan ? district : intlCity,
        districtName: isNationalPakistan ? district : intlCity,
        tehsilName: effectiveTehsil,
        streetAddress,
        postalCode,
        phone: customerPhone,
        email: customerEmail || userProfile?.email || '',
      }),
    [
      countryIso,
      country,
      stateProvince,
      district,
      intlCity,
      hasStateList,
      isNationalPakistan,
      effectiveTehsil,
      streetAddress,
      postalCode,
      customerPhone,
      customerEmail,
      userProfile?.email,
    ]
  );
  // Nothing in the cart goes by courier (downloads, services, subscriptions): the checkout asks only
  // for the name, e-mail, country and mobile number (the server checks the same, server.ts orders/create)
  const digitalCart =
    cart.length > 0 &&
    cart.every((i) => !typeInfo(i.productType || products.find((p) => p.id === i.productId)?.productType).ships);
  const addressOk = digitalCart
    ? (customerName || profileName).trim().length >= 2 && addressVerification.emailValid && addressVerification.phoneValid
    : addressVerification.isFullyVerified;

  // What is still needed for step 1, in the order of the form: words for the customer and the field to go to
  const missingDetails = [
    { ok: (customerName || profileName).trim().length >= 2, id: 'checkout-customer-name', what: 'your full name' },
    { ok: addressVerification.emailValid, id: 'checkout-email', what: 'your e-mail address' },
    { ok: digitalCart || addressVerification.districtValid, id: 'checkout-city', what: 'your city' },
    { ok: digitalCart || addressVerification.postalValid, id: 'checkout-postal', what: 'the postal code' },
    { ok: addressVerification.phoneValid, id: 'checkout-phone', what: 'your mobile number' },
    { ok: digitalCart || addressVerification.streetValid, id: 'checkout-street', what: 'your house number and street' },
  ].filter((f) => !f.ok);
  const missingWords = missingDetails.map((f) => f.what).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const lookOf = (key: string, valid: boolean, text: string) => fieldLook(valid, text, askedToContinue || Boolean(leftFields[key]));
  const leaveField = (key: string, text: string) => {
    if (text.trim() && !leftFields[key]) setLeftFields((l) => ({ ...l, [key]: true }));
  };
  const nameLook = lookOf('name', (customerName || profileName).trim().length >= 2, customerName);
  const emailLook = lookOf('email', addressVerification.emailValid, customerEmail);
  const cityLook = lookOf('city', addressVerification.districtValid, intlCity);
  const postalLook = lookOf('postal', addressVerification.postalValid, postalCode);
  const phoneLook = lookOf('phone', addressVerification.phoneValid, customerPhone);
  const streetLook = lookOf('street', addressVerification.streetValid, streetAddress);
  const deliveryLine = [
    streetAddress,
    effectiveTehsil ? `Tehsil: ${effectiveTehsil}` : '',
    isNationalPakistan ? district : intlCity,
    isNationalPakistan || hasStateList ? stateProvince : '',
    postalCode,
    country,
  ]
    .map((x) => x.trim())
    .filter(Boolean)
    .join(', ');

  const paymentVerification = useMemo(
    () =>
      verifyPaymentInstrument({
        isNationalPakistan,
        paymentMethod,
        paymentSubMethod,
        walletMobileNumber,
        walletAccountTitle,
        wireReferenceNumber,
        bankAccountName,
      }),
    [
      isNationalPakistan,
      paymentMethod,
      paymentSubMethod,
      walletMobileNumber,
      walletAccountTitle,
      wireReferenceNumber,
      bankAccountName,
    ]
  );

  // Header menu with only the entries that have products
  const navSections = useMemo(() => buildNavSections(products), [products]);

  // Filtered & Sorted Products
  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => p.status === 'ACTIVE')
      .filter((p) => {
        // Category / subcategory (header menu or sidebar); see src/data/navMatch.ts
        if (!productMatchesNav(p, activeCategory, activeSubcategory)) return false;

        // Collection filter
        if (activeCollection === 'NEW_ARRIVALS' && !p.newArrival) return false;
        if (activeCollection === 'BEST_SELLERS' && !p.bestSeller) return false;
        if (activeCollection === 'OFFERS' && !(p.compareAtPrice && p.compareAtPrice > p.price)) return false;

        // Kind of product (physical, digital, service, ...) from the "Shop by type" icons
        if (activeType !== 'ALL' && productTypeOf(p) !== activeType) return false;

        // Brand filter
        if (activeBrand !== 'ALL' && p.brand.trim().toLowerCase() !== activeBrand.trim().toLowerCase()) return false;
        if (p.price > priceCeiling) return false;
        if (inStockOnly && p.stock <= 0) return false;

        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const tokens = q.split(/\s+/).filter(Boolean);
          const fullText = `${p.name} ${p.category} ${p.subcategory || ''} ${p.brand} ${p.sku} ${p.shortDescription || ''} ${p.description || ''} ${p.seoKeywords || ''}`.toLowerCase();

          // Smart synonyms
          if ((q.includes('kid') || q.includes('child') || q.includes('bach')) && (p.category.toLowerCase() === 'children' || (p.subcategory || '').toLowerCase().includes('kid'))) {
            return true;
          }
          if ((q.includes('perfume') || q.includes('fragrance') || q.includes('scent')) && p.category.toLowerCase() === 'fragrance') {
            return true;
          }
          if ((q.includes('watch') || q.includes('ghari')) && (p.category.toLowerCase() === 'watches' || p.category.toLowerCase() === 'horology')) {
            return true;
          }

          return tokens.every((token) => fullText.includes(token));
        }
        return true;
      })
      .sort((a, b) => {
        // Smart routing: whatever sort is chosen, products that cannot be delivered to the
        // shopper's country go last; the default order also puts their local warehouses first
        const ra = routingScore(a, visitorCountry);
        const rb = routingScore(b, visitorCountry);
        if ((ra === 0) !== (rb === 0)) return ra === 0 ? 1 : -1;
        // Default order: products with more pictures first (9, 8, 7 ... 0), owner's rule
        if (sortBy !== 'PRICE_ASC' && sortBy !== 'PRICE_DESC' && sortBy !== 'RATING' && sortBy !== 'NEWEST') {
          const ia = picCount(a);
          const ib = picCount(b);
          if (ia !== ib) return ib - ia;
        }
        if (sortBy !== 'PRICE_ASC' && sortBy !== 'PRICE_DESC' && sortBy !== 'RATING' && sortBy !== 'NEWEST' && ra !== rb) return rb - ra;
        if (sortBy === 'PRICE_ASC') return a.price - b.price;
        if (sortBy === 'PRICE_DESC') return b.price - a.price;
        // Fair "Top rated": real averages weighted by how many reviews they have (see rankScore)
        if (sortBy === 'RATING') {
          return rankScore(b.rating, b.reviewCount) - rankScore(a.rating, a.reviewCount) || (Number(b.reviewCount) || 0) - (Number(a.reviewCount) || 0);
        }
        if (sortBy === 'NEWEST') return b.createdAt.localeCompare(a.createdAt);
        return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
      });
  }, [products, activeCategory, activeSubcategory, activeCollection, activeType, activeBrand, priceCeiling, inStockOnly, searchQuery, sortBy, visitorCountry]);
  // Shops whose name or shop ID matches the search words (shown above the results)
  const shopIndex = useMemo(() => listShops(products as any), [products]);
  const searchShops = useMemo(() => (searchQuery.trim() ? findShops(shopIndex, searchQuery, 3) : []), [shopIndex, searchQuery]);
  // Kinds that have at least one live product (the others get no icon on the store)
  const typesInStore = useMemo(() => {
    const count = new Map<ProductType, number>();
    for (const p of products) if (p.status === 'ACTIVE') count.set(productTypeOf(p), (count.get(productTypeOf(p)) || 0) + 1);
    return count;
  }, [products]);
  const openType = (t: ProductType | 'ALL') => {
    setActiveType(t);
    setActiveCategory('ALL');
    setActiveSubcategory('ALL');
    setActiveCollection('ALL');
    setSearchQuery('');
    setSubView('CATALOG');
    window.history.pushState({ inSite: true, y: 0 }, '', '/catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Phones: the bar at the bottom edge (StoreTabs). Each place opens as its button at the top or in the menu does.
  const activeTab: StoreTab | null = cartDrawerOpen
    ? 'BAG'
    : subView === 'HOME'
    ? openingProductLink
      ? 'SHOP'
      : 'HOME'
    : subView === 'WISHLIST' || subView === 'ACCOUNT'
    ? subView
    : ['CATALOG', 'PRODUCT_DETAIL', 'CAMPAIGN', 'SHOP'].includes(subView)
    ? 'SHOP'
    : null;
  const goTab = (tab: StoreTab) => {
    if (tab === 'BAG') return setCartDrawerOpen(true);
    if (tab === 'ACCOUNT' && !firebaseUser) return setAuthModalOpen(true);
    if (tab === 'SHOP') return openType('ALL');
    if (tab === 'HOME') {
      setActiveCategory('ALL');
      setActiveSubcategory('ALL');
      setActiveCollection('ALL');
    }
    setSubView(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // The catalog grid shows products in steps so phones never render thousands of cards at once
  const CATALOG_STEP = 24;
  const [catalogVisibleCount, setCatalogVisibleCount] = useState(CATALOG_STEP);
  useEffect(() => {
    setCatalogVisibleCount(CATALOG_STEP);
  }, [activeCategory, activeSubcategory, activeCollection, activeBrand, priceCeiling, inStockOnly, searchQuery, sortBy]);
  const visibleCatalogProducts = useMemo(
    () => filteredProducts.slice(0, catalogVisibleCount),
    [filteredProducts, catalogVisibleCount]
  );

  const brands = useMemo(() => {
    const set = new Set<string>(products.map((p) => p.brand));
    return Array.from(set);
  }, [products]);

  // Cart Calculations
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  // After the shops' bundle prices: codes and referral credit count on this
  const netSubtotal = Number((cartSubtotal - bundleAmount).toFixed(2));
  useEffect(() => {
    if (selectedProduct || (subView === 'CHECKOUT' && cart.length)) loadBundles();
  }, [selectedProduct?.id, subView, cart.length > 0, loadBundles]);

  // Abandoned checkout: with the customer's consent, the cart, phone and e-mail are saved (at most once
  // a minute) so the store can send one reminder (e-mail by itself, WhatsApp by the admin) if the
  // order is not finished (server/growth.ts)
  const [cartReminderConsent, setCartReminderConsent] = useState(true);
  const lastCartSave = useRef(0);
  useEffect(() => {
    if (subView !== 'CHECKOUT' || !cartReminderConsent || !cart.length) return;
    const phone = String(customerPhone || '').replace(/[^\d+]/g, '');
    const email = String(customerEmail || userProfile?.email || '').trim().toLowerCase();
    const phoneOk = /^(\+?92|0)3\d{9}$/.test(phone);
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
    if (!phoneOk && !emailOk) return;
    const t = setTimeout(() => {
      if (Date.now() - lastCartSave.current < 60_000) return;
      lastCartSave.current = Date.now();
      fetch('/api/carts/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(phoneOk ? { phone } : {}),
          ...(emailOk ? { email } : {}),
          token: cartLinkToken(),
          name: customerName,
          consent: true,
          items: cart.map((i) => ({ productId: i.productId, name: i.name, quantity: i.quantity, price: i.price, variantLabel: i.variantLabel })),
        }),
      }).catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, [subView, cartReminderConsent, cart, customerPhone, customerEmail, userProfile?.email, customerName]);

  // "Finish my order" link of the reminder e-mail (/?cart=<token>): the saved items go back in the cart
  const cartRestoreDone = useRef(false);
  useEffect(() => {
    if (cartRestoreDone.current || typeof window === 'undefined') return;
    if (!catalogProducts.length) return; // waits for the catalog
    cartRestoreDone.current = true;
    // the key left the address bar when the page started (src/services/linkSecrets.ts)
    const token = takeLinkCartKey();
    if (!/^[a-f0-9]{32}$/.test(token)) return;
    fetch(`/api/carts/restore/${token}`)
      .then((r) => r.json())
      .then((d) => {
        const items: { productId: string; quantity: number; variantLabel?: string }[] = Array.isArray(d.items) ? d.items : [];
        let added = 0;
        for (const it of items) {
          const p = catalogProducts.find((x) => x.id === it.productId);
          if (!p || cart.some((c) => c.productId === it.productId && (c.variantLabel || '') === (it.variantLabel || ''))) continue;
          addToCart(p, it.quantity, it.variantLabel || undefined);
          added++;
        }
        if (added || cart.length) setCartDrawerOpen(true);
        if (!items.length) showToast(d.error || 'This cart is no longer saved.');
      })
      .catch(() => showToast('Could not load your saved cart.'));
  }, [catalogProducts]);

  // Refer & Earn credit the signed-in customer can use (the server applies the same cap)
  const [referral, setReferral] = useState<ReferralInfo | null>(null);
  const [useCredit, setUseCredit] = useState(true);
  useEffect(() => {
    if (!firebaseUser || subView !== 'CHECKOUT') return;
    fetchReferral().then(setReferral).catch(() => {});
  }, [firebaseUser, subView]);
  const creditAmount = useMemo(() => {
    if (!useCredit || !referral?.enabled || !(referral.available > 0)) return 0;
    const cap = (netSubtotal * Math.min(100, referral.maxPercentOfOrder ?? referralOf(settings).maxPercentOfOrder)) / 100;
    return Math.floor(Math.min(referral.available, Math.max(0, cap - (appliedCoupon?.id === 'welcome-offer' ? couponAmount : 0)), Math.max(0, netSubtotal - couponAmount)));
  }, [useCredit, referral, netSubtotal, settings, appliedCoupon, couponAmount]);
  const discountAmount = Number((bundleAmount + couponAmount + creditAmount).toFixed(2));

  // Cash on Delivery: only within Pakistan, not for products paid first, and only for the amounts set in Admin
  // (products after discounts, without the delivery charge; the server checks the same: src/services/codLimit.ts)
  const codWhy = isNationalPakistan && cart.length > 0 && cartPayFirst.length === 0 ? codProblem(cartSubtotal - discountAmount, settings) : '';
  const isCodAvailable = Boolean(isNationalPakistan && (settings.codEnabled ?? true) && cartPayFirst.length === 0 && !codWhy);

  // Ensure active payment method is strictly valid and configured for destination country
  React.useEffect(() => {
    const isCurrentValid =
      (paymentMethod === 'COD' && isCodAvailable) ||
      ((paymentMethod === 'RAAST_IBAN' || paymentMethod === 'BANK_TRANSFER') && isRaastAvailable) ||
      (paymentMethod === 'NAYAPAY' && isNayaPayAvailable) ||
      (paymentMethod === 'WALLET_QR' && isWalletQrAvailable) ||
      (paymentMethod === 'MANUAL_QUOTE' && isManualQuoteAvailable) ||
      (paymentMethod === 'CARD' && isCardAvailable);

    if (!isCurrentValid) {
      if (isNationalPakistan) {
        if (isCodAvailable) {
          setPaymentMethod('COD');
        } else if (isRaastAvailable) {
          setPaymentMethod('RAAST_IBAN');
          setPaymentSubMethod('RAAST');
        } else if (isNayaPayAvailable) {
          setPaymentMethod('NAYAPAY');
          setPaymentSubMethod('NAYAPAY');
        }
      } else {
        // International shoppers pay by card when the store offers it
        if (isCardAvailable) {
          setPaymentMethod('CARD');
        } else if (isManualQuoteAvailable) {
          setPaymentMethod('MANUAL_QUOTE');
        } else if (isRaastAvailable) {
          setPaymentMethod('RAAST_IBAN');
          setPaymentSubMethod('RAAST_SWIFT');
        }
      }
    }
  }, [
    isNationalPakistan,
    paymentMethod,
    isCodAvailable,
    isRaastAvailable,
    isNayaPayAvailable,
    isWalletQrAvailable,
    isManualQuoteAvailable,
    isCardAvailable,
  ]);

  // Live Country & Courier Shipping Calculation
  const liveShippingCalc = useMemo<ShippingCalculationResponse>(() => {
    // One parcel per seller, priced the way the server prices the order. Bundles and a seller's own code come off
    // that seller's parcel only
    const own: Record<string, number> = {};
    for (const u of bundleUses) own[u.sellerId] = (own[u.sellerId] || 0) + u.off;
    if (appliedCoupon?.sellerId) own[appliedCoupon.sellerId] = (own[appliedCoupon.sellerId] || 0) + couponAmount;
    return ShippingCalculationService.calculateBySeller({
      destinationCountryIso: countryIso,
      items: cart,
      catalogProducts: products,
      settings,
      selectedCourier: shippingMethodId,
      hasFreeShippingCoupon: appliedCoupon?.type === 'FREE_SHIPPING' && !couponProblem,
      discountPkr: appliedCoupon?.sellerId ? creditAmount : couponAmount + creditAmount,
      sellerDiscounts: own,
    });
  }, [countryIso, cart, products, settings, shippingMethodId, appliedCoupon, couponProblem, couponAmount, creditAmount, bundleAmount]);

  // Pakistan: every connected courier's real delivery charge (+ store margin) for this cart and city,
  // for the customer to compare; the charge paid is that of the courier each seller ships with (plan).
  // Without a full plan (no courier connected / not answering) the fixed charge above is used, and the
  // server does the same.
  const [courierRates, setCourierRates] = useState<Array<{ id: string; label: string; fee: number }>>([]);
  const [courierPlan, setCourierPlan] = useState<Array<{ sellerId: string; sellerName: string; courierId: string; label: string; fee: number }>>([]);
  const [courierRatesLoading, setCourierRatesLoading] = useState(false);
  const [chosenCourier, setChosenCourier] = useState('');
  const rateCartKey = cart.map((c) => `${c.productId}x${c.quantity}`).join(',');
  useEffect(() => {
    if (subView !== 'CHECKOUT' || !isNationalPakistan || !district || !cart.length) {
      setCourierRates([]);
      setCourierPlan([]);
      return;
    }
    let stop = false;
    setCourierRatesLoading(true);
    const t = setTimeout(() => {
      fetch('/api/checkout/courier-rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city: district, area: isCustomTehsil ? customTehsil : tehsil, items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })) }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (stop) return;
          const list = Array.isArray(d?.couriers) ? d.couriers : [];
          const plan = Array.isArray(d?.plan) ? d.plan : [];
          setCourierRates(list);
          setCourierPlan(plan);
          // The compare list opens on the courier the parcel really goes with
          setChosenCourier((cur) => (list.some((c: any) => c.id === cur) ? cur : plan[0]?.courierId || list[0]?.id || ''));
        })
        .catch(() => {
          if (stop) return;
          setCourierRates([]);
          setCourierPlan([]);
        })
        .finally(() => !stop && setCourierRatesLoading(false));
    }, 400);
    return () => {
      stop = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subView, isNationalPakistan, district, tehsil, customTehsil, isCustomTehsil, rateCartKey]);
  const planFee = courierPlan.length ? courierPlan.reduce((s, p) => s + p.fee, 0) : null;

  // A card can only pay a known total: without a shipping rate for this country the quote is needed first
  const cardShippingKnown = !liveShippingCalc.requiresManualQuote;
  useEffect(() => {
    if (paymentMethod === 'CARD' && !cardShippingKnown && isManualQuoteAvailable) setPaymentMethod('MANUAL_QUOTE');
  }, [paymentMethod, cardShippingKnown, isManualQuoteAvailable]);
  const isQuoteFlow = liveShippingCalc.requiresManualQuote || paymentMethod === 'MANUAL_QUOTE';

  // Shipping fee in PKR (same unit as product prices and the server-side order total)
  const shippingFee = useMemo(() => {
    if (isQuoteFlow) return 0;
    if (planFee !== null && !liveShippingCalc.freeShippingApplied) return planFee;
    return Number(liveShippingCalc.finalShippingFee.toFixed(2));
  }, [isQuoteFlow, liveShippingCalc.finalShippingFee, liveShippingCalc.freeShippingApplied, planFee]);

  // Tax: Sales tax applies to domestic Pakistan orders; international is export (0% PK sales tax, customs handled at destination DAP)
  const taxAmount = useMemo(() => {
    if (!isNationalPakistan) return 0;
    const taxable = Math.max(0, cartSubtotal - discountAmount);
    return Number(((taxable * (settings.taxRate || 0)) / 100).toFixed(2));
  }, [isNationalPakistan, cartSubtotal, discountAmount, settings.taxRate]);

  const pageTotal = Number(
    (Math.max(0, cartSubtotal - discountAmount) + taxAmount + shippingFee).toFixed(2)
  );
  // The server said the order costs more now (a price or delivery charge changed while the page was open): that total is
  // shown, and counts as agreed when the customer orders again. Anything changed on the page brings back its own total
  const [newTotal, setNewTotal] = useState<{ of: number; total: number } | null>(null);
  const grandTotal = newTotal && newTotal.of === pageTotal ? newTotal.total : pageTotal;

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
    setDetailQty(1);
    // The first variant in stock is chosen; products without variants are bought as they are
    setSelectedVariant(
      hasVariants(product)
        ? (product.variants!.find((v) => v.stock > 0) || product.variants![0]).name
        : 'Standard Edition'
    );
    recentlyViewed.remember(product.id);
    setSubView('PRODUCT_DETAIL');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // The list comes without the long descriptions: the open product gets its own. If that does not work the page
  // shows the short text, and asks once more after a moment
  useEffect(() => {
    const p = selectedProduct;
    if (!p || p.description !== undefined) return;
    let gone = false;
    let again: ReturnType<typeof setTimeout> | undefined;
    const ask = (last: boolean) =>
      loadDescription(p)
        .then((description) => !gone && setSelectedProduct((now) => (now?.id === p.id ? { ...now, description } : now)))
        .catch(() => {
          if (!gone && !last) again = setTimeout(() => ask(true), 4000);
        });
    ask(false);
    return () => {
      gone = true;
      clearTimeout(again);
    };
  }, [selectedProduct]);

  // A search also looks through the descriptions
  const searching = Boolean(searchQuery.trim()) && products.length > 0;
  useEffect(() => {
    if (searching) loadDescriptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching]);

  // Opens the product of a #product/<id> link as soon as it is in the catalog
  useEffect(() => {
    const id = pendingProductIdRef.current;
    if (!id) return;
    const p = products.find((x) => x.id === id);
    if (!p) {
      // The catalog is loaded but the product is gone (removed or sold out): the home page is shown
      if (products.length > 0) {
        pendingProductIdRef.current = '';
        setOpeningProductLink(false);
        setSubView('HOME');
        window.history.replaceState({ inSite: true, y: 0 }, '', '/');
      }
      return;
    }
    pendingProductIdRef.current = '';
    setOpeningProductLink(false);
    handleSelectProduct(p);
  }, [pendingProductTick, products]);

  // Each new screen gets its own history entry (the address follows the screen). Screens opened by
  // the back button already match the address, so nothing is added for them.
  const routeArg =
    subView === 'PRODUCT_DETAIL'
      ? selectedProduct?.id || ''
      : subView === 'SHOP'
        ? shopSellerId || ''
        : subView === 'CAMPAIGN'
          ? openCampaign?.slug || campaignSlugRef.current
          : subView === 'CHECKOUT'
            ? checkoutStep === 1 ? 'address' : checkoutStep === 2 ? 'payment' : checkoutStep === 3 ? 'done' : ''
            : subView === 'CATALOG'
              ? activeCategory !== 'ALL' ? catSlug(activeCategory) : pendingCatSlugRef.current || ''
              : '';
  // Traffic analytics: each screen is one page view, and so is each product, shop, campaign and category;
  // the product page and checkout are funnel steps
  const screen = `${subView}:${['PRODUCT_DETAIL', 'SHOP', 'CAMPAIGN', 'CATALOG'].includes(subView) ? routeArg.toLowerCase() : ''}`;
  const screenCounted = useRef('');
  useEffect(() => {
    if (screenCounted.current === screen) return;
    // A product or campaign link is still being opened: the home page behind it was not visited
    if (!screenCounted.current && subView === 'HOME' && ['PRODUCT_DETAIL', 'CAMPAIGN'].includes(parseStoreRoute().view)) return;
    screenCounted.current = screen;
    track.pageView();
    if (subView === 'CHECKOUT') track.checkoutStarted(cartForGa());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, openingProductLink]);
  useEffect(() => {
    if (subView === 'PRODUCT_DETAIL' && selectedProduct?.id)
      track.productView({ id: selectedProduct.id, name: selectedProduct.name, category: selectedProduct.category, price: selectedProduct.price });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subView, selectedProduct?.id]);
  // A newly opened screen starts at the top, at once: a list opened from far down the home page would
  // otherwise begin at the old position, at its footer. After back / forward the address is this screen's
  // already, and its history entry knows where the customer was. Another category on the open list is left
  // to its own button, and checkout has its own rule below.
  const opened = subView === 'CATALOG' || subView === 'CHECKOUT' ? subView : screen;
  const openedBefore = useRef(opened);
  useLayoutEffect(() => {
    if (openedBefore.current === opened) return;
    openedBefore.current = opened;
    if (subView === 'CHECKOUT') return;
    const now = parseStoreRoute();
    const there = now.view === subView && now.arg.toLowerCase() === routeArg.toLowerCase();
    window.scrollTo(0, there ? Number(window.history.state?.y) || 0 : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);
  // Each checkout step (summary, address, payment) opens at the top of the page
  // Not when the page was loaded on checkout (a refresh keeps the browser's own scroll position)
  const skipCheckoutScroll = useRef(firstRoute.view === 'CHECKOUT');
  useEffect(() => {
    if (subView !== 'CHECKOUT') return;
    if (skipCheckoutScroll.current) {
      skipCheckoutScroll.current = false;
      return;
    }
    window.scrollTo(0, 0);
  }, [subView, checkoutStep]);

  useEffect(() => {
    // A product from the address bar is still being opened
    if (pendingProductIdRef.current) return;
    const now = parseStoreRoute();
    const want = storeRouteUrl(subView, routeArg);
    if (now.view === subView && (now.arg === routeArg || now.arg.toLowerCase() === routeArg.toLowerCase())) {
      // the same screen at an old address (#product/.., #shop/.., #catalog?cat=.., #privacy-policy):
      // the address bar is changed to the page's real address, without a new history entry
      const here = window.location.pathname + window.location.hash;
      const old = /^#(product|shop|catalog|refund-policy|terms|terms-and-conditions|privacy-policy|shipping-policy|contact|contact-us)\b/i.test(window.location.hash);
      if (old && here !== want && !want.includes('#')) window.history.replaceState(window.history.state, '', want + window.location.search);
      return;
    }
    if (subView === 'PRODUCT_DETAIL' && !routeArg) return;
    // Choosing another category on the list replaces the address instead of adding a history entry
    if (now.view === subView && subView === 'CATALOG') window.history.replaceState({ ...(window.history.state || {}), inSite: true }, '', want);
    else window.history.pushState({ y: 0, inSite: true }, '', want);
  }, [subView, routeArg]);

  // Page head (title, description, canonical, share preview, robots, structured data) of the screen
  // shown: a public page gets its own (src/services/pageHead.ts), never the home page's
  useEffect(() => {
    const store = settings.storeName || 'Anokha Shopping Hub';
    const own: Partial<Record<StoreSubView, string>> = {
      REFUND_POLICY: 'Refund & Return Policy',
      TERMS: 'Terms & Conditions',
      PRIVACY_POLICY: 'Privacy Policy',
      SHIPPING_POLICY: 'Shipping & Delivery Policy',
      CONTACT_US: 'Contact Us',
      DELETE_ACCOUNT: 'Delete Your Account',
    };
    const local: Partial<Record<StoreSubView, string>> = { CHECKOUT: 'Checkout', ACCOUNT: 'My Account', WISHLIST: 'Wishlist', ORDER_TRACKING: 'Track Your Order' };
    if (subView === 'HOME') {
      // a product link still opening: its head comes with the product
      if (!openingProductLink) showPageHead('/', { title: `${store} | Online Shopping Store in Pakistan` });
    } else if (subView === 'PRODUCT_DETAIL') {
      if (selectedProduct) showPageHead(productPath(selectedProduct.id), { title: `${selectedProduct.name} Price in Pakistan | ${store}` });
    } else if (subView === 'CATALOG') {
      showPageHead(
        storeRouteUrl('CATALOG', routeArg),
        routeArg ? { title: `${activeCategory !== 'ALL' ? activeCategory : routeArg} Price in Pakistan | ${store}` } : { title: `All Products – Online Shopping in Pakistan | ${store}`, robots: 'noindex, follow' }
      );
    } else if (subView === 'SHOP') {
      if (shopSellerId) showPageHead(shopPath(shopSellerId), { title: store });
    } else if (own[subView]) {
      showPageHead(storeRouteUrl(subView, ''), { title: `${own[subView]} | ${store}` });
    } else if (subView === 'CAMPAIGN') {
      showPageHead('/', { title: `${openCampaign?.title || 'Offers'} | ${store}`, local: true });
    } else {
      // the customer's own screens are not search pages
      showPageHead('/', { title: `${local[subView] || 'Store'} | ${store}`, robots: 'noindex', local: true });
    }
  }, [subView, selectedProduct?.id, routeArg, shopSellerId, openCampaign?.title, openingProductLink, settings.storeName]);

  // Brings a missing checkout field into view and focuses it, so the customer sees what is missing
  const focusCheckoutField = (id: string) => {
    setTimeout(() => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      }
    }, 120);
  };

  const askForMissingDetails = () => {
    setAskedToContinue(true);
    setCheckoutErrorBanner(missingWords ? `Almost done. We still need ${missingWords}.` : 'Please look at your address once more.');
    if (missingDetails[0]) focusCheckoutField(missingDetails[0].id);
  };

  const handleConfirmAddress = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (missingDetails.length > 0 || !addressOk) {
      askForMissingDetails();
      return;
    }
    if (!emailProved) {
      setCheckoutErrorBanner('Verify your e-mail first: press "Send 6-digit code" under the e-mail and type the code from your inbox.');
      return;
    }
    setCheckoutErrorBanner(null);
    setAskedToContinue(false);
    setCheckoutStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0 || isSubmittingOrder) return;

    // If on Step 1, submitting confirms the address and transitions to Step 2
    if (checkoutStep === 1) {
      handleConfirmAddress(e);
      return;
    }

    if (!addressOk) {
      setCheckoutStep(1);
      askForMissingDetails();
      return;
    }

    if (!firebaseUser) {
      setProceedAfterLogin(true);
      setAuthModalOpen(true);
      return;
    }
    if (!emailProved) {
      setCheckoutErrorBanner('Verify your e-mail first: press "Send 6-digit code" under the e-mail and type the code from your inbox.');
      setCheckoutStep(1);
      return;
    }

    if ((customerName || profileName).trim().length < 2) {
      setCheckoutStep(1);
      askForMissingDetails();
      return;
    }

    if (!paymentVerification.valid) {
      setCheckoutErrorBanner(paymentVerification.message);
      return;
    }

    if (paymentMethod === 'CARD' && !cardShippingKnown) {
      setCheckoutErrorBanner('There is no shipping rate for this country yet, so the total is not final. Please request a shipping quote first.');
      return;
    }

    if (liveShippingCalc.unshippableItems?.length) {
      setCheckoutErrorBanner(
        `${liveShippingCalc.unshippableItems.join(', ')}: the seller does not ship to this country. Remove it from your cart or choose another delivery country.`
      );
      return;
    }

    setCheckoutErrorBanner(null);

    // Direct submit for Cash on Delivery or Manual Transfer with TID (stays PENDING_VERIFICATION)
    // (the ref stops a second tap that arrives before React has re-rendered the disabled button)
    if (submittingOrderRef.current) return;
    submittingOrderRef.current = true;
    setIsSubmittingOrder(true);
    try {
      // Address line 1 only; the server builds the full address from the separate fields
      // (line 2, tehsil / area, city, state, postal code, country, phone)
      const fullAddress = streetAddress.trim();
      const isCod = paymentMethod === 'COD';
      const isCard = paymentMethod === 'CARD';
      const effectiveTid = isCod || isCard
        ? 'COD_DOORSTEP'
        : wireReferenceNumber.trim();
      // Customer's own note only; payment details are stored in their own order fields
      const customerNote = [
        orderNotes.trim(),
        !isCod && !isCard && walletAccountTitle ? `Sender title: ${walletAccountTitle}` : '',
        !isCod && !isCard && walletMobileNumber ? `Sender account: ${walletMobileNumber}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      const proofSummary = isCod
        ? 'Cash on Delivery at Destination Address'
        : isCard
        ? 'Card payment on the payment page'
        : `Manual ${paymentMethod === 'NAYAPAY' ? 'NayaPay' : paymentMethod === 'WALLET_QR' ? 'JazzCash/Easypaisa' : 'Bank/RAAST'} Transfer · TID: ${effectiveTid}`;

      const order = await placeOrder({
        customerName: customerName || profileName || 'Guest Customer',
        customerEmail: customerEmail || userProfile?.email || 'guest@example.com',
        customerPhone,
        destCountryIso: countryIso,
        shippingAddressSummary: fullAddress,
        addressLine2: addressLine2.trim(),
        city: isNationalPakistan ? district : intlCity.trim(),
        district: isNationalPakistan ? district : intlCity.trim(),
        tehsil: isNationalPakistan ? effectiveTehsil : '',
        stateProvince: isNationalPakistan || hasStateList ? stateProvince : '',
        postalCode: postalRule.used ? postalCode.trim() : '',
        countryName: country,
        // The server prices each seller's parcel with that seller's courier by itself
        shippingMethodId: courierPlan.length ? courierPlan.map((p) => p.label).filter((v, i, a) => a.indexOf(v) === i).join(' + ') : liveShippingCalc.carrier,
        shippingFee: shippingFee,
        paymentMethod,
        paymentSubMethod,
        paymentReference: isCod || isCard ? undefined : effectiveTid,
        ...({ cardGateway: isCard ? selectedCardGateway?.id : undefined } as any),
        paymentProofDetails: proofSummary,
        notes: customerNote || undefined,
        isQuoteRequest: isQuoteFlow,
        directAutoDebit: false,
        ...({ useReferralCredit: creditAmount > 0, agreedTotal: isQuoteFlow ? undefined : grandTotal } as any),
      });
      // Remember this address on the device for the next checkout (guests too)
      try {
        localStorage.setItem(
          SAVED_ADDRESS_KEY,
          JSON.stringify({
            countryIso,
            country,
            stateIso,
            stateProvince,
            district,
            tehsil: effectiveTehsil,
            intlCity,
            streetAddress,
            addressLine2,
            postalCode,
            phone: customerPhone,
            name: customerName,
            email: customerEmail,
          })
        );
      } catch {}
      setConfirmedOrderNumber(order.orderNumber);
      setConfirmedSplitOrders(order.splitOrders || []);
      // The "order placed" page (the cart is already empty now: this is the copy taken before)
      {
        const parts = order.splitOrders?.length ? order.splitOrders : [order];
        const serverTotal = parts.reduce((s: number, o: any) => s + (Number(o.total) || 0), 0);
        const summary: DoneSummary = {
          orderNumbers: parts.map((o: any) => o.orderNumber),
          items: cart.map((it) => ({ name: it.name, variantLabel: it.variantLabel, quantity: it.quantity, price: it.price, image: it.primaryImage })),
          subtotal: cartSubtotal,
          discount: discountAmount,
          shipping: shippingFee,
          tax: taxAmount,
          changed: grandTotal - pageTotal,
          total: serverTotal > 0 ? serverTotal : grandTotal,
          paymentMethod: String(order.paymentMethod || paymentMethod),
          address: digitalCart
            ? ''
            : [streetAddress, addressLine2, effectiveTehsil, district || intlCity, stateProvince, country].filter(Boolean).join(', '),
          email: customerEmail.trim(),
          digital: digitalCart,
          quote: isQuoteFlow,
        };
        setDoneSummary(summary);
        setNewTotal(null);
        orderDoneRef.current = true;
        try {
          sessionStorage.setItem(DONE_KEY, JSON.stringify(summary));
        } catch {}
      }
      if (order.orderAccessToken) {
        setConfirmedOrderAccessToken(order.orderAccessToken);
        // Lets this device show the orders' updates and list them under "your orders"
        // (one order per seller; they share the checkout's access token)
        for (const o of order.splitOrders?.length ? order.splitOrders : [order]) {
          rememberOrder(o.orderNumber, order.orderAccessToken);
        }
      }
      // Card: on to the payment partner's page; they send the customer back to the order page
      if (order.paymentUrl && /^https:\/\//i.test(order.paymentUrl)) {
        window.location.assign(order.paymentUrl);
        return;
      }
      setCheckoutStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (submitErr: any) {
      const rawMessage = submitErr?.message || '';
      let friendlyMsg = 'We were unable to complete your order right now. Please verify your details and tap Submit Order again.';

      if (submitErr?.newTotal) {
        setNewTotal({ of: pageTotal, total: submitErr.newTotal });
        friendlyMsg = `${rawMessage} If you still want it, press the button again: it now shows the new total.`;
      } else if (submitErr?.codeRefused || submitErr?.codLimit || rawMessage.includes('its shop is on a break')) {
        friendlyMsg = rawMessage;
      } else if (
        rawMessage.toLowerCase().includes('insufficient stock') ||
        rawMessage.toLowerCase().includes('out of stock') ||
        rawMessage.toLowerCase().includes('stock')
      ) {
        friendlyMsg = 'One or more items in your cart has limited inventory or has sold out. Please adjust the item quantities in your cart and try again.';
      } else if (
        rawMessage.toLowerCase().includes('strictly restricted to pakistan') ||
        rawMessage.toLowerCase().includes('cash on delivery')
      ) {
        friendlyMsg = 'Cash on Delivery (COD) is available only within Pakistan. For international delivery, please select an advance payment method.';
      } else if (
        rawMessage.toLowerCase().includes('network') ||
        rawMessage.toLowerCase().includes('failed to fetch')
      ) {
        friendlyMsg = 'A temporary network interruption occurred. Your cart has been safely preserved. Please check your internet connection and try again.';
      } else if (
        rawMessage.toLowerCase().includes('address') ||
        rawMessage.toLowerCase().includes('phone') ||
        rawMessage.toLowerCase().includes('tehsil')
      ) {
        friendlyMsg = 'Please verify that your delivery address, receiver phone number, and district/tehsil are completely filled.';
      } else if (rawMessage) {
        friendlyMsg = rawMessage;
      }

      setCheckoutErrorBanner(friendlyMsg);
      // Ensure error is brought into customer's view
      setTimeout(() => {
        const errorEl = document.getElementById('checkout-friendly-error');
        if (errorEl) {
          errorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 100);
    } finally {
      submittingOrderRef.current = false;
      setIsSubmittingOrder(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !reviewComment.trim()) return;
    await submitReview({
      productId: selectedProduct.id,
      productName: selectedProduct.name,
      rating: reviewRating,
      title: reviewTitle || 'Exceptional Craftsmanship',
      comment: reviewComment,
    });
    setReviewTitle('');
    setReviewComment('');
  };

  return (
    <div className="min-h-screen flex flex-col bg-page text-ink overflow-x-clip">
      <StoreClosedNotice />
      {/* Slim Announcement Bar with 24/7 Helpline */}
      <div className="bg-brand-night text-white/90 text-2xs sm:text-xs py-1.5 sm:py-2 px-3 sm:px-6 flex flex-wrap items-center justify-center sm:justify-between gap-x-2 gap-y-1 tracking-wide">
        <span className="truncate max-w-full text-center sm:text-left">
          {settings.announcementText ||
            `Free delivery on orders above PKR ${(settings.domesticFreeShippingThreshold || 10000).toLocaleString()} · Cash on Delivery on physical products${codMaxOf(settings) ? ` up to ${codRs(codMaxOf(settings))}` : ''} · Instant download for digital`}
        </span>
        {/* (help is in one place only: the Helpline button next to the bag) */}
      </div>

      {/* Top Bar Contract: Zone 1 Brand Wordmark | Zone 2 Dropdown Nav Links | Zone 3 Actions */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-line">
        {/* Row 1: brand | search | actions */}
        <div className="max-w-[1400px] mx-auto px-3 max-[360px]:px-2 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 max-[360px]:gap-1 sm:gap-5">
          {/* Mobile / tablet menu hamburger (the nav row only shows on large screens) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="xl:hidden p-2 -ml-2 text-neutral-700 hover:text-black cursor-pointer"
            aria-label="Open Navigation Menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Brand wordmark */}
          <button
            onClick={() => {
              setActiveCategory('ALL');
              setActiveSubcategory('ALL');
              setActiveCollection('ALL');
              setSubView('HOME');
            }}
            className="cursor-pointer min-w-0 flex-1 sm:flex-none sm:shrink-0 text-left"
            aria-label={`${settings.storeName} home`}
          >
            {/* Phones get the small logo so the cart and login fit on the same row */}
            <span className="flex sm:hidden min-w-0">
              <BrandLogo name={settings.storeName} size="sm" className="max-w-full" />
            </span>
            <span className="hidden sm:flex">
              <BrandLogo name={settings.storeName} />
            </span>
          </button>

          {/* Global search */}
          {/* In the header row only on wide screens; narrower windows get the full-width row below */}
          <div className="flex-1 max-w-xl mx-2 hidden lg:block min-w-0">
            <GlobalHeaderSearch
              products={products}
              categories={categories}
              onSelectProduct={handleSelectProduct}
              onSelectShop={openShop}
              onViewAllResults={(q, cat) => {
                setSearchQuery(q);
                if (cat) setActiveCategory(cat);
                setSubView('CATALOG');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>

          {/* Primary actions */}
          <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
            {!wishlistOff && (
            <button
              onClick={() => setSubView('WISHLIST')}
              aria-label="Wishlist"
              className="p-2 text-soft hover:text-ink transition-colors relative cursor-pointer hidden sm:flex items-center"
            >
              <Heart className="w-5 h-5 stroke-[1.5]" />
              {wishlist.length > 0 && (
                <span className="ml-0.5 text-xs font-mono tabular-nums text-ink">{wishlist.length}</span>
              )}
            </button>
            )}

            {/* Show prices in the shopper's currency (payment stays in PKR); on phones it is in the menu */}
            <span className="hidden sm:flex">
              <CurrencySelector />
            </span>

            <CustomerNotificationsBell onOpenOrder={openOrderTracking} />

            {/* The one place for help in the whole store: AI chat, WhatsApp, e-mail and phone, next to the bag */}
            <button
              type="button"
              onClick={() => {
                setHelplineInitialTab('AI_CHAT');
                setIsHelplineOpen(true);
              }}
              className="relative px-2 max-[360px]:px-1.5 sm:px-3 py-2 rounded-btn bg-brand-tint hover:bg-mist-2 text-brand-2 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              title="Helpline: AI chat, WhatsApp, e-mail"
              aria-label="Helpline and WhatsApp"
            >
              <Headphones className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Help</span>
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-brand-lit" aria-hidden="true" />
            </button>

            <button
              onClick={() => setCartDrawerOpen(true)}
              className="px-2.5 max-[360px]:px-2 sm:px-3.5 py-2 rounded-btn bg-brand text-white text-xs font-semibold flex items-center gap-1.5 max-[360px]:gap-1 hover:bg-brand-2 transition-colors whitespace-nowrap cursor-pointer"
              aria-label="Shopping bag"
            >
              <ShoppingBag className="w-4 h-4 stroke-[1.5]" />
              <span className="hidden sm:inline">Bag</span>
              <span className="font-mono tabular-nums">({cartCount})</span>
            </button>

            <button
              onClick={() => {
                if (!firebaseUser) {
                  setAuthModalOpen(true);
                } else {
                  setSubView('ACCOUNT');
                }
              }}
              className="px-2 sm:px-3 py-2 rounded-btn border border-line-2 text-ink text-xs font-semibold hover:border-ink transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5"
              title={firebaseUser ? 'My account' : 'Login / Sign up'}
              aria-label={firebaseUser ? 'My account' : 'Login / Sign up'}
            >
              <User className="w-3.5 h-3.5" />
              <span data-clarity-mask="true" className="hidden sm:inline max-w-[90px] truncate">
                {firebaseUser ? (userProfile?.name || 'Account').split(' ')[0] : 'Login'}
              </span>
            </button>
          </div>
        </div>

        {/* Row 2 (wide screens, 1280px+): navigation links + track order */}
        <div className="hidden xl:block border-t border-line">
          <div className="max-w-[1400px] mx-auto px-6 h-12 flex items-center justify-between gap-4">
          <nav className="flex items-center min-w-0">
            <HeaderNavDropdowns
              sections={navSections}
              activeCategory={activeCategory}
              activeSubcategory={activeSubcategory}
              activeCollection={activeCollection}
              subView={subView}
              onSelectCategory={(cat, subcat, col) => {
                setActiveCategory(cat);
                setActiveSubcategory(subcat || 'ALL');
                setActiveCollection((col as any) || 'ALL');
                setSearchQuery('');
                setSubView('CATALOG');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateHome={() => {
                setActiveCategory('ALL');
                setActiveSubcategory('ALL');
                setActiveCollection('ALL');
                setSubView('HOME');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateOffers={() => {
                setActiveCategory('ALL');
                setActiveSubcategory('ALL');
                setActiveCollection('OFFERS');
                setSubView('CATALOG');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenContact={() => {
                setSubView('CONTACT_US');
                window.history.pushState({ inSite: true, y: 0 }, '', '/contact');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenAbout={() => setAboutModalOpen(true)}
            />
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openTrackPage}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-neutral-300 rounded-full text-xs font-semibold text-neutral-800 hover:border-black hover:text-black transition-colors whitespace-nowrap cursor-pointer"
            >
              <Package className="w-3.5 h-3.5 text-brand" /> Track order
            </button>
            <a
              href={sellerCenterUrl()}
              className="hidden md:inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-brand-night hover:bg-brand-2 text-white text-xs font-bold transition-colors"
            >
              Become a seller
            </a>
            {/* Wide screens only: on smaller laptops the top banner already has "Install App",
                and this row would push "Track order" over the menu links */}
            <span className="hidden 2xl:inline-flex">
              <PWAInstallButton variant="header" />
            </span>
          </div>
          </div>
        </div>

        {/* Search row for phones, tablets and small laptop windows (a full-screen search page on phones) */}
        <div className="lg:hidden px-4 py-2 border-t border-line flex items-center gap-2">
          <div className="flex-1 min-w-0 max-w-2xl mx-auto">
            <GlobalHeaderSearch
              fullWidth
              products={products}
              categories={categories}
              onSelectProduct={handleSelectProduct}
              onSelectShop={openShop}
              onViewAllResults={(q, cat) => {
                setSearchQuery(q);
                if (cat) setActiveCategory(cat);
                setSubView('CATALOG');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        </div>
      </header>

      <AuthModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setProceedAfterLogin(false);
        }}
        onSuccess={() => setAuthModalOpen(false)}
        subtitle={
          !proceedAfterLogin
            ? undefined
            : codeSignIn
              ? 'Type your e-mail, then the 6-digit code we send. No password needed. Your cart stays as it is.'
              : 'Log in or create a free account to place your order. Your cart stays as it is.'
        }
      />

      {/* Mobile Slide-Over Navigation Drawer with Accordion Sections */}
      <MobileMenuHost
        apiRef={menuApi}
        render={(mobileExpandedSection, setMobileExpandedSection, menuReady) => (
        <div className="fixed inset-0 z-50 flex xl:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-full max-w-xs bg-white h-full shadow-2xl flex flex-col z-10 overflow-y-auto">
            <div className="p-4 border-b border-neutral-100 flex items-center justify-between">
              <BrandLogo name={settings.storeName} size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-neutral-500 hover:text-black cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              {/* Open your own shop: first in the menu */}
              <a
                href={sellerCenterUrl()}
                className="flex items-center justify-between gap-2 py-2.5 px-3 rounded-lg bg-gradient-to-r from-brand-night to-brand text-white text-sm font-bold"
              >
                <span>
                  Become a seller
                  <span className="block text-2xs font-medium text-white/80">Open your shop — free account</span>
                </span>
                <span className="px-2 py-1 rounded-full bg-gold text-ink text-2xs">Start →</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setActiveCategory('ALL');
                  setActiveSubcategory('ALL');
                  setActiveCollection('ALL');
                  setSubView('HOME');
                  setMobileMenuOpen(false);
                }}
                className="w-full text-left py-2 px-3 rounded hover:bg-neutral-50 text-sm font-semibold text-black"
              >
                Home
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (firebaseUser) {
                    setSubView('ACCOUNT');
                  } else {
                    setAuthModalOpen(true);
                  }
                }}
                className="w-full text-left py-2 px-3 rounded hover:bg-neutral-50 text-sm font-semibold text-neutral-800 flex items-center justify-between"
              >
                <span>{firebaseUser ? 'My Account' : 'Login / Sign up'}</span>
                <User className="w-4 h-4 text-neutral-500" />
              </button>

              {/* The rest of the menu is added one frame later (see MobileMenuHost) */}
              {menuReady && (
              <>
              {/* On phones these two live here instead of the header row */}
              {!wishlistOff && (
              <button
                type="button"
                onClick={() => {
                  setSubView('WISHLIST');
                  setMobileMenuOpen(false);
                }}
                className="sm:hidden w-full text-left py-2 px-3 rounded hover:bg-neutral-50 text-sm font-semibold text-neutral-800 flex items-center justify-between"
              >
                <span>Wishlist{wishlist.length ? ` (${wishlist.length})` : ''}</span>
                <Heart className="w-4 h-4 text-neutral-500" />
              </button>
              )}
              {!currencyOff && (
              <div className="sm:hidden py-2 px-3 flex items-center justify-between text-sm font-semibold text-neutral-800">
                <span>Show prices in</span>
                <CurrencySelector />
              </div>
              )}

              {navSections.map((section) => {
                const isExpanded = mobileExpandedSection === section.id;
                return (
                  <div key={section.id} className="border-b border-neutral-100 pb-2">
                    <button
                      type="button"
                      onClick={() => setMobileExpandedSection(isExpanded ? null : section.id)}
                      className="w-full flex items-center justify-between py-2 px-3 text-sm font-semibold text-neutral-800 hover:text-black"
                    >
                      <span>{section.label}</span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isExpanded && (
                      <div className="pl-4 pr-2 py-1 space-y-1 bg-neutral-50/50 rounded">
                        {section.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setActiveCategory(item.categoryFilter);
                              setActiveSubcategory(item.subcategoryFilter || 'ALL');
                              setActiveCollection(item.collectionFilter || 'ALL');
                              setSubView('CATALOG');
                              setMobileMenuOpen(false);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="w-full text-left py-1.5 px-3 text-xs text-neutral-600 hover:text-black hover:bg-white rounded flex items-center justify-between"
                          >
                            <span>{item.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setActiveCategory('ALL');
                  setActiveSubcategory('ALL');
                  setActiveCollection('OFFERS');
                  setSubView('CATALOG');
                  setMobileMenuOpen(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="w-full text-left py-2 px-3 rounded hover:bg-neutral-50 text-sm font-semibold text-red-600 flex items-center justify-between"
              >
                <span>Special Offers</span>
                <span className="text-3xs bg-red-100 text-red-700 px-2 py-0.5 rounded font-mono">SALE</span>
              </button>

              <button
                type="button"
                onClick={openTrackPage}
                className="w-full text-left py-2 px-3 rounded hover:bg-neutral-50 text-sm font-semibold text-neutral-800 flex items-center justify-between cursor-pointer"
              >
                <span>Track order</span>
                <Package className="w-4 h-4 text-brand" />
              </button>


              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAboutModalOpen(true);
                }}
                className="w-full text-left py-2 px-3 rounded hover:bg-neutral-50 text-sm font-semibold text-neutral-800"
              >
                About Us
              </button>


              {/* Mobile Legal & Customer Care Policies */}
              <div className="pt-2 border-t border-neutral-100 space-y-1">
                <span className="text-2xs font-semibold text-mute px-3 block">
                  Customer Care &amp; Policies
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSubView('REFUND_POLICY');
                    window.history.pushState({ inSite: true, y: 0 }, '', '/refund-policy');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="w-full text-left py-1.5 px-3 text-xs text-neutral-600 hover:text-black rounded"
                >
                  Refund &amp; Return Policy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSubView('SHIPPING_POLICY');
                    window.history.pushState({ inSite: true, y: 0 }, '', '/shipping-policy');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="w-full text-left py-1.5 px-3 text-xs text-neutral-600 hover:text-black rounded"
                >
                  Shipping &amp; Delivery Policy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSubView('TERMS');
                    window.history.pushState({ inSite: true, y: 0 }, '', '/terms');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="w-full text-left py-1.5 px-3 text-xs text-neutral-600 hover:text-black rounded"
                >
                  Terms &amp; Conditions
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setSubView('PRIVACY_POLICY');
                    window.history.pushState({ inSite: true, y: 0 }, '', '/privacy-policy');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="w-full text-left py-1.5 px-3 text-xs text-neutral-600 hover:text-black rounded"
                >
                  Privacy Policy
                </button>
              </div>
              </>
              )}
            </div>
          </div>
        </div>
        )}
      />

      {/* Asked when the back button would leave the store */}
      {exitConfirmOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50"
          onClick={stayInStore}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white max-w-sm w-full p-6 rounded-xl shadow-2xl text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-lg font-semibold text-ink">Leave {settings.storeName || 'the store'}?</p>
            <p className="text-sm text-soft">Kya aap waqai bahar jana chahte hain?</p>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                autoFocus
                onClick={stayInStore}
                className="flex-1 py-3 rounded-lg bg-brand text-white text-sm font-semibold cursor-pointer"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={leaveStore}
                className="flex-1 py-3 rounded-lg border border-line-2 text-ink text-sm font-semibold cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* About Us Modal */}
      {aboutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white max-w-lg w-full p-6 sm:p-8 rounded-lg shadow-2xl relative space-y-4">
            <button
              type="button"
              onClick={() => setAboutModalOpen(false)}
              className="absolute top-4 right-4 text-neutral-400 hover:text-black cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="text-xs text-gold-deep font-semibold">
              About us
            </div>
            <h3 className="text-2xl font-display font-bold text-black">
              About {settings.storeName}
            </h3>
            {(settings.aboutText ||
              `${settings.storeName} is an online store delivering useful everyday products across Pakistan.\nOrder online, pay Cash on Delivery or by bank transfer, and track your parcel with the courier tracking number we share once it is dispatched.`)
              .split('\n')
              .filter((line) => line.trim())
              .map((line, i) => (
                <p key={i} className="text-sm text-neutral-600 leading-relaxed">
                  {line}
                </p>
              ))}
            <div className="pt-3 border-t border-neutral-100 flex justify-end">
              <button
                type="button"
                onClick={() => setAboutModalOpen(false)}
                className="px-5 py-2 bg-brand text-white text-xs font-semibold rounded hover:bg-brand-2 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      {/* On a product page the reviews and related items load a moment later; at least one screen
          of height keeps the footer below the fold so it does not jump down when they arrive */}
      <main className={`flex-1 ${subView === 'PRODUCT_DETAIL' || openingProductLink ? 'min-h-screen' : ''}`}>
        {/* A shared product link: shown until the product opens (not the home page) */}
        {subView === 'HOME' && openingProductLink && (
          <ProductSkeleton />
        )}
        {/* ======================== 1. HOME VIEW ======================== */}
        {subView === 'HOME' && !openingProductLink && (
          <div>
            {/* Moving hero: campaigns, flash deals with a countdown, product videos, sales, new arrivals */}
            <HeroSlider
              products={products}
              campaigns={campaignsLive}
              settings={settings}
              onOpenProduct={handleSelectProduct}
              onOpenCampaign={showCampaign}
              onShopAll={() => {
                setActiveCategory('ALL');
                setSubView('CATALOG');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              renderImage={(src, alt, className, eager) => (
                <ProductImage src={src} alt={alt} className={className} eager={eager} sizes="(min-width: 640px) 64vw, 100vw" widths={[480, 800, 1200]} />
              )}
            />
            {/* Store promises, one short line */}
            <div className="bg-brand-tint text-brand-2 text-2xs sm:text-xs font-semibold">
              <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-2 flex items-center justify-center gap-x-4 sm:gap-x-8 gap-y-1 flex-wrap">
                {/* The home page's main heading (the same words the server page gives search engines),
                    in the same small type as the store promises next to it */}
                <h1 className="m-0 font-semibold" style={{ fontFamily: 'inherit', fontSize: 'inherit', lineHeight: 'inherit', letterSpacing: 'inherit' }}>{settings.storeName || 'Anokha Shopping Hub'}: Online Shopping in Pakistan</h1>
                {(settings.heroHighlights || `${codName(settings)}|Nationwide Delivery|Instant Digital Downloads|Easy Returns`)
                  .split('|')
                  .map((h) => h.trim())
                  .filter(Boolean)
                  .map((h) => (
                    <span key={h} className="flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> {h}
                    </span>
                  ))}
              </div>
            </div>
            {/* The categories that have products, each with a picture of its own */}
            <ShopByCategory
              products={products}
              categories={categories}
              onOpen={(name) => {
                openType('ALL');
                setActiveCategory(name);
              }}
              onAll={() => openType('ALL')}
            />
            <TrendingTicker products={products} onOpen={handleSelectProduct} renderImage={(src, alt, className) => <ProductImage src={src} alt={alt} className={className} sizes="36px" widths={[160]} />} />
            <DailyDeals
              products={products}
              onSelect={handleSelectProduct}
              onAdd={(p) => addToCart(p, 1)}
              Image={({ src, alt }) => <ProductImage src={src} alt={alt} className="w-full h-full object-cover" />}
            />

            {/* Section 2: Featured Collection Grid (with Category Filter Bar) */}
            <section className="max-w-[1400px] mx-auto px-3 sm:px-6 py-9 sm:py-12 lg:py-14">
              <div className="flex flex-col mb-4 sm:mb-7 gap-3 sm:gap-4">
                <div>
                  <div className="text-xs font-semibold text-mute mb-1">
                    Our Products
                  </div>
                  <h2 className="ribbon-title text-2xl sm:text-3xl font-display font-bold text-ink">
                    Featured Products
                  </h2>
                </div>

                {/* Interactive Segmented Category Filter (phones: one row that scrolls sideways) */}
                <div className="flex flex-nowrap md:flex-wrap items-center gap-1.5 sm:gap-2 py-0.5 overflow-x-auto no-scrollbar max-w-full">
                  {/* Real links to the category pages (a click filters the list here, as before) */}
                  <a
                    href="/catalog"
                    onClick={spaClick(() => {
                      setActiveCategory('ALL');
                      setActiveSubcategory('ALL');
                      setActiveCollection('ALL');
                    })}
                    className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      activeCategory === 'ALL' && activeSubcategory === 'ALL' && activeCollection === 'ALL'
                        ? 'bg-brand border-brand text-white'
                        : 'bg-white border-line text-ink-2 hover:border-brand/50'
                    }`}
                  >
                    All Products
                  </a>
                  {categories.map((cat) => (
                    <a
                      key={cat.id}
                      href={categoryPath(cat.name)}
                      onClick={spaClick(() => {
                        setActiveCategory(cat.name);
                        setActiveSubcategory('ALL');
                        setActiveCollection('ALL');
                      })}
                      className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        activeCategory.toLowerCase() === cat.name.toLowerCase()
                          ? 'bg-brand border-brand text-white'
                          : 'bg-white border-line text-ink-2 hover:border-brand/50'
                      }`}
                    >
                      {cat.name}
                    </a>
                  ))}
                </div>
              </div>

              {/* Product grid: 3 per row on phones, 4 on tablets, 5 on laptops, 6 on wide screens (compact cards below laptop width) */}
              {products.length === 0 && <ProductsWait count={10} className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3 lg:gap-5" />}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6 gap-2 sm:gap-3 lg:gap-5">
                {/* Full rows on every screen: 21 on phones (7 × 3), 20 on tablets and laptops (5 × 4 / 4 × 5),
                    24 on very wide screens (4 × 6); the extra cards are hidden with CSS, nothing is loaded twice */}
                {filteredProducts.slice(0, 24).map((product, i) => (
                  <article
                    key={product.id}
                    data-pid={product.id}
                    className={`group flex flex-col justify-between rounded-card border border-line bg-white transition-shadow duration-200 hover:shadow-lift min-w-0 ${
                      i === 20 ? 'sm:hidden 2xl:flex' : i > 20 ? 'hidden 2xl:flex' : ''
                    }`}
                  >
                    <div className="relative">
                      <CardShareButton productId={product.id} productName={product.name} price={product.price} cod={codForProduct(product, product.price, settings)} showToast={showToast} />
                      <div
                        onClick={() => handleSelectProduct(product)}
                        className="aspect-square w-full rounded-t-card bg-mist overflow-hidden relative cursor-pointer"
                      >
                        <ProductImage
                          src={product.primaryImage}
                          alt={product.name}
                          category={product.category}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                        {!wishlistOff && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleWishlist(product.id);
                          }}
                          aria-label={`Save ${product.name}`}
                          className="absolute top-2 right-2 w-8 h-8 flex items-center justify-center rounded-full bg-white/95 shadow-card text-ink hover:text-sale transition-colors cursor-pointer"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              wishlist.includes(product.id) ? 'fill-sale text-sale' : ''
                            }`}
                          />
                        </button>
                        )}
                        {/* The real discount of this product, on the ribbon of the logo */}
                        {Number(product.compareAtPrice) > product.price && (
                          <span className="ribbon absolute -left-[3px] bottom-3 pointer-events-none">-{Math.round((1 - product.price / Number(product.compareAtPrice)) * 100)}%</span>
                        )}
                      </div>

                      <div className="p-2.5 lg:p-4">
                        {/* Unboxed metadata (phones skip it to keep the card short) */}
                        <div className="hidden lg:flex items-center gap-1.5 text-2xs text-mute mb-1 min-w-0">
                          {product.info?.brandType !== 'NONE' && product.brand && (
                            <>
                              <span className="font-semibold text-soft">{product.brand}</span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>{product.category}</span>
                          {product.stock <= (product.lowStockThreshold || 5) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-sale font-bold">
                                Only {product.stock} left
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="text-[14px] lg:text-[16px] font-semibold text-ink group-hover:text-brand transition-colors cursor-pointer line-clamp-2 leading-tight min-h-[2.5em]">
                          <a href={productPath(product.id)} onClick={spaClick(() => handleSelectProduct(product))}>
                            {product.name}
                          </a>
                        </h3>
                        <ProductTypeBadge type={product.productType} className="mt-1" />
                        {product.stock <= (product.lowStockThreshold || 5) && (
                          <div className="lg:hidden text-3xs text-sale font-bold mt-1">Only {product.stock} left</div>
                        )}

                        <ProductRatingBadge rating={product.rating} reviewCount={product.reviewCount} size={9} className="mt-1 !text-3xs lg:!text-2xs" />
                        <span className="hidden lg:inline">
                          <ShipsBadge product={product} className="mt-1 ml-1" />
                        </span>

                        <p className="hidden lg:[display:-webkit-box] text-2xs text-soft mt-1.5 line-clamp-2 leading-4 min-h-8">
                          {product.shortDescription}
                        </p>
                      </div>
                    </div>

                    <div className="px-2.5 pb-2.5 lg:px-4 lg:pb-4 flex flex-col gap-2.5">
                      <div className="font-mono tabular-nums min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-1.5 lg:gap-x-2">
                          <span className="text-[18px] lg:text-[21px] leading-none font-bold text-ink whitespace-nowrap">
                            {formatMoney(product.price)}
                          </span>
                          {/* A Number() check: compareAtPrice 0 would otherwise print a stray "0" */}
                          {Number(product.compareAtPrice) > product.price && (
                            <span className="text-2xs lg:text-xs text-mute line-through">
                              {formatMoney(Number(product.compareAtPrice))}
                            </span>
                          )}
                        </div>
                        <span className="hidden lg:block">
                          <LocalPrice pkr={product.price} />
                        </span>
                      </div>

                      <button
                        onClick={() => addToCart(product, 1)}
                        className="w-full h-9 rounded-btn bg-brand-tint text-brand-2 text-xs font-bold hover:bg-brand hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {product.downloadPending || product.shopBackOn ? (
                          soldOutText(product, 'Coming soon')
                        ) : (
                          <>
                            <span className="lg:hidden">Add</span>
                            <span className="hidden lg:inline">Add to Bag</span>
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              <div className="mt-12 text-center">
                <button
                  onClick={() => {
                    // the whole catalog: nothing left over from filters used before
                    setActiveBrand('ALL');
                    setPriceCeiling(500000);
                    setInStockOnly(false);
                    openType('ALL');
                  }}
                  className="px-7 py-3 rounded-btn border border-brand text-sm font-semibold text-brand hover:bg-brand hover:text-white transition-colors cursor-pointer"
                >
                  See all products
                </button>
              </div>
            </section>

            {/* What this visitor looked at before (saved on their device only) */}
            {!recentOff && recentlyViewed.ids.length > 0 && (
              <div className="max-w-[1400px] mx-auto px-4 sm:px-6 pt-8">
                <RecentlyViewedStrip
                  ids={recentlyViewed.ids}
                  products={products}
                  onSelect={handleSelectProduct}
                  onClear={recentlyViewed.clear}
                />
              </div>
            )}


            {/* Shop by type: one icon per kind of product (physical, digital, services, wholesale, ...) */}
            <section className="max-w-[1400px] mx-auto px-3 sm:px-6 pt-7 sm:pt-9">
              <div className="flex items-baseline justify-between mb-2.5">
                <h2 className="ribbon-title text-xl sm:text-2xl font-display font-bold text-ink">Shop by type</h2>
                <span className="text-2xs text-mute">Physical, digital, services and more</span>
              </div>
              <div className="grid grid-cols-4 lg:grid-cols-8 gap-2 sm:gap-3">
                {PRODUCT_TYPES.map((t) => {
                  const n = typesInStore.get(t.id) || 0;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => openType(t.id)}
                      className="group flex flex-col items-center gap-1.5 p-2 sm:p-3 rounded-card bg-white border border-line hover:border-brand/40 hover:shadow-card transition-all cursor-pointer"
                    >
                      <span
                        className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center group-hover:scale-105 transition-transform"
                        style={{ backgroundColor: t.bg, color: t.color }}
                      >
                        <ProductTypeIcon type={t.id} className="w-5 h-5 sm:w-6 sm:h-6" />
                      </span>
                      <span className="text-3xs sm:text-xs font-semibold text-ink text-center leading-tight">{t.label}</span>
                      {/* No product counts for customers; only say when a type has nothing yet */}
                      {!n && <span className="text-3xs text-mute">Coming soon</span>}
                    </button>
                  );
                })}
              </div>
            </section>
            {/* Last month's Top Sellers (server/topSellers.ts) */}
            <TopSellersStrip onOpenShop={openShop} />
            {/* Every customer is invited to open their own shop */}
            {!newShopsOff && <BecomeSellerBanner settings={settings} />}
            {/* Section 3: Provenance, Quantitative Craftsmanship & Client Proof */}
            <section className="max-w-[1400px] mx-auto px-3 sm:px-6 pb-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start rounded-card bg-white border border-line p-5 sm:p-8">
                <div className={`${reviews.length ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-4`}>
                  <div className="text-xs font-semibold text-mute">
                    Why shop with us
                  </div>
                  <h2 className="ribbon-title text-2xl sm:text-3xl font-display font-bold text-ink">
                    Easy ordering, delivered across Pakistan.
                  </h2>
                  <div className={`grid grid-cols-1 sm:grid-cols-2 ${reviews.length ? '' : 'lg:grid-cols-4'} gap-5 pt-5 border-t border-line text-sm`}>
                    <div className="flex gap-3">
                      <Truck className="w-5 h-5 text-brand shrink-0" />
                      <div>
                        <div className="font-semibold text-ink">Cash on Delivery</div>
                        <div className="text-xs text-soft mt-0.5">Pay when the parcel reaches you{codMaxOf(settings) ? ` (products up to ${codRs(codMaxOf(settings))})` : ''}.</div>
                      </div>
                    </div>
                    <div className="flex gap-3">
                      <Package className="w-5 h-5 text-brand shrink-0" />
                      <div>
                        <div className="font-semibold text-ink">Track your order</div>
                        <div className="text-xs text-soft mt-0.5">Courier tracking number shared on dispatch.</div>
                      </div>
                    </div>
                    <div className="flex gap-3">
                      <MessageCircle className="w-5 h-5 text-brand shrink-0" />
                      <div>
                        <div className="font-semibold text-ink">WhatsApp support</div>
                        <div className="text-xs text-soft mt-0.5">
                          {settings.helplineWhatsAppFormatted || settings.helplineWhatsApp || 'Message us any time.'}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-3">
                      <RotateCcw className="w-5 h-5 text-brand shrink-0" />
                      <div>
                        <div className="font-semibold text-ink">Returns</div>
                        <div className="text-xs text-soft mt-0.5">As per our refund &amp; return policy.</div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-6">
                  {reviews.slice(0, 2).map((rev) => (
                    <blockquote
                      key={rev.id}
                      className="p-5 rounded-card bg-page border border-line flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs text-gold-deep">
                          <span className="font-mono tabular-nums">{rev.rating}.0 / 5.0</span>
                          <span aria-hidden="true">·</span>
                          <span>Customer review</span>
                        </div>
                        <h3 className="text-sm font-semibold text-ink">{rev.title}</h3>
                        <p className="text-xs text-soft leading-relaxed">“{rev.comment}”</p>
                      </div>
                      <footer className="pt-3 border-t border-line text-xs text-ink font-medium">
                        {rev.authorName}
                        {rev.productName && (
                          <span className="block text-2xs text-mute font-normal mt-0.5">
                            Product: {rev.productName}
                          </span>
                        )}
                      </footer>
                    </blockquote>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ======================== 2. CATALOG & SEARCH VIEW ======================== */}
        {subView === 'CATALOG' && (
          <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-5 sm:py-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between pb-4 sm:pb-6 border-b border-line gap-4 sm:gap-5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs text-mute mb-2 flex-wrap">
                  <a
                    href="/"
                    onClick={spaClick(() => {
                      setActiveCategory('ALL');
                      setActiveSubcategory('ALL');
                      setActiveCollection('ALL');
                      setSubView('HOME');
                    })}
                    className="hover:text-black cursor-pointer"
                  >
                    Home
                  </a>
                  <span>/</span>
                  <a
                    href={activeCategory === 'ALL' ? '/catalog' : categoryPath(activeCategory)}
                    onClick={spaClick(() => {
                      setActiveSubcategory('ALL');
                      setActiveCollection('ALL');
                    })}
                    className="hover:text-black cursor-pointer font-medium"
                  >
                    {activeCategory === 'ALL' ? 'Catalog' : activeCategory}
                  </a>
                  {activeSubcategory !== 'ALL' && (
                    <>
                      <span>/</span>
                      <span className="text-ink font-semibold">{activeSubcategory}</span>
                    </>
                  )}
                  {activeCollection !== 'ALL' && (
                    <>
                      <span>/</span>
                      <span className="text-black font-semibold uppercase">{activeCollection.replace('_', ' ')}</span>
                    </>
                  )}
                </div>
                <h1 className="text-2xl sm:text-4xl font-display font-bold text-ink">
                  {activeSubcategory !== 'ALL'
                    ? `${activeCategory} — ${activeSubcategory}`
                    : activeCollection === 'NEW_ARRIVALS'
                    ? 'New Arrivals'
                    : activeCollection === 'BEST_SELLERS'
                    ? 'Best Sellers'
                    : activeCollection === 'OFFERS'
                    ? 'Special offers'
                    : activeType !== 'ALL' && activeCategory === 'ALL'
                    ? typeInfo(activeType).label + (activeType === 'SERVICE' ? 's' : '')
                    : activeCategory === 'ALL'
                    ? 'All products'
                    : `${activeCategory} Price in Pakistan`}
                </h1>
                {/* Kind of product: physical, digital, services, ... */}
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 mt-3 -mx-1 px-1">
                  {(['ALL', ...PRODUCT_TYPES.map((t) => t.id)] as Array<ProductType | 'ALL'>).map((id) => {
                    const on = activeType === id;
                    const t = id === 'ALL' ? null : typeInfo(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveType(id)}
                        className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-2xs font-semibold cursor-pointer transition-colors ${
                          on ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink-2 hover:border-brand/50'
                        }`}
                      >
                        {t && (
                          <span style={{ color: on ? '#fff' : t.color }}>
                            <ProductTypeIcon type={id} className="w-3.5 h-3.5" />
                          </span>
                        )}
                        {t ? t.label : 'All types'}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                  {(activeCategory !== 'ALL' || activeSubcategory !== 'ALL' || activeCollection !== 'ALL' || activeType !== 'ALL' || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCategory('ALL');
                        setActiveSubcategory('ALL');
                        setActiveCollection('ALL');
                        setActiveType('ALL');
                        setSearchQuery('');
                      }}
                      className="ml-2 text-xs font-medium text-neutral-800 hover:text-black underline underline-offset-4 cursor-pointer"
                    >
                      Clear All Filters ×
                    </button>
                  )}
                </div>
              </div>

              {/* Search & Sort Controls */}
              <div className="flex md:flex-col xl:flex-row md:items-end xl:items-center gap-2 sm:gap-3 md:shrink-0">
                <div className="relative flex-1 min-w-0 md:flex-none">
                  <Search className="w-4 h-4 text-mute absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search products"
                    aria-label="Search products"
                    className="pl-10 pr-4 py-2.5 rounded-btn bg-white border border-line-2 text-xs text-ink focus:outline-none focus:border-brand w-full md:w-64"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  aria-label="Sort products"
                  className="shrink-0 max-w-[46%] md:max-w-none px-3 sm:px-3.5 py-2.5 rounded-btn bg-white border border-line-2 text-xs text-ink focus:outline-none focus:border-brand"
                >
                  <option value="RELEVANCE">Best match</option>
                  <option value="NEWEST">Newest first</option>
                  <option value="PRICE_ASC">Price: low to high</option>
                  <option value="PRICE_DESC">Price: high to low</option>
                  <option value="RATING">Highest rated</option>
                </select>
              </div>
            </div>

            {/* Search words that match a shop's name or shop ID: the shop is offered first */}
            {searchShops.length > 0 && (
              <div className="mt-6 flex flex-col gap-2">
                {searchShops.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openShop(s.id)}
                    className="w-full flex items-center gap-3 p-3 sm:p-4 bg-brand-tint border border-brand/25 rounded-xl text-left hover:border-brand cursor-pointer"
                  >
                    <span className="w-11 h-11 rounded-full bg-white flex items-center justify-center shrink-0">
                      <Store className="w-5 h-5 text-brand" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-ink truncate">{s.name}</span>
                      <span className="block text-2xs text-soft truncate">
                        {s.code ? `Shop ID ${s.code} · ` : ''}{s.count} product{s.count === 1 ? '' : 's'}
                      </span>
                    </span>
                    <span className="shrink-0 px-3 py-2 rounded-full bg-brand text-white text-xs font-bold">Visit shop</span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-10 pt-4 lg:pt-8">
              {/* Phones: one button opens the filters; the products come right after it */}
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className="lg:hidden w-full flex items-center justify-between px-3.5 py-3 rounded-btn bg-white border border-line-2 text-xs font-semibold text-ink cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Filters: Category, Brand, Price
                  {(activeCategory !== 'ALL' || activeBrand !== 'ALL' || inStockOnly || priceCeiling < 500000) && (
                    <span className="w-2 h-2 rounded-full bg-brand" />
                  )}
                </span>
                <span className="text-soft">
                  {searchQuery.trim() ? `${filteredProducts.length} found · ` : ''}{showFilters ? 'Hide ▲' : 'Show ▼'}
                </span>
              </button>
              {/* Left Filter Rail */}
              <aside className={`${showFilters ? '' : 'hidden'} lg:block lg:col-span-3 self-start space-y-6 rounded-card border border-line bg-white p-4 lg:p-5`}>
                <div>
                  <h2 className="text-sm font-bold text-ink mb-2.5 flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Category</span>
                    </span>
                    {activeCategory !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCategory('ALL');
                          setActiveSubcategory('ALL');
                        }}
                        className="text-2xs text-neutral-500 hover:text-black cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </h2>
                  <div className="space-y-1">
                    <a
                      href="/catalog"
                      onClick={spaClick(() => {
                        setActiveCategory('ALL');
                        setActiveSubcategory('ALL');
                        setActiveCollection('ALL');
                      })}
                      className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between rounded-lg cursor-pointer ${
                        activeCategory === 'ALL' && activeSubcategory === 'ALL' && activeCollection === 'ALL'
                          ? 'bg-brand-tint text-brand-2 font-bold'
                          : 'text-soft hover:text-ink hover:bg-black/5'
                      }`}
                    >
                      <span>All Products</span>
                    </a>
                    {categories.map((cat) => {
                      const isSelected = activeCategory.toLowerCase() === cat.name.toLowerCase();

                      return (
                        <a
                          key={cat.id}
                          href={categoryPath(cat.name)}
                          onClick={spaClick(() => {
                            setActiveCategory(cat.name);
                            setActiveSubcategory('ALL');
                            setActiveCollection('ALL');
                          })}
                          className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between rounded-lg cursor-pointer ${
                            isSelected
                              ? 'bg-brand-tint text-brand-2 font-bold'
                              : 'text-soft hover:text-ink hover:bg-black/5'
                          }`}
                        >
                          <span>{cat.name}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-6 border-t border-line">
                  <h2 className="text-sm font-bold text-ink mb-2.5">
                    Brands
                  </h2>
                  <div className="space-y-1.5">
                    {['ALL', ...brands].map((b) => (
                      <button
                        key={b}
                        onClick={() => setActiveBrand(b)}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                          activeBrand === b
                            ? 'bg-brand-tint text-brand-2 font-bold'
                            : 'text-soft hover:text-ink'
                        }`}
                      >
                        {b === 'ALL' ? 'All Brands' : b}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-6 border-t border-line">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="text-sm font-bold text-ink">
                      Max Price
                    </span>
                    <span className="font-mono tabular-nums text-ink text-right">
                      {formatMoney(priceCeiling)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={500}
                    max={500000}
                    step={500}
                    value={priceCeiling}
                    onChange={(e) => setPriceCeiling(Number(e.target.value))}
                    className="w-full accent-brand"
                  />
                </div>

                <div className="pt-6 border-t border-line">
                  <label className="flex items-center gap-2.5 text-xs text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inStockOnly}
                      onChange={(e) => setInStockOnly(e.target.checked)}
                      className="accent-ink"
                    />
                    <span>In stock only</span>
                  </label>
                </div>
              </aside>

              {/* Right Product Grid */}
              <div className="lg:col-span-9">
                {products.length === 0 ? (
                  <ProductsWait count={8} className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 2xl:grid-cols-5 gap-2 sm:gap-3 lg:gap-5" />
                ) : filteredProducts.length === 0 ? (
                  <EmptyBox
                    icon={<Search />}
                    title={searchQuery.trim() ? `Nothing found for “${searchQuery.trim()}”` : 'No products match your filters'}
                    text={searchQuery.trim() ? 'Try a shorter word or another spelling, or look through all products.' : 'Take a filter away, or look through all products.'}
                    action={{
                      label: 'Reset All Filters',
                      onClick: () => {
                        setActiveCategory('ALL');
                        setActiveSubcategory('ALL');
                        setActiveCollection('ALL');
                        setActiveType('ALL');
                        setActiveBrand('ALL');
                        setPriceCeiling(500000);
                        setSearchQuery('');
                        setInStockOnly(false);
                      },
                    }}
                  />
                ) : (
                  <>
                  {/* 3 per row on phones, 4 on tablets, 5 on laptops, 6 on wide screens (compact cards below laptop width) */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 2xl:grid-cols-5 gap-2 sm:gap-3 lg:gap-5">
                    {visibleCatalogProducts.map((product) => (
                      <article
                        key={product.id}
                        data-pid={product.id}
                        className="group flex flex-col justify-between rounded-card border border-line bg-white transition-shadow duration-200 hover:shadow-lift min-w-0"
                      >
                        <div className="relative">
                          <CardShareButton productId={product.id} productName={product.name} price={product.price} cod={codForProduct(product, product.price, settings)} showToast={showToast} />
                          <div
                            onClick={() => handleSelectProduct(product)}
                            className="aspect-square rounded-t-card bg-mist overflow-hidden relative cursor-pointer"
                          >
                            <ProductImage
                              src={product.primaryImage}
                              alt={product.name}
                              category={product.category}
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                            />
                            {!wishlistOff && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleWishlist(product.id);
                              }}
                              aria-label={`Save ${product.name}`}
                              className="absolute top-2 right-2 w-8 h-8 flex items-center justify-center rounded-full bg-white/95 shadow-card text-ink hover:text-sale transition-colors cursor-pointer"
                            >
                              <Heart className={`w-4 h-4 ${wishlist.includes(product.id) ? 'fill-sale text-sale' : ''}`} />
                            </button>
                            )}
                            {/* The real discount of this product, on the ribbon of the logo */}
                            {Number(product.compareAtPrice) > product.price && (
                              <span className="ribbon absolute -left-[3px] bottom-3 pointer-events-none">-{Math.round((1 - product.price / Number(product.compareAtPrice)) * 100)}%</span>
                            )}
                          </div>
                          <div className="p-2.5 lg:p-4">
                            <div className="hidden lg:block text-2xs text-mute mb-1 truncate">
                              {product.category} · {product.sku}
                            </div>
                            {/* h2: the products are the sections of the category page (its title is the h1) */}
                            <h2 className="text-[14px] lg:text-[16px] font-semibold text-ink group-hover:text-brand cursor-pointer line-clamp-2 leading-tight min-h-[2.5em]">
                              <a href={productPath(product.id)} onClick={spaClick(() => handleSelectProduct(product))}>
                                {product.name}
                              </a>
                            </h2>
                            <ProductTypeBadge type={product.productType} className="mt-1" />
                            <ProductRatingBadge rating={product.rating} reviewCount={product.reviewCount} size={9} className="mt-1 !text-3xs lg:!text-2xs" />
                            <span className="hidden lg:inline">
                              <ShipsBadge product={product} className="mt-1 ml-1" />
                            </span>
                            <p className="hidden lg:[display:-webkit-box] text-2xs text-soft mt-1.5 line-clamp-2 leading-4 min-h-8">
                              {product.shortDescription}
                            </p>
                            {product.sellerId && product.sellerName && (
                              <a
                                href={shopPath(product.sellerId)}
                                onClick={spaClick(() => openShop(product.sellerId!))}
                                title={`${product.sellerName} · visit store`}
                                className="hidden lg:flex items-center gap-1 mt-1.5 text-2xs font-semibold text-brand hover:underline cursor-pointer max-w-full"
                              >
                                <Store className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span className="truncate">{product.sellerName}</span>
                                <span className="sr-only">· visit store</span>
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="px-2.5 pb-2.5 lg:px-4 lg:pb-4 flex flex-col gap-2.5">
                          <div className="font-mono tabular-nums min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-1.5 lg:gap-x-2">
                              <span className="text-[18px] lg:text-[21px] leading-none font-bold text-ink whitespace-nowrap">{formatMoney(product.price)}</span>
                              {Number(product.compareAtPrice) > product.price && (
                                <span className="text-2xs lg:text-xs text-mute line-through">{formatMoney(Number(product.compareAtPrice))}</span>
                              )}
                            </div>
                            <span className="hidden lg:block">
                              <LocalPrice pkr={product.price} />
                            </span>
                          </div>
                          <button
                            onClick={() => addToCart(product, 1)}
                            className="w-full h-9 rounded-btn bg-brand-tint text-brand-2 text-xs font-bold hover:bg-brand hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                          >
                            {product.downloadPending || product.shopBackOn ? (
                              soldOutText(product, 'Coming soon')
                            ) : (
                              <>
                                <span className="lg:hidden">Add</span>
                                <span className="hidden lg:inline">Add to Bag</span>
                              </>
                            )}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                  <div className="flex flex-col items-center gap-2 pt-8 text-xs text-soft">
                    {visibleCatalogProducts.length < filteredProducts.length && (
                      <button
                        type="button"
                        onClick={() => setCatalogVisibleCount((n) => n + CATALOG_STEP)}
                        className="px-7 py-3 rounded-btn bg-brand text-white text-sm font-bold cursor-pointer hover:bg-brand-2"
                      >
                        Show more products
                      </button>
                    )}
                  </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ======================== FESTIVAL CAMPAIGN PAGE ======================== */}
        {subView === 'CAMPAIGN' && (
          openCampaign ? (
            <CampaignPage
              campaign={openCampaign}
              products={campaignProducts(openCampaign, products)}
              onSelect={handleSelectProduct}
              onAdd={(p) => addToCart(p, 1)}
              onBack={() => {
                setOpenCampaign(null);
                setSubView('HOME');
                window.history.pushState({ inSite: true, y: 0 }, '', '/');
              }}
              Image={({ src, alt }) => <ProductImage src={src} alt={alt} className="w-full h-full object-cover" />}
            />
          ) : (
            <div className="max-w-xl mx-auto px-4 sm:px-6 py-14">
              <EmptyBox icon={<Tag />} title="This offer has ended or is still loading" text="Look through all products, or see the offers that run now on the home page." action={{ label: 'See all products', onClick: () => openType('ALL') }} />
            </div>
          )
        )}

        {/* ======================== SELLER SHOP PAGE ======================== */}
        {subView === 'SHOP' && shopSellerId && (
          <Suspense fallback={<div className="min-h-screen" />}>
          <SellerShopPage
            sellerId={shopSellerId}
            products={products}
            onSelectProduct={handleSelectProduct}
            onAddToCart={(p) => addToCart(p, 1)}
            onBack={() => {
              if (selectedProduct) setSubView('PRODUCT_DETAIL');
              else setSubView('HOME');
              window.history.pushState({ inSite: true, y: 0 }, '', '/');
            }}
            showToast={showToast}
          />
          </Suspense>
        )}

        {/* ======================== 3. PRODUCT DETAIL VIEW (PDP) ======================== */}
        {subView === 'PRODUCT_DETAIL' && selectedProduct && (
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-10 sm:space-y-14">
            <div>
              <a
                href={categoryPath(selectedProduct.category)}
                onClick={spaClick(() => {
                  // Back to the list the product was opened from, at the same scroll position
                  if (window.history.state?.inSite) window.history.back();
                  else {
                    setActiveCategory(selectedProduct.category);
                    setSubView('CATALOG');
                  }
                })}
                className="text-xs text-soft hover:text-ink mb-6 inline-flex items-center gap-2 cursor-pointer"
              >
                <span>← Back to {selectedProduct.category}</span>
              </a>

              {/* Contiguous Purchase Module: Sticky Gallery Left + Purchase Module Right */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                <div className="lg:col-span-7 lg:sticky lg:top-32 space-y-4">
                  <ProductGallery
                    images={selectedProduct.images}
                    primaryImage={selectedProduct.primaryImage}
                    videoUrl={selectedProduct.videoUrl}
                    videoAi={selectedProduct.videoAi}
                    alt={selectedProduct.name}
                    overlay={
                      shareOff ? undefined : <ShareProductButton
                        variant="icon"
                        align="left"
                        productId={selectedProduct.id}
                        productName={selectedProduct.name}
                        price={selectedProduct.price}
                        cod={codForProduct(selectedProduct, selectedProduct.price, settings)}
                        showToast={showToast}
                      />
                    }
                    fallback={
                      <ProductImage
                        src={selectedProduct.primaryImage}
                        alt={selectedProduct.name}
                        category={selectedProduct.category}
                        eager
                        sizes="(min-width: 1024px) 50vw, 100vw"
                        widths={[480, 800, 1200]}
                        className="w-full h-full object-contain"
                      />
                    }
                  />
                </div>

                {/* Right Contiguous Purchase Module */}
                <div className="lg:col-span-5 rounded-card bg-white border border-line shadow-card p-5 sm:p-7 space-y-5">
                  <div className="flex items-center gap-2 text-xs text-mute">
                    <span className="text-ink font-semibold">
                      {selectedProduct.info?.brandType === 'NONE' ? NO_BRAND_LABEL : selectedProduct.brand}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedProduct.category}</span>
                  </div>
                  <ProductRatingBadge
                    rating={selectedProduct.rating}
                    reviewCount={selectedProduct.reviewCount}
                    size={16}
                    className="!text-xs !mt-2"
                  />

                  <h1 className="text-[22px] sm:text-[28px] leading-[1.25] font-display font-bold text-ink">
                    {selectedProduct.name}
                  </h1>
                  <ProductTypeBadge type={selectedProduct.productType} />
                  {typeInfo(detailType).ships && <ShipsBadge product={selectedProduct} detailed className="!text-2xs" />}

                  <div className="space-y-1 font-mono tabular-nums">
                    <div className="flex items-baseline gap-3">
                      <span className="text-[38px] leading-none font-bold text-ink">
                        {formatMoney(detailPrice)}
                      </span>
                      {/* A Number() check: compareAtPrice 0 would otherwise print a stray "0" */}
                      {Number(selectedProduct.compareAtPrice) > detailPrice && (
                        <span className="text-lg text-mute line-through">
                          {formatMoney(Number(selectedProduct.compareAtPrice))}
                        </span>
                      )}
                    </div>
                    <LocalPrice pkr={detailPrice} className="!text-sm" />
                    {detailType === 'RENTAL' && <div className="text-2xs text-soft font-sans">per day</div>}
                    {detailType === 'SUBSCRIPTION' && (
                      <div className="text-2xs text-soft font-sans">
                        per {selectedProduct.typeDetails?.billingPeriod === 'YEARLY' ? 'year' : 'month'}
                      </div>
                    )}
                  </div>

                  {/* Summary next to the price: at most 4 lines on every product; the full text is in "Description" below */}
                  <p className="text-sm text-soft leading-relaxed line-clamp-4" title={selectedProduct.shortDescription || selectedProduct.description}>
                    {selectedProduct.shortDescription || selectedProduct.description}
                  </p>

                  {/* What kind of product this is and what the customer must choose for it */}
                  <ProductTypePanel
                    product={selectedProduct}
                    basePrice={detailPrice}
                    qty={detailQty}
                    options={detailOptions}
                    onChange={setDetailOptions}
                  />

                  {detailHasVariants && (
                    <div className="space-y-2">
                      <div className="text-xs text-soft">
                        {selectedProduct.variantTitle || 'Option'}:{' '}
                        <strong className="text-ink">{detailVariant?.name || 'choose one'}</strong>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selectedProduct.variants!.map((v) => (
                          <button
                            key={v.id || v.name}
                            type="button"
                            disabled={v.stock <= 0}
                            onClick={() => {
                              setSelectedVariant(v.name);
                              setDetailQty(1);
                            }}
                            className={`px-3.5 py-2.5 rounded-btn border text-xs font-semibold cursor-pointer disabled:opacity-35 disabled:line-through disabled:cursor-not-allowed ${
                              detailVariant?.name === v.name
                                ? 'border-brand bg-brand-tint text-brand-2 ring-1 ring-brand'
                                : 'border-line-2 bg-white text-ink hover:border-brand'
                            }`}
                          >
                            {v.name}
                            {typeof v.price === 'number' && v.price !== selectedProduct.price ? ` · ${formatMoney(v.price)}` : ''}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Quantity + Primary Buy Actions */}
                  <div className="space-y-3 pt-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-soft">Availability</span>
                      <span className="font-mono tabular-nums font-medium text-ink">
                        {selectedProduct.shopBackOn
                          ? 'The shop is on a break'
                          : detailStock <= 0
                          ? 'Out of Stock'
                          : !typeInfo(detailType).countsStock
                          ? 'Available'
                          : `${detailStock} pieces ready for dispatch`}
                      </span>
                    </div>

                    {selectedProduct.shopBackOn && (
                      <div role="status" data-shop-break className="p-3 rounded-btn bg-amber-50 border border-amber-300 text-xs text-amber-950">
                        <strong>{selectedProduct.sellerName || 'This shop'} is on a break and opens again on {dayText(selectedProduct.shopBackOn)}.</strong> You can order this product then.
                      </div>
                    )}
                    {selectedProduct.stock <= 0 && (
                      <BackInStockForm productId={selectedProduct.id} defaultEmail={firebaseUser?.email || ''} shopBackOn={selectedProduct.shopBackOn} />
                    )}

                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                      <div className="flex items-center rounded-btn border border-line-2 bg-white overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setDetailQty((q) => Math.max(detailMinQty, q - 1))}
                          aria-label="One less"
                          className="p-3 text-ink hover:bg-black/5 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-4 text-xs font-mono tabular-nums font-semibold">
                          {detailQty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDetailQty((q) => Math.min(detailStock || 1, q + 1))
                          }
                          aria-label="One more"
                          className="p-3 text-ink hover:bg-black/5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          addToCart(selectedProduct, detailQty, selectedVariant, detailOptions)
                        }
                        disabled={detailStock <= 0 || !!selectedProduct.downloadPending}
                        className="order-last sm:order-none basis-full sm:basis-0 grow py-3.5 px-4 rounded-btn bg-brand text-white text-sm font-bold hover:bg-brand-2 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        {selectedProduct.downloadPending ? 'Coming soon: download being added' : soldOutText(selectedProduct, 'Add to Shopping Bag')}
                      </button>

                      {!wishlistOff && (
                      <button
                        type="button"
                        onClick={() => toggleWishlist(selectedProduct.id)}
                        className="p-3.5 rounded-btn border border-line-2 text-ink hover:text-sale hover:border-sale/40 cursor-pointer"
                        aria-label="Save to Wishlist"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            wishlist.includes(selectedProduct.id) ? 'fill-current' : ''
                          }`}
                        />
                      </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        // Services and custom prints need the customer's details first
                        if ((detailType === 'SERVICE' || detailType === 'CUSTOM') && !(detailOptions.note || '').trim()) {
                          addToCart(selectedProduct, detailQty, selectedVariant, detailOptions);
                          return;
                        }
                        // Checkout opens only when the product really went into the bag (not when it is
                        // out of stock, an option is missing or the download is not ready)
                        if (!addToCart(selectedProduct, detailQty, selectedVariant, detailOptions)) return;
                        setConfirmedOrderNumber(null);
                        setCheckoutStep(0);
                        setSubView('CHECKOUT');
                      }}
                      disabled={!!selectedProduct.downloadPending || !!selectedProduct.shopBackOn || storeClosed}
                      className="w-full py-3.5 rounded-btn bg-ink text-white text-sm font-bold hover:bg-ink-2 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                    >
                      {storeClosed ? ORDERS_CLOSED : 'Buy Now'}
                    </button>
                  </div>

                  {/* Delivery & returns (keep these promises true for the store) */}
                  <div className="pt-4 border-t border-line space-y-2 text-xs text-soft">
                    <div className="flex items-center gap-2.5">
                      <Truck className="w-4 h-4 text-brand shrink-0" />
                      <span>
                        {!typeInfo(detailType).ships
                          ? detailType === 'SERVICE'
                            ? 'No delivery charge: the seller does the work and sends it to you.'
                            : detailType === 'SUBSCRIPTION'
                            ? 'No delivery charge: the seller gives you access after your payment.'
                            : 'No delivery charge: you download it after your payment is confirmed.'
                          : settings.deliveryPromiseText ||
                            `Delivery across Pakistan by courier, usually in 3–6 working days.${codForProduct(selectedProduct, detailPrice, settings) ? ' Cash on Delivery available.' : ''}`}
                      </span>
                    </div>
                    {typeInfo(detailType).cod && codOver(detailPrice, settings) && (
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-brand shrink-0" />
                        <span>Paid in advance by bank transfer, Raast or NayaPay. Cash on Delivery is for products up to {codRs(codMaxOf(settings))}.</span>
                      </div>
                    )}
                    <div className="flex items-center gap-2.5">
                      <RotateCcw className="w-4 h-4 text-brand shrink-0" />
                      <a href="/refund-policy" onClick={spaClick(() => { setSubView('REFUND_POLICY'); window.history.pushState({ inSite: true, y: 0 }, '', '/refund-policy'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="inline-block underline hover:text-ink cursor-pointer text-left">
                        {detailType === 'DIGITAL' || detailType === 'SOFTWARE'
                          ? 'Wrong or broken file? A working one or a full refund, as per our policy'
                          : 'Returns & refunds as per our policy'}
                      </a>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <MessageCircle className="w-4 h-4 text-brand shrink-0" />
                      <span>
                        Questions? WhatsApp {settings.helplineWhatsAppFormatted || settings.helplineWhatsApp || 'our support team'}
                      </span>
                    </div>
                  </div>

                  {/* Who sells it */}
                  <div className="pt-5 border-t border-line space-y-4">
                  <div className="text-xs text-soft flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>
                      {typeInfo(detailType).ships ? 'Sold & shipped by' : 'Sold by'}{' '}
                      <strong className="text-ink">{selectedProduct.sellerName || settings.storeName || 'My Store'}</strong>
                    </span>
                    {selectedProduct.sellerId && (
                      <button
                        type="button"
                        onClick={() => openShop(selectedProduct.sellerId!)}
                        className="px-3 py-1 rounded-full border border-brand text-brand font-bold hover:bg-brand hover:text-white transition-colors cursor-pointer"
                      >
                        Visit store →
                      </button>
                    )}
                    {selectedProduct.sellerId && (
                      <FollowStoreButton
                        sellerId={selectedProduct.sellerId}
                        shopName={selectedProduct.sellerName || 'this shop'}
                        size="sm"
                        showToast={showToast}
                      />
                    )}
                  </div>
                  {selectedProduct.sellerId && <PdpSellerRating sellerId={selectedProduct.sellerId} />}
                  {!likesOff && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-soft">
                    <span>Do you like this product?</span>
                    <ProductReactions
                      productId={selectedProduct.id}
                      likes={selectedProduct.likes}
                      dislikes={selectedProduct.dislikes}
                      showToast={showToast}
                    />
                  </div>
                  )}
                  {/* Unique product code (and barcode when the seller added one) */}
                  <div className="text-2xs text-soft font-mono">
                    Product code: <span className="text-ink font-semibold select-all">{selectedProduct.sku}</span>
                    {selectedProduct.info?.barcode && (
                      <>
                        {' '}· Barcode: <span className="text-ink select-all">{selectedProduct.info.barcode}</span>
                      </>
                    )}
                  </div>
                  </div>
                </div>
              </div>
            </div>

            {/* The shop's bundles with this product: all parts at one price */}
            <BundleOffers
              product={selectedProduct}
              products={products}
              bundles={bundles}
              onSelect={handleSelectProduct}
              onAdd={(p, qty, variant) => addToCart(p, qty, variant)}
              onAdded={() => setCartDrawerOpen(true)}
            />

            {/* Description and verified-buyer reviews */}
            <ProductInfoTabs
              productId={selectedProduct.id}
              description={selectedProduct.description}
              shortDescription={selectedProduct.shortDescription}
              details={[
                { label: 'Product code (SKU)', value: selectedProduct.sku },
                { label: 'Barcode / EAN', value: selectedProduct.info?.barcode },
                {
                  label: 'Brand',
                  value: selectedProduct.info?.brandType === 'NONE' ? `${NO_BRAND_LABEL} (generic)` : selectedProduct.brand,
                },
                { label: 'Model number', value: selectedProduct.info?.modelNumber },
                { label: 'Material', value: selectedProduct.info?.material },
                { label: 'Dimensions', value: statedSize(selectedProduct.dimensions) },
                { label: 'Weight with packing', value: statedWeight(selectedProduct.weightKg) },
                { label: 'Country of origin', value: selectedProduct.info?.countryOfOrigin },
                { label: 'Warranty', value: selectedProduct.info?.warranty },
              ].filter((d) => d.value)}
              info={selectedProduct.info}
              productName={selectedProduct.name}
              reviewCount={selectedProduct.reviewCount}
              legacyReviews={reviews.filter((r) => r.productId === selectedProduct.id && r.status === 'APPROVED') as any}
            />

            {/* Frequently bought together (real checkouts; same category until there are enough) */}
            <BoughtTogether
              product={selectedProduct}
              products={products}
              onSelect={handleSelectProduct}
              onAdd={(p) => addToCart(p, 1)}
            />

            {/* Recently viewed on this device */}
            {!recentOff && recentlyViewed.ids.some((id) => id !== selectedProduct.id) && (
              <div className="pt-10 border-t border-line">
                <RecentlyViewedStrip ids={recentlyViewed.ids} products={products} onSelect={handleSelectProduct} excludeId={selectedProduct.id} />
              </div>
            )}
          </div>
        )}

        {/* ======================== 4. MULTI-STEP CHECKOUT VIEW ======================== */}
        {subView === 'CHECKOUT' && storeClosed && checkoutStep !== 3 && <CheckoutClosed onBack={() => setSubView('HOME')} />}
        {subView === 'CHECKOUT' && !(storeClosed && checkoutStep !== 3) && (
          <div data-clarity-mask="true" className="max-w-[1120px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
            {checkoutStep === 3 && doneSummary ? (() => {
              const s = doneSummary;
              const confirmedOrder = orders.find((o) => o.orderNumber === s.orderNumbers[0]);
              const isCod = s.paymentMethod === 'COD';
              const isPaid = confirmedOrder?.paymentStatus === 'PAID';
              const many = s.orderNumbers.length > 1;
              const payLine = s.quote
                ? 'We are working out the delivery cost. You will see the quote on your order page.'
                : isPaid
                ? 'Your payment has been received.'
                : isCod
                ? `Pay ${formatMoney(s.total)} in cash when the parcel arrives.`
                : 'We are checking your payment. You will get an e-mail as soon as it is confirmed.';
              return (
                <div className="max-w-xl mx-auto space-y-5">
                  {/* The one thing the customer needs to know: it worked */}
                  <div className="bg-white border border-line rounded-2xl p-6 sm:p-8 text-center space-y-3">
                    <div className="w-16 h-16 mx-auto rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                      <Check className="w-9 h-9" strokeWidth={3} />
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink">Your order has been placed!</h1>
                    <p className="text-sm text-soft">Thank you for shopping with {settings.storeName || 'us'}.</p>
                    <div className="inline-flex flex-wrap justify-center gap-2 pt-1">
                      {s.orderNumbers.map((n) => (
                        <span key={n} className="px-3 py-1.5 rounded-full bg-mist font-mono text-sm font-bold text-ink">
                          {n}
                        </span>
                      ))}
                    </div>
                    {many && <p className="text-xs text-soft">Your items come from {s.orderNumbers.length} sellers, so they arrive in {s.orderNumbers.length} parcels.</p>}
                    <p className="text-sm font-medium text-ink">{payLine}</p>
                    {s.email && <p className="text-xs text-soft">A confirmation e-mail has been sent to <strong className="text-ink">{s.email}</strong>.</p>}
                  </div>

                  {/* Order summary */}
                  <div className="bg-white border border-line rounded-2xl p-5 space-y-4">
                    <h2 className="text-base font-bold text-ink">Order summary</h2>
                    <div className="divide-y divide-black/[0.06]">
                      {s.items.map((it, i) => (
                        <div key={i} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-14 h-14 rounded-xl border border-line bg-mist shrink-0 overflow-hidden">
                              <ProductImage src={it.image} alt={it.name} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-ink truncate">{it.name}</div>
                              <div className="text-2xs text-mute">
                                {it.variantLabel ? `${it.variantLabel} · ` : ''}Qty {it.quantity}
                              </div>
                            </div>
                          </div>
                          <div className="text-xs font-mono tabular-nums font-semibold whitespace-nowrap shrink-0">{formatMoney(it.price * it.quantity)}</div>
                        </div>
                      ))}
                    </div>
                    <div className="pt-3 border-t border-line space-y-1.5 text-xs">
                      <div className="flex justify-between text-soft">
                        <span>Subtotal</span>
                        <span className="font-mono tabular-nums">{formatMoney(s.subtotal)}</span>
                      </div>
                      {s.discount > 0 && (
                        <div className="flex justify-between text-brand">
                          <span>Discount</span>
                          <span className="font-mono tabular-nums">-{formatMoney(s.discount)}</span>
                        </div>
                      )}
                      {!s.digital && (
                        <div className="flex justify-between text-soft">
                          <span>Delivery</span>
                          <span className="font-mono tabular-nums">{s.quote ? 'Quote coming' : s.shipping > 0 ? formatMoney(s.shipping) : 'Free'}</span>
                        </div>
                      )}
                      {s.tax > 0 && (
                        <div className="flex justify-between text-soft">
                          <span>Tax</span>
                          <span className="font-mono tabular-nums">{formatMoney(s.tax)}</span>
                        </div>
                      )}
                      {(s.changed || 0) > 0 && (
                        <div className="flex justify-between text-soft">
                          <span>Price or delivery change</span>
                          <span className="font-mono tabular-nums">{formatMoney(s.changed!)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-base font-semibold text-ink pt-2 border-t border-line">
                        <span>Total</span>
                        <span className="font-mono tabular-nums">{formatMoney(s.total)}</span>
                      </div>
                      <div className="flex justify-between text-soft pt-1">
                        <span>Payment</span>
                        <span>{isCod ? 'Cash on Delivery' : isPaid ? 'Paid' : 'Advance payment'}</span>
                      </div>
                    </div>
                    {s.address && (
                      <div className="pt-3 border-t border-line text-xs">
                        <div className="text-mute mb-0.5">Delivery to</div>
                        <div className="text-ink leading-relaxed">{s.address}</div>
                      </div>
                    )}
                  </div>

                  {/* Next: follow the order, or keep shopping */}
                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={() => openOrderTracking(s.orderNumbers[0])}
                      className="flex-1 px-6 py-3.5 bg-brand text-white text-sm font-semibold rounded-xl cursor-pointer hover:bg-brand-2 flex items-center justify-center gap-2"
                    >
                      <Package className="w-4 h-4" /> Track my order
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        window.history.replaceState({ inSite: true, y: 0 }, '', '/');
                        setCheckoutStep(0);
                        setSubView('HOME');
                        window.scrollTo(0, 0);
                      }}
                      className="flex-1 px-6 py-3.5 border border-line-2 text-sm font-semibold rounded-xl cursor-pointer hover:border-ink flex items-center justify-center gap-2"
                    >
                      <ShoppingBag className="w-4 h-4" /> Continue shopping
                    </button>
                  </div>
                </div>
              );
            })() : (
              <div className={`grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start ${checkoutStep === 0 ? 'max-w-2xl mx-auto !gap-5' : ''}`}>
                {checkoutStep === 0 && (
                  <div className="lg:col-span-12 min-w-0">
                    <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink">Checkout</h1>
                    <p className="text-xs text-soft mt-0.5">
                      {digitalCart ? 'Look over your order. Next: your details and how to pay.' : 'Look over your order. Next: your address and how to pay.'}
                    </p>
                  </div>
                )}
                <form onSubmit={handleCheckoutSubmit} className={`lg:col-span-7 space-y-8 ${checkoutStep === 0 ? 'hidden' : ''}`}>
                  <div className="border-b border-line pb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink">
                        Checkout
                      </h1>
                      <p className="text-xs text-soft mt-0.5">
                        {digitalCart ? 'Two short steps: your details, then how to pay.' : 'Two short steps: your address, then how to pay.'}
                      </p>
                    </div>
                    <span
                      className="px-3 py-1 text-xs font-semibold rounded-full border border-line-2 bg-white text-soft"
                    >
                      {`Step ${checkoutStep === 2 ? 2 : 1} of 2`}
                    </span>
                  </div>

                  {/* Multi-Step Checkout Progress Stepper */}
                  <div className="bg-white border border-line px-3 py-3.5 sm:px-5 rounded-card">
                    <div className="flex items-start sm:items-center justify-between">
                      {/* Step 1 Indicator */}
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutStep(1);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`flex flex-col sm:flex-row items-center gap-1 sm:gap-2 text-2xs sm:text-xs font-semibold cursor-pointer ${
                          checkoutStep === 1 ? 'text-ink' : 'text-emerald-700 hover:text-emerald-800'
                        }`}
                      >
                        <div
                          className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center font-bold text-2xs ${
                            checkoutStep === 1
                              ? 'bg-brand text-white ring-4 ring-brand/15'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {checkoutStep > 1 ? <Check className="w-3.5 h-3.5" /> : '1'}
                        </div>
                        <div className="text-center sm:text-left leading-tight">
                          <span className="hidden sm:block text-3xs text-mute">Step 1</span>
                          <span className="font-bold">{digitalCart ? 'Your details' : 'Address & Delivery'}</span>
                        </div>
                      </button>

                      <div className={`flex-1 h-0.5 mt-3 sm:mt-0 mx-1.5 sm:mx-4 ${checkoutStep >= 2 ? 'bg-emerald-600' : 'bg-black/15'}`} />

                      {/* Step 2 Indicator */}
                      <button
                        type="button"
                        disabled={!addressOk}
                        onClick={() => {
                          if (addressOk) {
                            setCheckoutStep(2);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }
                        }}
                        className={`flex flex-col sm:flex-row items-center gap-1 sm:gap-2 text-2xs sm:text-xs font-semibold ${
                          checkoutStep === 2
                            ? 'text-ink'
                            : checkoutStep > 2
                            ? 'text-emerald-700'
                            : 'text-soft'
                        } ${addressOk ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                      >
                        <div
                          className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center font-bold text-2xs ${
                            checkoutStep === 2
                              ? 'bg-brand text-white ring-4 ring-brand/15'
                              : checkoutStep > 2
                              ? 'bg-emerald-600 text-white'
                              : 'bg-black/10 text-mute'
                          }`}
                        >
                          {checkoutStep > 2 ? <Check className="w-3.5 h-3.5" /> : '2'}
                        </div>
                        <div className="text-center sm:text-left leading-tight">
                          <span className="hidden sm:block text-3xs text-mute">Step 2</span>
                          <span className="font-bold">Payment Method</span>
                        </div>
                      </button>

                      <div className={`flex-1 h-0.5 mt-3 sm:mt-0 mx-1.5 sm:mx-4 ${checkoutStep === 3 ? 'bg-emerald-600' : 'bg-black/15'}`} />

                      {/* Step 3 Indicator */}
                      <div className={`flex flex-col sm:flex-row items-center gap-1 sm:gap-2 text-2xs sm:text-xs font-semibold ${checkoutStep === 3 ? 'text-emerald-700' : 'text-soft'}`}>
                        <div className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center font-bold text-2xs ${
                          checkoutStep === 3 ? 'bg-emerald-600 text-white ring-2 ring-emerald-600/20' : 'bg-black/10 text-mute'
                        }`}>
                          3
                        </div>
                        <div className="text-center sm:text-left leading-tight">
                          <span className="hidden sm:block text-3xs text-mute">Step 3</span>
                          <span className="font-bold">Confirmation</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Phones: the order in one line (on wide screens the whole summary stands next to the form) */}
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutStep(0);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="lg:hidden !mt-3 w-full flex items-center justify-between gap-3 px-4 py-3 rounded-card bg-white border border-line text-left cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <ShoppingBag className="w-4 h-4 shrink-0 text-brand" />
                      <span className="text-xs text-soft">
                        {cartCount} {cartCount === 1 ? 'item' : 'items'} · <span className="font-semibold text-brand underline underline-offset-2">see the order</span>
                      </span>
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-lg leading-none font-bold text-ink">{formatMoney(grandTotal)}</span>
                  </button>

                  {checkoutErrorBanner && (
                    <div
                      id="checkout-friendly-error"
                      className="p-4 sm:p-5 bg-amber-50 border-2 border-amber-400 rounded text-ink text-xs leading-relaxed shadow-sm flex items-start gap-3.5"
                    >
                      <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1.5 flex-1">
                        <div className="font-bold text-amber-950 flex items-center justify-between">
                          <span className="text-sm">Please look at this first</span>
                          <button
                            type="button"
                            onClick={() => setCheckoutErrorBanner(null)}
                            className="text-amber-800 hover:text-amber-950 text-2xs font-semibold cursor-pointer underline"
                          >
                            Dismiss
                          </button>
                        </div>
                        <p className="text-amber-900 text-xs leading-relaxed">{checkoutErrorBanner}</p>
                        <div className="pt-1.5 flex flex-wrap items-center gap-3 text-2xs border-t border-amber-200">
                          <span className="text-amber-800 font-medium">Need instant assistance?</span>
                          <a
                            href={cleanWa ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(`Assalam-o-Alaikum! I need help completing my order on ${settings.storeName || 'your store'}: "${checkoutErrorBanner}"`)}` : undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Chat with Support on WhatsApp
                          </a>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ================= STEP 1: ADDRESS CONFIRMATION ================= */}
                  {checkoutStep === 1 && (
                    <div className="space-y-6">
                      {/* Client Identity & Real-Time Verified Country / State / City / Address */}
                      <div className="bg-white border border-line p-4 sm:p-6 space-y-5 rounded-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                      <h2 className="text-base font-bold text-ink">
                        {digitalCart ? '1. Your details (no parcel: nothing to deliver to an address)' : '1. Your details and delivery address'}
                      </h2>
                      <span
                        className={`text-2xs font-semibold ${missingDetails.length === 0 ? 'text-emerald-700' : 'text-mute'}`}
                      >
                        {missingDetails.length === 0 ? (digitalCart ? '✓ Details complete' : '✓ Address complete') : 'Takes about a minute'}
                      </span>
                    </div>

                    {/* Saved addresses (My Account): one tap fills the form below */}
                    {!digitalCart && addressBook && addressBook.addresses.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-ink">Deliver to one of your saved addresses</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {addressBook.addresses.map((a) => {
                            const on = a.id === chosenAddressId;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => chooseSavedAddress(a)}
                                className={`text-left p-3 rounded-xl border cursor-pointer transition-colors ${
                                  on ? 'border-brand bg-emerald-50 ring-1 ring-brand' : 'border-line-2 bg-white hover:border-black/40'
                                }`}
                              >
                                <span className="flex items-center gap-2 text-xs font-bold text-ink">
                                  <span className={`w-3.5 h-3.5 rounded-full border-2 ${on ? 'border-brand bg-brand' : 'border-black/30'}`} />
                                  {a.label} · {a.name}
                                </span>
                                <span className="block mt-1 text-2xs text-soft line-clamp-2">
                                  {[a.line1, a.area, a.city].filter(Boolean).join(', ')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setChosenAddressId('new');
                            setStreetAddress('');
                            setAddressLine2('');
                            setPostalCode('');
                            setLeftFields({});
                            setAskedToContinue(false);
                          }}
                          className="text-xs font-semibold underline text-ink cursor-pointer"
                        >
                          + Deliver to a new address (it is saved to your account after the order)
                        </button>
                      </div>
                    )}

                    {/* Quick Jurisdiction Switcher: Pakistan National vs International Worldwide */}
                    {!digitalCart && (
                    <div className="space-y-3 p-3.5 bg-mist border border-line rounded-btn">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleSelectCountryByIso('PK')}
                          className={`py-2.5 px-3 text-xs font-semibold border text-left cursor-pointer transition-colors rounded-btn ${
                            isNationalPakistan
                              ? 'bg-brand text-white border-brand'
                              : 'bg-white text-soft border-line-2'
                          }`}
                        >
                          <span className="block">🇵🇰 Pakistan (National Delivery)</span>
                          <span className="block text-3xs font-mono opacity-80 mt-0.5">
                            All Pakistani Provinces & Cities · Advance + Cash on Delivery (COD)
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleSelectCountryByIso(isNationalPakistan ? 'GB' : countryIso)
                          }
                          className={`py-2.5 px-3 text-xs font-semibold border text-left cursor-pointer transition-colors rounded-btn ${
                            !isNationalPakistan
                              ? 'bg-brand text-white border-brand'
                              : 'bg-white text-soft border-line-2'
                          }`}
                        >
                          <span className="block">
                            🌍 International Worldwide ({ALL_WORLD_COUNTRIES.length} Countries & Territories)
                          </span>
                          <span className="block text-3xs font-mono opacity-80 mt-0.5">
                            Every Country, State & City in the World · 100% Advance Payment Only
                          </span>
                        </button>
                      </div>
                    </div>
                    )}

                    {/* Interactive Google Maps Live Address Auto-Detection */}
                    {!digitalCart && !finderOff && (
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 border border-line-2 bg-white rounded-card">
                      <div className="min-w-0">
                        <span id="auto-detect-location-label" className="block text-xs font-semibold text-ink">
                          Auto-detect my location
                        </span>
                        <span className="block text-2xs text-soft">
                          {autoDetectLocation
                            ? 'ON: map / GPS address bhar dega.'
                            : 'OFF: neeche koi bhi address khud likhein.'}
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoDetectLocation}
                        aria-labelledby="auto-detect-location-label"
                        onClick={toggleAutoDetectLocation}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          autoDetectLocation ? 'bg-ink' : 'bg-black/20'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            autoDetectLocation ? 'translate-x-5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                    )}
                    {!digitalCart && !finderOff && autoDetectLocation && (
                    <Suspense fallback={<div className="h-12 border border-line bg-black/[0.02]" />}>
                      <GoogleMapsAddressDetector
                        countryIso={countryIso}
                        currentStreetAddress={streetAddress}
                        onAddressDetected={handleAddressAutoDetected}
                      />
                    </Suspense>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="checkout-customer-name" className="block text-xs text-soft mb-1">
                          Full Name (poora naam) <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="checkout-customer-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          onBlur={() => leaveField('name', customerName)}
                          aria-invalid={nameLook === 'fix'}
                          placeholder="Enter your full name"
                          className={`w-full px-3.5 py-2.5 border text-xs ${fieldBorder(nameLook)}`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label htmlFor="checkout-email" className="text-xs text-soft">Email Address</label>
                          <FieldStatus look={emailLook === 'ok' && !emailProved ? 'quiet' : emailLook} ok="✓ Verified" quiet={emailLook === 'ok' ? 'Not verified yet' : ''} fix="Please check this e-mail" />
                        </div>
                        <input
                          id="checkout-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          onBlur={() => leaveField('email', customerEmail)}
                          aria-invalid={emailLook === 'fix'}
                          placeholder="name@example.com"
                          className={`w-full px-3.5 py-2.5 border text-xs ${fieldBorder(emailLook)}`}
                        />
                        {!emailProved && (
                          <CheckoutEmailVerify
                            email={customerEmail}
                            formatOk={addressVerification.emailValid}
                            onVerified={(em) => {
                              setVerifiedEmails((l) => (l.includes(em) ? l : [em, ...l]));
                              setCheckoutErrorBanner(null);
                              showToast('E-mail verified.');
                            }}
                          />
                        )}
                      </div>

                      {/* Complete 250+ World Countries Selector */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs text-soft">
                            Country ({ALL_WORLD_COUNTRIES.length} Countries)
                          </label>
                          <span className="text-3xs font-mono text-emerald-700">
                            ✓ {isNationalPakistan ? 'National (PK)' : `International (${countryIso})`}
                          </span>
                        </div>
                        <select
                          value={countryIso}
                          onChange={(e) => handleSelectCountryByIso(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-emerald-600/60 bg-white text-xs font-medium"
                        >
                          {ALL_WORLD_COUNTRIES.map((c) => (
                            <option key={c.isoCode} value={c.isoCode}>
                              {c.flag} {c.name} ({c.phonePrefix}) — {c.isNational ? 'Advance & COD' : 'Advance Only'}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* States / Provinces of the selected country (hidden where the country has no list) */}
                      {!digitalCart && (isNationalPakistan || hasStateList) && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs text-soft">
                            State / Province / Region{isNationalPakistan ? '' : ' (optional)'} ({availableStates.length} in {country})
                          </label>
                          <FieldStatus look={addressVerification.stateValid ? 'ok' : 'fix'} fix="Please choose" />
                        </div>
                        <select
                          value={stateIso}
                          onChange={(e) => {
                            const nextStateCode = e.target.value;
                            const stObj = availableStates.find((s) => s.isoCode === nextStateCode);
                            const nextStateName = stObj?.name || nextStateCode;
                            setStateIso(nextStateCode);
                            setStateProvince(nextStateName);
                            const nextCities = getCitiesForState(countryIso, nextStateCode);
                            if (nextCities.length > 0) {
                              handleDistrictChange(nextCities[0].name);
                            } else {
                              handleDistrictChange(nextStateName);
                            }
                          }}
                          className="w-full px-3.5 py-2.5 border border-emerald-600/60 bg-white text-xs font-medium"
                        >
                          {availableStates.map((st) => (
                            <option key={`${st.countryCode}-${st.isoCode}`} value={st.isoCode}>
                              {st.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      )}

                      {/* Outside Pakistan: the customer types the city (no district / tehsil lists) */}
                      {!digitalCart && !isNationalPakistan && (
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label htmlFor="checkout-city" className="text-xs text-soft">City / Town</label>
                            <FieldStatus look={cityLook} fix="Please enter your city" />
                          </div>
                          <input
                            id="checkout-city"
                            type="text"
                            required
                            autoComplete="address-level2"
                            value={intlCity}
                            onChange={(e) => setIntlCity(e.target.value)}
                            onBlur={() => leaveField('city', intlCity)}
                            aria-invalid={cityLook === 'fix'}
                            maxLength={80}
                            placeholder="e.g. Dubai, London, Toronto"
                            className={`w-full px-3.5 py-2.5 border text-xs ${fieldBorder(cityLook)}`}
                          />
                        </div>
                      )}

                      {/* Pakistan: District from the list (stands for the city) */}
                      {!digitalCart && isNationalPakistan && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs text-soft">
                            District ({availableDistricts.length} in {stateProvince})
                          </label>
                          <FieldStatus look={addressVerification.districtValid ? 'ok' : 'fix'} fix="Please choose" />
                        </div>
                        <select
                          value={district}
                          onChange={(e) => handleDistrictChange(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-emerald-600/60 bg-white text-xs font-medium"
                        >
                          {availableDistricts.slice(0, 600).map((dt, idx) => (
                            <option key={`${dt.name}-${idx}`} value={dt.name}>
                              {dt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      )}

                      {/* Pakistan: Tehsil / area */}
                      {!digitalCart && isNationalPakistan && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs text-soft">
                            Tehsil ({availableTehsils.length} in {district})
                          </label>
                          <FieldStatus look={addressVerification.tehsilValid ? 'ok' : 'fix'} fix="Please choose" />
                        </div>
                        {!isCustomTehsil ? (
                          <div className="space-y-1.5">
                            <select
                              value={tehsil}
                              onChange={(e) => {
                                if (e.target.value === '__OTHER_CUSTOM__') {
                                  setIsCustomTehsil(true);
                                  setCustomTehsil('');
                                } else {
                                  setTehsil(e.target.value);
                                }
                              }}
                              className="w-full px-3.5 py-2.5 border border-emerald-600/60 bg-white text-xs font-medium"
                            >
                              {availableTehsils.map((th, idx) => (
                                <option key={`${th}-${idx}`} value={th}>
                                  {th}
                                </option>
                              ))}
                              <option value="__OTHER_CUSTOM__">
                                ➕ Other / Custom Tehsil...
                              </option>
                            </select>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="relative">
                              <input
                                type="text"
                                required
                                value={customTehsil}
                                onChange={(e) => setCustomTehsil(e.target.value)}
                                placeholder={`Enter Tehsil for ${district}`}
                                className="w-full px-3.5 py-2.5 border border-emerald-600/60 bg-white text-xs font-medium pr-16"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setIsCustomTehsil(false);
                                  setTehsil(availableTehsils[0] || 'Center');
                                }}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-3xs text-emerald-800 underline hover:text-emerald-950 cursor-pointer"
                              >
                                List
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      )}

                      {/* Postal / ZIP code: format of the selected country; hidden where none is used */}
                      {!digitalCart && postalRule.used && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label htmlFor="checkout-postal" className="text-xs text-soft">
                            {postalRule.label} ({selectedCountryRecord.isoCode}){postalRule.required ? '' : ' (optional)'}
                          </label>
                          <FieldStatus look={postalLook} />
                        </div>
                        <input
                          id="checkout-postal"
                          type="text"
                          required={postalRule.required}
                          autoComplete="postal-code"
                          value={postalCode}
                          onChange={(e) => setPostalCode(e.target.value)}
                          onBlur={() => leaveField('postal', postalCode)}
                          aria-invalid={postalLook === 'fix'}
                          aria-describedby="checkout-postal-hint"
                          placeholder={postalRule.example ? `e.g. ${postalRule.example}` : ''}
                          className={`w-full px-3.5 py-2.5 border text-xs font-mono ${fieldBorder(postalLook)}`}
                        />
                        <div className="flex flex-wrap items-center justify-between text-3xs mt-1 gap-1">
                          <FieldHint look={postalLook} id="checkout-postal-hint" hint={postalRule.required ? '' : 'You can leave this empty.'}>
                            {addressVerification.fieldMessages.postal}
                          </FieldHint>
                          {suggestedPakistanPostalCode && postalCode.trim() !== suggestedPakistanPostalCode && (
                            <button
                              type="button"
                              onClick={() => setPostalCode(suggestedPakistanPostalCode)}
                              className="text-emerald-800 font-semibold underline hover:text-emerald-950 cursor-pointer"
                            >
                              Auto-fill {effectiveTehsil || district} GPO ({suggestedPakistanPostalCode})
                            </button>
                          )}
                        </div>
                      </div>
                      )}

                      {/* Receiver Phone with Real-Time Country Dial Code Check */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label htmlFor="checkout-phone" className="text-xs text-soft">
                            {digitalCart ? 'Mobile number' : 'Mobile number for the courier'} ({selectedCountryRecord.phonePrefix})
                          </label>
                          <FieldStatus look={phoneLook} fix="Please check this number" />
                        </div>
                        <div className="flex">
                          {/* The country's dialling code; the customer types the local number (or +code number) */}
                          <span className="shrink-0 flex items-center px-3 py-2.5 rounded-l-btn border border-r-0 border-line-2 bg-mist text-xs font-mono font-semibold" title={country}>
                            {selectedCountryRecord.flag} +{phoneCallingCode}
                          </span>
                          <input
                            id="checkout-phone"
                            type="tel"
                            required
                            autoComplete="tel"
                            inputMode="tel"
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            onBlur={() => leaveField('phone', customerPhone)}
                            aria-invalid={phoneLook === 'fix'}
                            aria-describedby="checkout-phone-hint"
                            placeholder={isNationalPakistan ? '0300 1234567' : 'Local number, e.g. 50 123 4567'}
                            className={`w-full min-w-0 px-3.5 py-2.5 rounded-l-none border text-xs font-mono ${fieldBorder(phoneLook)}`}
                          />
                        </div>
                        <FieldHint look={phoneLook} id="checkout-phone-hint" hint={digitalCart ? '' : 'The courier calls this number before the delivery.'}>
                          {addressVerification.fieldMessages.phone}
                        </FieldHint>
                        <label className="mt-1.5 flex items-start gap-1.5 text-3xs text-soft cursor-pointer">
                          <input type="checkbox" checked={cartReminderConsent} onChange={(e) => setCartReminderConsent(e.target.checked)} className="mt-0.5" />
                          If I don't finish my order, you may send me one reminder by e-mail and on WhatsApp / SMS.
                        </label>
                      </div>

                      {/* Complete Street Address with Live Verification */}
                      {!digitalCart && (
                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between mb-1">
                          <label htmlFor="checkout-street" className="text-xs text-soft">
                            Address line 1: house / building number and street
                          </label>
                          <FieldStatus look={streetLook} fix="A little more, please" />
                        </div>
                        <input
                          id="checkout-street"
                          type="text"
                          required
                          autoComplete="address-line1"
                          value={streetAddress}
                          onChange={(e) => setStreetAddress(e.target.value)}
                          onBlur={() => leaveField('street', streetAddress)}
                          aria-invalid={streetLook === 'fix'}
                          aria-describedby="checkout-street-hint"
                          maxLength={200}
                          placeholder={isNationalPakistan ? 'House/Plot #, Street #, Sector/Phase' : 'e.g. Flat 402, Al Noor Building, Street 12'}
                          className={`w-full px-3.5 py-2.5 border text-xs ${fieldBorder(streetLook)}`}
                        />
                        <FieldHint look={streetLook} id="checkout-street-hint" hint="House or plot number, street and area, so that the rider finds you.">
                          {streetLook === 'ok' ? addressVerification.fieldMessages.location : addressVerification.fieldMessages.street}
                        </FieldHint>
                      </div>
                      )}

                      {/* Address line 2 (optional, every country) */}
                      {!digitalCart && (
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-soft mb-1">Address line 2: apartment, floor, area, landmark (optional)</label>
                        <input
                          type="text"
                          autoComplete="address-line2"
                          value={addressLine2}
                          onChange={(e) => setAddressLine2(e.target.value)}
                          maxLength={120}
                          placeholder={isNationalPakistan ? 'e.g. Near Jamia Masjid, Block C' : 'e.g. Al Barsha 1, near Mall of the Emirates'}
                          className="w-full px-3.5 py-2.5 border border-line-2 text-xs"
                        />
                      </div>
                      )}
                    </div>
                  </div>

                  {/* Delivery Notes / Instructions */}
                    {!digitalCart && (
                    <div className="bg-white border border-line p-5 space-y-2 rounded-card">
                      <label className="block text-xs font-semibold text-ink">
                        Delivery Notes / Landmark Instructions (Optional)
                      </label>
                      <input
                        type="text"
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Gate code, famous landmark, nearest shop, or preferred delivery timing"
                        className="w-full px-3.5 py-2.5 border border-line-2 text-xs rounded"
                      />
                    </div>
                    )}

                    {/* Address Live Verification & Confirmation Status Box */}
                    <div
                      className={`p-4 border rounded-lg text-xs ${
                        missingDetails.length === 0
                          ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
                          : askedToContinue
                          ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                          : 'bg-mist border-line text-ink'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {missingDetails.length === 0 ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Info className={`w-5 h-5 shrink-0 mt-0.5 ${askedToContinue ? 'text-amber-700' : 'text-mute'}`} />
                        )}
                        <div className="space-y-1.5 flex-1">
                          <strong className="block text-xs font-bold">
                            {missingDetails.length > 0 ? 'Still needed' : digitalCart ? '✓ Details complete' : '✓ Address complete'}
                          </strong>

                          {missingDetails.length === 0 ? (
                            <>
                              <p className="text-emerald-900 font-medium">
                                {customerName} · <span className="font-mono">{customerPhone}</span> · {customerEmail}
                              </p>
                              <p className="text-emerald-800 text-2xs font-mono">
                                {digitalCart
                                  ? 'No parcel: you get the download / access on your order page and by e-mail after your payment is confirmed.'
                                  : deliveryLine}
                              </p>
                              <p className="text-2xs text-emerald-800 pt-1 font-medium border-t border-emerald-200/80">
                                {digitalCart
                                  ? 'Your details are complete. Click "Continue" below to choose how to pay on the next page.'
                                  : `The address is complete. Click "Confirm Address" below to choose ${isCodAvailable ? 'online payment or Cash on Delivery' : 'how to pay'} on the next page.`}
                              </p>
                            </>
                          ) : (
                            <p className="text-2xs leading-relaxed">{`${missingWords.charAt(0).toUpperCase()}${missingWords.slice(1)}.`}</p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Step 1 Primary Action Button: Confirm Address & Proceed to Payment */}
                    <button
                      type="button"
                      onClick={handleConfirmAddress}
                      className="w-full px-4 py-4 bg-brand hover:bg-brand-2 text-white text-xs sm:text-sm font-bold rounded-btn shadow-sm disabled:opacity-40 disabled:hover:bg-brand cursor-pointer transition-colors flex items-center justify-center gap-2"
                    >
                      {missingDetails.length > 0 ? (
                        <span>Continue</span>
                      ) : digitalCart ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Continue to Payment (Step 2) →</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4 shrink-0" />
                          <span>Confirm Address &amp; Proceed to Payment (Step 2) →</span>
                          <span className="hidden sm:inline text-3xs opacity-90 font-medium">(confirm the address and continue to payment)</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* ================= STEP 2: PAYMENT METHOD (2nd Page) ================= */}
                {checkoutStep === 2 && (
                  <div className="space-y-6">
                    {/* Confirmed Delivery Address Card at top of Step 2 */}
                    <div className="p-4 bg-emerald-50/90 border border-emerald-300 rounded-lg shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <MapPin className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <strong className="text-emerald-950 font-bold text-xs">
                              {digitalCart ? '✓ Your details' : '✓ Confirmed Delivery Address'}
                            </strong>
                            <span className="text-3xs px-2 py-0.5 rounded bg-emerald-200 text-emerald-900 font-semibold font-mono">
                              COMPLETE
                            </span>
                          </div>
                          <p className="text-xs text-emerald-950 font-medium mt-0.5">
                            {customerName} · <span className="font-mono">{customerPhone}</span> · {customerEmail}
                          </p>
                          <p className="text-2xs text-emerald-800 mt-0.5">
                            {digitalCart
                              ? 'No parcel: the download / access comes after your payment is confirmed.'
                              : deliveryLine}
                          </p>
                          {!digitalCart && orderNotes && (
                            <p className="text-3xs text-emerald-700 mt-1 italic">
                              Delivery Notes: "{orderNotes}"
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutStep(1);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="px-3.5 py-2 border border-emerald-600 text-emerald-900 hover:bg-emerald-100 text-xs font-semibold rounded flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{digitalCart ? 'Change details' : 'Change Address'}</span>
                        {!digitalCart && <span className="text-3xs font-normal">(change address)</span>}
                      </button>
                    </div>

                    {/* Step 2: National & International Payment Protocol + Anti-Fraud Verification */}
                    <div className="bg-white border border-line p-6 space-y-5 rounded-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                      <div>
                        <h2 className="text-base font-bold text-ink">
                          2. Select Payment Method
                        </h2>
                        <p className="text-2xs text-soft mt-0.5">
                          {isNationalPakistan
                            ? `Pakistan Checkout · Supported payment methods: ${isCodAvailable ? 'Cash on Delivery, ' : ''}NayaPay, and RAAST/IBAN bank transfer with TID.`
                            : 'Outside Pakistan you pay in advance, or ask us for a shipping price first.'}
                        </p>
                      </div>
                      <span
                        className={`text-2xs font-semibold ${paymentVerification.valid ? 'text-emerald-700' : 'text-mute'}`}
                      >
                        {paymentVerification.valid ? '✓ Ready' : 'One more detail needed'}
                      </span>
                    </div>

                    {/* Checkout Notice */}
                    <div className="flex items-center gap-2.5 p-3.5 bg-amber-50/70 border border-amber-300 text-xs text-amber-900 rounded">
                      <ShieldCheck className="w-4 h-4 shrink-0 text-amber-700" />
                      <span className="font-medium leading-relaxed">
                        Choose how to pay. If you send the money by bank, RAAST or NayaPay, enter the Transaction ID (TID) from your receipt: we check the payment, then confirm your order.
                      </span>
                    </div>

                    {cartPayFirst.length > 0 && isNationalPakistan && (
                      <div className="p-3 rounded border border-sky-300 bg-sky-50 text-xs text-sky-900 leading-relaxed">
                        <strong>Cash on Delivery is not available for this order:</strong>{' '}
                        {cartPayFirst.map((i) => i.name).slice(0, 3).join(', ')}
                        {cartPayFirst.length > 3 ? ' and more' : ''} {cartPayFirst.length === 1 ? 'is' : 'are'} paid in advance (download, service or
                        subscription). Pay by bank transfer / NayaPay and you get access as soon as the payment is confirmed.
                      </div>
                    )}
                    {codWhy && (
                      <div className="p-3 rounded border border-sky-300 bg-sky-50 text-xs text-sky-900 leading-relaxed">
                        <strong>Please pay this order in advance.</strong> {codWhy} Send the money by bank transfer, Raast or NayaPay and enter the
                        Transaction ID below.
                      </div>
                    )}
                    {/* Payment Method Selector Tabs */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* 1. Cash on Delivery (COD) */}
                      {isCodAvailable && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('COD')}
                          className={`p-3.5 text-center border rounded flex flex-col items-center justify-center gap-2 transition-all cursor-pointer relative ${
                            paymentMethod === 'COD'
                              ? 'border-brand bg-brand-tint shadow-xs ring-1 ring-brand'
                              : 'border-line-2 bg-white hover:border-black/30'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-full bg-amber-600 flex items-center justify-center text-white shadow-xs">
                            <Truck className="w-5 h-5" />
                          </div>
                          <div className="leading-tight">
                            <span className="block text-xs font-bold text-ink">Cash on Delivery (COD)</span>
                            <span className="block text-3xs text-amber-700 font-semibold mt-0.5">Pay at Doorstep</span>
                          </div>
                          {paymentMethod === 'COD' && (
                            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-brand" />
                          )}
                        </button>
                      )}

                      {/* 2. Bank Transfer / RAAST */}
                      {isRaastAvailable && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('RAAST_IBAN');
                            setPaymentSubMethod('RAAST');
                          }}
                          className={`p-3.5 text-center border rounded flex flex-col items-center justify-center gap-2 transition-all cursor-pointer relative ${
                            paymentMethod === 'RAAST_IBAN' || paymentMethod === 'BANK_TRANSFER'
                              ? 'border-brand bg-brand-tint shadow-xs ring-1 ring-brand'
                              : 'border-line-2 bg-white hover:border-black/30'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-full bg-[#006C35] flex items-center justify-center text-white shadow-xs">
                            <Building2 className="w-5 h-5" />
                          </div>
                          <div className="leading-tight">
                            <span className="block text-xs font-bold text-ink">Bank Transfer / RAAST</span>
                            <span className="block text-3xs text-mute mt-0.5">Submit TID / Reference</span>
                          </div>
                          {(paymentMethod === 'RAAST_IBAN' || paymentMethod === 'BANK_TRANSFER') && (
                            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-brand" />
                          )}
                        </button>
                      )}

                      {/* 3. NayaPay Wallet */}
                      {isNayaPayAvailable && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('NAYAPAY');
                            setPaymentSubMethod('NAYAPAY');
                          }}
                          className={`p-3.5 text-center border rounded flex flex-col items-center justify-center gap-2 transition-all cursor-pointer relative ${
                            paymentMethod === 'NAYAPAY'
                              ? 'border-brand bg-brand-tint shadow-xs ring-1 ring-brand'
                              : 'border-line-2 bg-white hover:border-black/30'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-full bg-brand-2 flex items-center justify-center text-white font-bold text-xs shadow-xs">
                            NP
                          </div>
                          <div className="leading-tight">
                            <span className="block text-xs font-bold text-ink">NayaPay Wallet</span>
                            <span className="block text-3xs text-mute mt-0.5">Submit TID / Reference</span>
                          </div>
                          {paymentMethod === 'NAYAPAY' && (
                            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-brand" />
                          )}
                        </button>
                      )}

                      {/* 4. JazzCash / Easypaisa QR */}
                      {isWalletQrAvailable && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('WALLET_QR');
                            setPaymentSubMethod('JAZZCASH_EASYPAISA');
                          }}
                          className={`p-3.5 text-center border rounded flex flex-col items-center justify-center gap-2 transition-all cursor-pointer relative ${
                            paymentMethod === 'WALLET_QR'
                              ? 'border-brand bg-brand-tint shadow-xs ring-1 ring-brand'
                              : 'border-line-2 bg-white hover:border-black/30'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-full bg-[#B91C1C] flex items-center justify-center text-white shadow-xs">
                            <QrCode className="w-5 h-5" />
                          </div>
                          <div className="leading-tight">
                            <span className="block text-xs font-bold text-ink">JazzCash / Easypaisa</span>
                            <span className="block text-3xs text-mute mt-0.5">Scan QR · Submit TID</span>
                          </div>
                          {paymentMethod === 'WALLET_QR' && (
                            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-brand" />
                          )}
                        </button>
                      )}

                      {/* International card (Visa / Mastercard), paid on the gateway's secure page */}
                      {isCardAvailable &&
                        cardShippingKnown &&
                        cardConfig!.gateways.map((g) => {
                          const active = paymentMethod === 'CARD' && selectedCardGateway?.id === g.id;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => {
                                setPaymentMethod('CARD');
                                setCardGateway(g.id);
                              }}
                              className={`p-3.5 text-center border rounded flex flex-col items-center justify-center gap-2 transition-all cursor-pointer relative ${
                                active ? 'border-brand bg-brand-tint shadow-xs ring-1 ring-brand' : 'border-line-2 bg-white hover:border-black/30'
                              }`}
                            >
                              <div className="w-9 h-9 rounded-full bg-[#1D4ED8] flex items-center justify-center text-white shadow-xs">
                                <CreditCard className="w-5 h-5" />
                              </div>
                              <div className="leading-tight">
                                <span className="block text-xs font-bold text-ink">{g.label}</span>
                                <span className="block text-3xs text-mute mt-0.5">
                                  {g.note} · paid in {cardConfig?.currency || 'USD'}
                                </span>
                              </div>
                              {active && <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-brand" />}
                            </button>
                          );
                        })}

                      {/* 4. International Customs Quote (only outside Pakistan) */}
                      {isManualQuoteAvailable && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('MANUAL_QUOTE')}
                          className={`p-3.5 text-center border rounded flex flex-col items-center justify-center gap-2 transition-all cursor-pointer relative ${
                            paymentMethod === 'MANUAL_QUOTE'
                              ? 'border-brand bg-brand-tint shadow-xs ring-1 ring-brand'
                              : 'border-line-2 bg-white hover:border-black/30'
                          }`}
                        >
                          <div className="w-9 h-9 rounded-full bg-stone-700 flex items-center justify-center text-white shadow-xs">
                            <Mail className="w-5 h-5" />
                          </div>
                          <div className="leading-tight">
                            <span className="block text-xs font-bold text-ink">Customs &amp; Freight Quote</span>
                            <span className="block text-3xs text-mute mt-0.5">Manual quote</span>
                          </div>
                          {paymentMethod === 'MANUAL_QUOTE' && (
                            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-brand" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* ========================================================================= */}
                    {/* PAYMENT METHOD FORM PANELS */}
                    {/* ========================================================================= */}

                    {paymentMethod === 'CARD' && (
                      <div className="p-4 bg-blue-50/60 border border-blue-200 rounded text-xs text-ink space-y-1.5">
                        <div className="font-bold flex items-center gap-2">
                          <Lock className="w-4 h-4 text-blue-700" /> Secure card payment
                        </div>
                        <p className="text-soft leading-relaxed">
                          After you place the order you go to {selectedCardGateway ? `${selectedCardGateway.note}'s` : "our payment partner's"} secure page to pay
                          {cardConfig?.usdToPkr ? (
                            <>
                              {' '}about <strong>USD {(grandTotal / cardConfig.usdToPkr).toFixed(2)}</strong> ({formatPKR(grandTotal)})
                            </>
                          ) : null}
                          . Your card details never touch this website. The order is confirmed as soon as the payment goes through; unpaid orders are cancelled after 1 hour.
                        </p>
                        {selectedCardGateway?.sandbox && <p className="text-amber-800 font-semibold">Test mode: use the payment partner's test cards. No real money is charged.</p>}
                      </div>
                    )}

                    {/* 1. CASH ON DELIVERY (COD) PANEL */}
                    {paymentMethod === 'COD' && isNationalPakistan && (
                      <div className="p-5 bg-white border border-amber-300 rounded space-y-4 text-xs">
                        <div className="p-4 bg-amber-50/70 border border-amber-300 rounded space-y-2 text-amber-950">
                          <div className="flex items-center gap-2">
                            <Truck className="w-4 h-4 text-amber-700" />
                            <strong className="text-xs">Cash on Delivery (COD) · Pay at Doorstep</strong>
                          </div>
                          <p className="text-2xs leading-relaxed text-amber-900">
                            Pay cash directly to the courier agent when your package is delivered to your doorstep.
                          </p>
                          <ul className="list-disc pl-4 text-3xs space-y-0.5 text-amber-800">
                            <li>Please prepare exact cash of <strong>{formatPKR(grandTotal)}</strong> upon delivery.</li>
                            <li>Standard parcel transit: 2–4 business days via Leopards / TCS.</li>
                          </ul>
                        </div>

                        <div className="p-3 bg-amber-50/80 border border-amber-200 rounded text-2xs text-amber-950 flex items-center justify-between">
                          <span>Payable Amount at Delivery:</span>
                          <strong className="font-mono text-sm text-amber-900 font-bold">
                            {formatPKR(grandTotal)}
                          </strong>
                        </div>
                      </div>
                    )}

                    {/* 2. BANK TRANSFER / RAAST PANEL */}
                    {(paymentMethod === 'RAAST_IBAN' || paymentMethod === 'BANK_TRANSFER') && (
                      <div className="p-5 bg-white border border-[#006C35]/30 rounded space-y-4 text-xs">
                        {/* Store Treasury Bank Details */}
                        <div className="p-4 bg-page border border-line rounded space-y-2 text-ink-2">
                          <div className="flex items-center justify-between pb-1 border-b border-line">
                            <strong className="text-xs text-ink flex items-center gap-1.5">
                              <Building2 className="w-4 h-4 text-[#006C35]" />
                              Official Store Bank &amp; RAAST Account Details
                            </strong>
                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold text-3xs rounded">
                              MANUAL TRANSFER
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-2xs pt-1">
                            <div>
                              <span className="text-mute block">Bank Name:</span>
                              <strong className="text-ink">{settings.bankName || 'Askari Bank / Meezan Bank / HBL'}</strong>
                            </div>
                            <div>
                              <span className="text-mute block">Account Title:</span>
                              <strong className="text-ink">{settings.raastAccountTitle || settings.storeName || 'Store Account'}</strong>
                            </div>
                            <div className="sm:col-span-2">
                              <span className="text-mute block">Account No. / IBAN / RAAST ID:</span>
                              <strong className="font-mono text-[#006C35] text-xs font-bold select-all">
                                {settings.raastIban || 'Askari / Meezan (Details in Admin Settings)'}
                              </strong>
                            </div>
                          </div>
                          <p className="text-3xs text-mute pt-1 border-t border-line">
                            {settings.bankTransferInstructions || 'Please transfer the exact order amount via your mobile banking app or RAAST. After transferring, enter the Transaction ID (TID) from your receipt below.'}
                          </p>
                        </div>

                        {/* Customer TID Submission Form */}
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-semibold text-ink mb-1">
                              Bank / RAAST Transaction ID (TID) <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={wireReferenceNumber}
                              onChange={(e) => setWireReferenceNumber(e.target.value.toUpperCase())}
                              placeholder="e.g. 240810192834 or RAAST-984210"
                              className="w-full px-3.5 py-2.5 bg-white border border-line-2 rounded font-mono text-xs focus:border-[#006C35] focus:ring-1 focus:ring-[#006C35] outline-hidden uppercase"
                            />
                            <span className="block text-3xs text-mute mt-1">
                              Required: Min 6 alphanumeric characters from your bank receipt / SMS
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-ink mb-1">
                                Your Sender Account Title (Optional)
                              </label>
                              <input
                                type="text"
                                value={walletAccountTitle}
                                onChange={(e) => setWalletAccountTitle(e.target.value)}
                                placeholder="Your Name on Bank Account"
                                className="w-full px-3.5 py-2 bg-white border border-line-2 rounded text-xs outline-hidden"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-ink mb-1">
                                Sender Bank Name (Optional)
                              </label>
                              <select
                                value={bankAccountName}
                                onChange={(e) => setBankAccountName(e.target.value)}
                                className="w-full px-3.5 py-2 bg-white border border-line-2 rounded text-xs outline-hidden cursor-pointer"
                              >
                                <option value="Meezan Bank">Meezan Bank</option>
                                <option value="HBL">HBL (Habib Bank Limited)</option>
                                <option value="Bank Alfalah">Bank Alfalah</option>
                                <option value="MCB">MCB Bank</option>
                                <option value="Standard Chartered">Standard Chartered</option>
                                <option value="UBL">UBL</option>
                                <option value="Faysal Bank">Faysal Bank</option>
                                <option value="Askari Bank">Askari Bank</option>
                                <option value="Other Bank / RAAST">Other Bank / RAAST</option>
                              </select>
                            </div>
                          </div>
                        </div>

                        {/* Order Verification Notice */}
                        <div className="p-3 bg-amber-50/80 border border-amber-300 rounded text-2xs text-amber-950 space-y-1">
                          <strong className="block font-semibold">What happens next</strong>
                          <p className="leading-relaxed">
                            We look for your transfer in our bank account. When it has arrived, your order changes to <strong>Payment Received</strong> and we go on with it.
                          </p>
                        </div>

                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-2xs text-emerald-950 flex items-center justify-between">
                          <span>Amount to Transfer:</span>
                          <strong className="font-mono text-sm text-[#006C35] font-bold">
                            {formatPKR(grandTotal)}
                          </strong>
                        </div>
                      </div>
                    )}

                    {/* 3. NAYAPAY PANEL */}
                    {paymentMethod === 'NAYAPAY' && (
                      <div className="p-5 bg-white border border-[#F37021]/30 rounded space-y-4 text-xs">
                        {/* Store NayaPay Wallet Details */}
                        <div className="p-4 bg-page border border-line rounded space-y-2 text-ink-2">
                          <div className="flex items-center justify-between pb-1 border-b border-line">
                            <strong className="text-xs text-ink flex items-center gap-1.5">
                              Official Store NayaPay Wallet Details
                            </strong>
                            <span className="px-2 py-0.5 bg-orange-100 text-orange-800 font-bold text-3xs rounded">
                              MANUAL TRANSFER
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-2xs pt-1">
                            <div>
                              <span className="text-mute block">Account Title:</span>
                              <strong className="text-ink">{settings.nayapayAccountTitle || settings.storeName || 'Store Account'}</strong>
                            </div>
                            <div>
                              <span className="text-mute block">NayaPay Number / ID:</span>
                              <strong className="font-mono text-brand-2 text-xs font-bold select-all">
                                {settings.nayapayNumber || '0300-XXXXXXX (Configured in Settings)'}
                              </strong>
                            </div>
                          </div>
                          <p className="text-3xs text-mute pt-1 border-t border-line">
                            {settings.nayapayInstructions || 'Send payment via NayaPay to the merchant number above. Enter your 6+ digit Transaction ID (TID) from your NayaPay receipt below.'}
                          </p>
                        </div>

                        {/* Customer TID Submission Form */}
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-semibold text-ink mb-1">
                              NayaPay Transaction ID (TID) <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={wireReferenceNumber}
                              onChange={(e) => setWireReferenceNumber(e.target.value.toUpperCase())}
                              placeholder="e.g. NAYA-84920192 or 12-digit TID"
                              className="w-full px-3.5 py-2.5 bg-white border border-line-2 rounded font-mono text-xs focus:border-[#F37021] focus:ring-1 focus:ring-[#F37021] outline-hidden uppercase"
                            />
                            <span className="block text-3xs text-mute mt-1">
                              Required: Enter the Transaction ID from your NayaPay transfer confirmation
                            </span>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-ink mb-1">
                              Your Sender NayaPay Mobile Number (Optional)
                            </label>
                            <input
                              type="tel"
                              value={walletMobileNumber}
                              onChange={(e) => setWalletMobileNumber(e.target.value)}
                              placeholder="03XX-XXXXXXX"
                              className="w-full px-3.5 py-2 bg-white border border-line-2 rounded font-mono text-xs outline-hidden"
                            />
                          </div>
                        </div>

                        {/* Order Verification Notice */}
                        <div className="p-3 bg-amber-50/80 border border-amber-300 rounded text-2xs text-amber-950 space-y-1">
                          <strong className="block font-semibold">What happens next</strong>
                          <p className="leading-relaxed">
                            We look for your transfer in our NayaPay wallet. When it has arrived, your order changes to <strong>Payment Received</strong> and we go on with it.
                          </p>
                        </div>

                        <div className="p-3 bg-orange-50 border border-orange-200 rounded text-2xs text-orange-950 flex items-center justify-between">
                          <span>Amount to Transfer:</span>
                          <strong className="font-mono text-sm text-brand-2 font-bold">
                            {formatPKR(grandTotal)}
                          </strong>
                        </div>
                      </div>
                    )}

                    {/* 3b. JAZZCASH / EASYPAISA QR PANEL */}
                    {paymentMethod === 'WALLET_QR' && isWalletQrAvailable && (
                      <WalletQrPanel
                        settings={settings}
                        amount={formatPKR(grandTotal)}
                        tid={wireReferenceNumber}
                        onTid={setWireReferenceNumber}
                        senderNumber={walletMobileNumber}
                        onSenderNumber={setWalletMobileNumber}
                      />
                    )}

                    {/* 4. INTERNATIONAL CONCIERGE QUOTE PANEL */}
                    {paymentMethod === 'MANUAL_QUOTE' && !isNationalPakistan && (
                      <div className="p-5 bg-white border border-gold/40 rounded space-y-3 text-xs">
                        <div className="flex items-center justify-between">
                          <strong className="text-ink">International Shipping Quote</strong>
                          <span className="px-2 py-0.5 bg-gold text-ink font-mono text-3xs font-semibold rounded">
                            QUOTE REQUIRED
                          </span>
                        </div>
                        <p className="text-soft leading-relaxed text-2xs">
                          Your destination ({country}) requires a binding freight and customs tariff calculation. We will calculate the exact shipping cost and send you a quote before any payment is requested.
                        </p>
                      </div>
                    )}

                    {/* Real-Time Payment Status Validation Banner */}
                    <div
                      className={`p-3 border rounded text-xs ${
                        paymentVerification.valid
                          ? 'bg-emerald-50/70 border-emerald-600/40 text-emerald-900'
                          : 'bg-mist border-line-2 text-ink'
                      }`}
                    >
                      {paymentVerification.message}
                    </div>

                    <div className={digitalCart ? 'hidden' : ''}>
                      <label className="block text-xs text-soft mb-1">
                        Delivery Instructions (Optional)
                      </label>
                      <input
                        type="text"
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Gate code, landmark, or preferred delivery hour"
                        className="w-full px-3.5 py-2 border border-line-2 text-xs rounded"
                      />
                    </div>
                  </div>

                    {/* Step 2 Inline Friendly Error Banner */}
                    {checkoutErrorBanner && (
                      <div className="p-4 bg-amber-50 border-2 border-amber-400 rounded text-ink text-xs leading-relaxed shadow-sm flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                        <div className="space-y-1 flex-1">
                          <strong className="block text-amber-950 font-bold">Please look at this first</strong>
                          <p className="text-amber-900">{checkoutErrorBanner}</p>
                          <div className="pt-1 flex flex-wrap items-center gap-2 text-2xs">
                            <a
                              href={cleanWa ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(`Assalam-o-Alaikum! I need assistance placing my order on ${settings.storeName || 'your store'}: "${checkoutErrorBanner}"`)}` : undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-800 font-bold hover:underline"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              Need help? Chat on WhatsApp
                            </a>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons Row on Step 2 */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <button
                        type="button"
                        disabled={isSubmittingOrder}
                        onClick={() => {
                          setCheckoutStep(1);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="px-5 py-4 border border-line-2 text-ink hover:bg-mist disabled:opacity-50 text-xs font-semibold rounded cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors shrink-0"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Back to Address</span>
                      </button>

                      <button
                        type="submit"
                        disabled={
                          isSubmittingOrder ||
                          cart.length === 0 ||
                          !addressOk ||
                          !paymentVerification.valid
                        }
                        className="flex-1 py-4 bg-brand hover:bg-brand-2 text-white text-xs font-bold rounded shadow-sm disabled:opacity-60 disabled:hover:bg-brand cursor-pointer disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 select-none"
                      >
                        {isSubmittingOrder ? (
                          <div className="flex items-center justify-center gap-2">
                            <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                            <span>Processing & Confirming Order... Please wait</span>
                          </div>
                        ) : !paymentVerification.valid ? (
                          'Enter the Transaction ID to continue'
                        ) : (
                          <>
                            <Lock className="w-4 h-4" />
                            <span>
                              {paymentMethod === 'COD'
                                ? `Confirm Order (Cash on Delivery) · ${formatPKR(grandTotal)}`
                                : paymentMethod === 'CARD'
                                ? `Place Order & Pay by Card · ${formatPKR(grandTotal)}`
                                : `Submit Order with TID (${paymentMethod === 'NAYAPAY' ? 'NayaPay' : paymentMethod === 'WALLET_QR' ? 'JazzCash/Easypaisa' : 'Bank/RAAST'}) · ${formatPKR(grandTotal)}`}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-2xs text-mute text-center mt-2 leading-relaxed">
                      🔒 {paymentMethod === 'COD'
                        ? 'Pay cash directly to courier on delivery.'
                        : paymentMethod === 'CARD'
                        ? 'You will be taken to the secure card payment page.'
                        : 'We check your payment, then confirm the order.'}
                    </p>
                  </div>
                )}
                </form>

                {/* Order Summary: its own first page (step 0) with a Proceed button; during the address and
                    payment steps it stays on the right on wide screens and is hidden on phones */}
                <aside className={`${checkoutStep === 0 ? 'lg:col-span-12' : 'hidden lg:block lg:col-span-5'} bg-white border border-line rounded-card shadow-card p-4 sm:p-6 space-y-5 sm:space-y-6`}>
                  <h2 className="text-base font-bold text-ink">
                    Order Summary ({cartCount} items)
                  </h2>

                  <div className="divide-y divide-line max-h-80 overflow-y-auto">
                    {cart.map((item) => (
                      <div
                        key={`${item.productId}-${item.variantLabel}-${optionsKey(item.options)}`}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 h-14 rounded-xl border border-line bg-mist shrink-0 overflow-hidden">
                            <ProductImage src={item.primaryImage} alt={item.name} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink truncate">
                              {item.name}
                            </div>
                            <div className="text-2xs text-mute">
                              {item.variantLabel ? `${item.variantLabel} · ` : ''}Qty {item.quantity}
                            </div>
                            {item.productType && item.options && (
                              <div className="text-2xs text-soft break-words">
                                {optionsSummary(item.productType, item.options, products.find((p) => p.id === item.productId)?.typeDetails)}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 whitespace-nowrap text-[15px] leading-none font-mono tabular-nums font-bold text-right">
                          <div>{formatMoney(item.price * item.quantity)}</div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 border-t border-line space-y-2 text-xs">
                    <div className="flex justify-between text-soft">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatMoney(cartSubtotal)}</span>
                    </div>
                    {bundleUses.map((u) => (
                      <div key={u.id} className="flex justify-between gap-3 text-brand">
                        <span className="min-w-0 break-words">
                          Bundle: {u.name}
                          {u.times > 1 ? ` × ${u.times}` : ''}
                        </span>
                        <span className="font-mono tabular-nums whitespace-nowrap">-{formatMoney(u.off)}</span>
                      </div>
                    ))}
                    {couponAmount > 0 && (
                      <div className="flex justify-between text-brand">
                        <span>Discount ({appliedCoupon?.code})</span>
                        <span className="font-mono tabular-nums">-{formatMoney(couponAmount)}</span>
                      </div>
                    )}
                    {referral?.enabled && referral.available > 0 && (
                      <label className="flex justify-between items-center gap-2 text-brand cursor-pointer">
                        <span className="flex items-center gap-1.5">
                          <input type="checkbox" checked={useCredit} onChange={(e) => setUseCredit(e.target.checked)} />
                          Refer & Earn credit ({formatMoney(referral.available)} available)
                        </span>
                        <span className="font-mono tabular-nums">{creditAmount > 0 ? `-${formatMoney(creditAmount)}` : '—'}</span>
                      </label>
                    )}
                    {!isQuoteFlow && (courierRates.length > 0 || courierPlan.length > 0) && (
                      <div className="space-y-1.5">
                        {courierRates.length > 0 && (
                          <label className="block">
                            <span className="block font-medium text-ink">
                              Courier charges for your parcel{' '}
                              <span className="font-normal text-mute">({liveShippingCalc.billableWeightKg} kg)</span>
                            </span>
                            <select
                              value={chosenCourier}
                              onChange={(e) => setChosenCourier(e.target.value)}
                              aria-label="Compare courier charges"
                              className="mt-1 w-full px-2.5 py-2 border border-black/[0.12] bg-white text-xs text-ink cursor-pointer"
                            >
                              {courierRates.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label} · {liveShippingCalc.freeShippingApplied ? 'FREE' : formatMoney(c.fee)}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        {courierPlan.length > 0 && (
                          <div className="px-2.5 py-2 bg-mist border border-line text-2xs leading-relaxed text-soft space-y-1 rounded-card">
                            {courierPlan.length === 1 ? (
                              <p>
                                The seller sends this parcel with <strong className="text-ink">{courierPlan[0].label}</strong>, so you pay{' '}
                                {courierPlan[0].label}'s charge.
                              </p>
                            ) : (
                              <>
                                <p>Each seller sends their parcel with their own courier. You pay these charges:</p>
                                {courierPlan.map((p) => (
                                  <p key={p.sellerId} className="flex justify-between gap-2">
                                    <span className="min-w-0 truncate">
                                      {p.sellerName || 'Anokha store'} · {p.label}
                                    </span>
                                    <span className="font-mono tabular-nums shrink-0">
                                      {liveShippingCalc.freeShippingApplied ? 'FREE' : formatMoney(p.fee)}
                                    </span>
                                  </p>
                                ))}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex justify-between items-start text-soft">
                      <div>
                        <span className="block font-medium text-ink">
                          {planFee !== null && !isQuoteFlow
                            ? `Delivery · ${courierPlan.length === 1 ? courierPlan[0].label : `${courierPlan.length} parcels`}`
                            : liveShippingCalc.carrier}
                        </span>
                        <span className="block text-3xs text-mute">
                          {planFee !== null && !isQuoteFlow ? `${district} · ` : `${liveShippingCalc.zoneName} · `}
                          {liveShippingCalc.billableWeightKg}kg billable
                          {courierRatesLoading && isNationalPakistan ? ' · checking courier rates…' : ''}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-right">
                        {isQuoteFlow ? (
                          <span className="text-gold-deep font-medium">Pending Quote</span>
                        ) : liveShippingCalc.freeShippingApplied ? (
                          <span className="text-emerald-700">Free</span>
                        ) : (
                          <>
                            {formatMoney(shippingFee)}
                          </>
                        )}
                      </span>
                    </div>

                    {!!liveShippingCalc.unshippableItems?.length && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 text-2xs text-rose-800 leading-relaxed rounded-btn">
                        <strong>Does not ship to {countryIso}:</strong> {liveShippingCalc.unshippableItems.join(', ')}. Remove{' '}
                        {liveShippingCalc.unshippableItems.length === 1 ? 'it' : 'them'} from your cart to place the order.
                      </div>
                    )}

                    {/* Customs Tariff & Tax Breakdown */}
                    <div className="flex justify-between text-soft">
                      <div>
                        <span>Tax &amp; Customs</span>
                        <span className="block text-3xs text-mute">
                          {isNationalPakistan
                            ? `Sales Tax (${settings.taxRate}%)`
                            : `Export Tax 0% · Customs Mode: ${liveShippingCalc.customsMode}`}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums">
                        {taxAmount > 0 ? formatMoney(taxAmount) : 'PKR 0 (DAP)'}
                      </span>
                    </div>

                    <div className="p-2.5 bg-mist border border-line text-3xs text-soft leading-relaxed rounded-btn">
                      <strong>Customs Term:</strong> {liveShippingCalc.customsNotice}
                    </div>

                    {grandTotal !== pageTotal && (
                      <div className="flex justify-between font-medium text-amber-900">
                        <span>Changed since you opened this page</span>
                        <span className="font-mono tabular-nums whitespace-nowrap">+ {formatMoney(grandTotal - pageTotal)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-semibold text-ink pt-3 border-t border-line">
                      <span>Total Due</span>
                      <span className="font-mono tabular-nums text-right">
                        {formatMoney(grandTotal)}
                        <LocalPrice pkr={grandTotal} />
                      </span>
                    </div>
                    <CurrencyNote />
                    {/* Said before the address is typed, not only at the payment step */}
                    {codWhy && checkoutStep < 2 && (
                      <div className="p-2.5 rounded-btn border border-sky-300 bg-sky-50 text-2xs text-sky-900 leading-relaxed">
                        <strong>Payment in advance.</strong> {codWhy} You can pay by bank transfer, Raast or NayaPay.
                      </div>
                    )}
                  </div>
                  {checkoutStep === 0 && (
                    <>
                      <button
                        type="button"
                        disabled={cart.length === 0}
                        onClick={() => {
                          // Guests log in or sign up first, then go on to the address by themselves
                          if (!firebaseUser) {
                            setProceedAfterLogin(true);
                            setAuthModalOpen(true);
                            return;
                          }
                          setCheckoutStep(1);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="w-full py-4 bg-brand text-white text-sm font-bold hover:bg-brand-2 cursor-pointer disabled:opacity-40 disabled:pointer-events-none rounded-btn"
                      >
                        Proceed {digitalCart ? 'to your details' : 'to delivery address'}
                      </button>
                      {!firebaseUser && (
                        <p className="text-2xs text-center text-soft">
                          {codeSignIn ? 'Next: your e-mail and a 6-digit code. No password needed.' : 'Log in or create a free account to place your order.'}
                        </p>
                      )}
                    </>
                  )}
                </aside>
              </div>
            )}
          </div>
        )}

        {/* ======================== 5. CLIENT ACCOUNT & ORDER TIMELINE ======================== */}
        {subView === 'ACCOUNT' && (
          <div data-clarity-mask="true" className="max-w-[1200px] mx-auto px-4 sm:px-6 py-7 sm:py-12 space-y-7 sm:space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-line gap-4">
              <div>
                <div className="text-xs font-semibold text-mute">
                  My Account
                </div>
                <h1 className="text-3xl font-display font-bold text-ink">
                  {firebaseUser ? userProfile?.name || firebaseUser.email : 'Guest'}
                </h1>
                <p className="text-xs text-soft mt-1">
                  {firebaseUser
                    ? `${userProfile?.email || firebaseUser.email || ''}${isAdmin ? ` · ${userProfile?.role}` : ''}`
                    : 'Sign in to see your orders and tracking on every device.'}
                </p>
              </div>

              <div>
                {firebaseUser ? (
                  <button
                    onClick={async () => {
                      await signOut();
                      setSubView('HOME');
                    }}
                    className="px-5 py-2.5 border border-line-2 text-xs font-medium hover:border-ink cursor-pointer rounded-btn"
                  >
                    Logout
                  </button>
                ) : (
                  <button
                    onClick={() => setAuthModalOpen(true)}
                    className="px-6 py-3 bg-brand text-white text-xs font-semibold cursor-pointer rounded-btn"
                  >
                    Login / Sign up
                  </button>
                )}
              </div>
            </div>

            {firebaseUser && !emailVerified && firebaseUser.providerData.some((p) => p.providerId === 'password') && (
              <div className="p-4 bg-amber-50 border border-amber-300 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3 rounded-btn">
                <span>
                  Your email ({firebaseUser.email}) is not verified yet. Please open the link we emailed you.
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await resendVerificationEmail();
                      showToast(r.message || '');
                    }}
                    className="px-3 py-1.5 border border-amber-500 font-semibold cursor-pointer rounded-btn"
                  >
                    Resend link
                  </button>
                  <button
                    type="button"
                    onClick={refreshAccount}
                    className="px-3 py-1.5 bg-amber-600 text-white font-semibold cursor-pointer rounded-btn"
                  >
                    I have verified it
                  </button>
                </div>
              </div>
            )}

            {/* Photo, name, mobile and saved delivery addresses */}
            {firebaseUser && <MyProfilePanel />}

            {/* The rules that protect the customer on every order */}
            <details className="group bg-white border border-emerald-200 rounded-card">
              <summary className="list-none cursor-pointer px-5 py-4 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 shrink-0 text-brand" />
                  <span>
                    <strong className="block text-sm text-ink">Customer Protection Policy</strong>
                    <span className="text-xs text-soft">Original products, 7-day returns, refunds and support on every order</span>
                  </span>
                </span>
                <ChevronDown className="w-4 h-4 shrink-0 text-soft transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-5 pb-5 border-t border-line pt-4">
                <PolicyDocument intro={CUSTOMER_PROTECTION.intro} sections={CUSTOMER_PROTECTION.sections} compact />
              </div>
            </details>

            {/* Refer & Earn: share a link, get credit when a friend's first order is delivered */}
            <ReferAndEarnCard signedIn={!!firebaseUser} onSignIn={() => setAuthModalOpen(true)} showToast={showToast} />

            <div className="space-y-6">
              <h2 className="text-xl font-display font-bold text-ink">
                My orders ({orders.length})
              </h2>

              {orders.length === 0 ? (
                <EmptyBox
                  icon={<Package />}
                  title="No orders yet"
                  text={firebaseUser ? 'Your orders and their tracking will be shown here.' : 'Your orders and their tracking will be shown here. Sign in to see the ones you placed before.'}
                  action={{ label: 'Start shopping', onClick: () => openType('ALL') }}
                />
              ) : (
                <div className="space-y-4">
                  {orders.map((order) => (
                    <div
                      key={order.id}
                      className="p-6 bg-white border border-line space-y-4 rounded-card"
                    >
                      {/* Live progress (the customer's orders update in real time) */}
                      <OrderTimeline order={order} />
                      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-line">
                        <div className="flex items-center gap-3 text-xs">
                          <span className="font-mono font-semibold text-sm text-ink">
                            {order.orderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-mute">
                            {order.createdAt.slice(0, 10)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-ink">
                            Status:{' '}
                            {order.status === 'PENDING' ? (
                              <span className="text-amber-800 font-semibold">
                                PENDING (Awaiting Payment)
                              </span>
                            ) : order.status === 'PENDING_CONFIRMATION' ? (
                              <span className="text-amber-800 font-semibold">
                                Order received · awaiting confirmation call
                              </span>
                            ) : order.status === 'CONFIRMED' ? (
                              <span className="text-emerald-800 font-semibold">
                                CONFIRMED (Processing &amp; Fulfillment)
                              </span>
                            ) : (
                              <span className="font-semibold">{order.status}</span>
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-mute">Payment:</span>
                            {order.paymentStatus === 'PAID' ? (
                              <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-semibold text-3xs rounded">
                                ✓ PAID · Verified &amp; Confirmed
                              </span>
                            ) : order.paymentStatus === 'PENDING_VERIFICATION' ? (
                              <span className="px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 font-semibold text-3xs rounded">
                                ⏳ PENDING VERIFICATION · Unpaid
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 bg-slate-100 text-slate-800 font-medium text-3xs rounded">
                                {order.paymentStatus}
                              </span>
                            )}
                            <span className="text-mute">({order.paymentMethod})</span>
                            {order.paymentReference && (
                              <span className="text-gold-deep font-mono font-semibold text-2xs">
                                Ref: {order.paymentReference}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="font-mono tabular-nums text-sm font-semibold text-ink text-right">
                          <span>{formatMoney(order.total)}</span>
                        </div>
                      </div>

                      {/* Prominent Payment Notice for unverified orders */}
                      {order.paymentStatus === 'PENDING_VERIFICATION' && (
                        <div className="p-3 bg-amber-50/90 border border-amber-300 text-xs text-amber-900 rounded space-y-1">
                          <div className="flex items-center justify-between font-semibold">
                            <span>⚠️ Payment Notice:</span>
                            <span className="text-3xs font-mono bg-amber-200 text-amber-900 px-2 py-0.5 rounded">
                              NOT CHARGED AUTOMATICALLY
                            </span>
                          </div>
                          <p className="text-2xs leading-relaxed">
                            No money was deducted from your account automatically. The order is <strong>PENDING</strong> and will be confirmed and prepared once the store verifies your payment.
                          </p>
                        </div>
                      )}

                      <div className="text-xs text-soft flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <span className="text-mute">Store: </span>
                          <strong className="text-ink font-semibold">{settings.storeName || 'Online Store'}</strong>
                          <span className="mx-2 text-black/20">|</span>
                          <span className="text-mute">Destination: </span>
                          {order.shippingAddressSummary || 'In-Boutique Collection'}
                        </div>
                        <div className="flex items-center gap-3">
                          {order.trackingNumber && (
                            <div className="font-mono">
                              Tracking: <strong>{order.trackingNumber}</strong>
                            </div>
                          )}
                          <span className="text-2xs text-soft font-mono">
                            Email updates sent to {order.customerEmail}
                          </span>
                        </div>
                      </div>

                      {/* Interactive International Shipping Quote Workflow Banner */}
                      {order.status === 'QUOTE_REQUESTED' && (
                        <div className="p-3 bg-amber-50 border border-amber-300 text-xs space-y-1 rounded-btn">
                          <div className="flex items-center justify-between">
                            <strong className="text-amber-950">Freight Quote Requested</strong>
                            <span className="text-3xs font-mono bg-amber-200 text-amber-900 px-2 py-0.5">UNDER REVIEW</span>
                          </div>
                          <p className="text-amber-900 text-2xs">
                            We are calculating the international shipping cost for your parcel. You will see the quote here.
                          </p>
                        </div>
                      )}

                      {order.status === 'QUOTE_READY' && (
                        <div className="p-4 bg-emerald-50 border border-emerald-600/40 text-xs space-y-3 rounded-btn">
                          <div className="flex items-center justify-between">
                            <strong className="text-emerald-950 font-medium">Formal Freight &amp; Customs Quote Ready</strong>
                            <span className="text-3xs font-mono bg-emerald-600 text-white px-2 py-0.5">ACTION REQUIRED</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-2xs bg-white p-3 border border-emerald-600/20 rounded-btn">
                            <div>Courier: <strong className="text-black block">{order.quoteCourier || 'DHL Express'}</strong></div>
                            <div>Customs: <strong className="text-black block">{order.quoteCustomsMode || 'DAP'}</strong></div>
                            <div>Delivery: <strong className="text-black block">{order.quoteEstimatedDays || '4–6 days'}</strong></div>
                            <div>Shipping Fee: <strong className="text-emerald-800 block">PKR {order.quoteAmount?.toLocaleString()}</strong></div>
                          </div>
                          {order.quoteAdminNotes && (
                            <p className="text-2xs text-soft italic">
                              Note: {order.quoteAdminNotes}
                            </p>
                          )}
                          <div className="flex items-center gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => acceptOrRejectShippingQuote(order.id, true)}
                              className="px-4 py-2 bg-brand text-white text-xs font-semibold cursor-pointer rounded-btn"
                            >
                              ✓ Accept Quote &amp; Proceed to Payment
                            </button>
                            <button
                              type="button"
                              onClick={() => acceptOrRejectShippingQuote(order.id, false)}
                              className="px-3 py-2 border border-rose-300 text-rose-800 text-xs font-medium cursor-pointer rounded-btn"
                            >
                              ✕ Decline Quote
                            </button>
                          </div>
                        </div>
                      )}

                      {order.status === 'QUOTE_ACCEPTED' && (
                        <div className="p-3 bg-blue-50 border border-blue-300 text-xs space-y-1 rounded-btn">
                          <strong className="text-blue-950">Freight Quote Accepted</strong>
                          <p className="text-blue-900 text-2xs">
                            Carrier: {order.quoteCourier || 'DHL Express'} ({order.quoteCustomsMode || 'DAP'}). Total balance: PKR {order.total?.toLocaleString()}. Payment remains {order.paymentStatus}. Please initiate bank wire or RAAST transfer to confirm shipment.
                          </p>
                        </div>
                      )}

                      {order.status === 'QUOTE_REJECTED' && (
                        <div className="p-3 bg-slate-100 border border-slate-300 text-xs text-slate-700 rounded-lg">
                          <strong>Freight Quote Declined</strong> — Order closed without charge.
                        </div>
                      )}

                      {/* Cancel within the free-cancel time, or ask the seller (src/services/cancelPolicy.ts) */}
                      <OrderCancelBox order={order} token={order.orderAccessToken || tokenForOrder(order.orderNumber)} onDone={(m) => showToast?.(m)} />

                      {/* Chat with the seller while the order runs (server/orderChat.ts) */}
                      <OrderChat mode="customer" orderNumber={order.orderNumber} token={order.orderAccessToken || tokenForOrder(order.orderNumber) || ''} />

                      {/* Order Fulfillment Stepper Timeline */}
                      <div className="grid grid-cols-5 gap-2 pt-2">
                        {(['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as const).map(
                          (step, idx) => {
                            const statusOrder = [
                              'PENDING',
                              'CONFIRMED',
                              'PROCESSING',
                              'PACKED',
                              'SHIPPED',
                              'OUT_FOR_DELIVERY',
                              'DELIVERED',
                            ];
                            const currentIdx = statusOrder.indexOf(order.status as any);
                            const stepIdx = statusOrder.indexOf(step);
                            const active = currentIdx >= stepIdx;
                            return (
                              <div key={step} className="space-y-1">
                                <div
                                  className={`h-1 w-full ${
                                    order.status === 'CANCELLED' || order.status === 'REFUNDED'
                                      ? 'bg-[#991B1B]/30'
                                      : active
                                      ? 'bg-ink'
                                      : 'bg-black/10'
                                  }`}
                                />
                                <span className="block text-3xs font-mono uppercase text-mute">
                                  0{idx + 1}. {step}
                                </span>
                              </div>
                            );
                          }
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {firebaseUser && (
              <AccountDeletionRow
                onOpen={() => {
                  setSubView('DELETE_ACCOUNT');
                  window.history.pushState({ inSite: true, y: 0 }, '', '/delete-account');
                  window.scrollTo({ top: 0 });
                }}
              />
            )}
          </div>
        )}

        {/* ======================== 6. WISHLIST VIEW ======================== */}
        {subView === 'WISHLIST' && wishlistOff && (
          <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-7 sm:py-12">
            <EmptyBox icon={<Heart />} title="The wishlist is closed for now" text="Your saved products are kept and come back when it opens again." action={{ label: 'Go to the shop', onClick: () => setSubView('HOME') }} />
          </div>
        )}
        {subView === 'WISHLIST' && !wishlistOff && (
          <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-7 sm:py-12 space-y-5 sm:space-y-8">
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink">
              My Wishlist ({wishlist.length})
            </h1>
            {wishlist.length === 0 ? (
              <EmptyBox icon={<Heart />} title="Your wishlist is empty" text="Press the heart on any product to save it here for later." action={{ label: 'Find something you like', onClick: () => openType('ALL') }} />
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-4 lg:gap-5">
                {products
                  .filter((p) => wishlist.includes(p.id))
                  .map((product) => (
                    <div
                      key={product.id}
                      data-pid={product.id}
                      className="p-2.5 sm:p-4 bg-white border border-line flex flex-col justify-between gap-3 sm:gap-4 rounded-card hover:shadow-lift transition-shadow"
                    >
                      <div>
                        <div
                          onClick={() => handleSelectProduct(product)}
                          className="aspect-square rounded-xl bg-mist mb-3 overflow-hidden cursor-pointer"
                        >
                          <ProductImage src={product.primaryImage} alt={product.name} />
                        </div>
                        <h3 className="text-[13px] sm:text-sm font-semibold text-ink leading-tight line-clamp-2 min-h-[2.5em]">{product.name}</h3>
                        <p className="text-xs font-mono tabular-nums text-soft mt-1">
                          <span className="block text-lg leading-tight font-bold text-ink">{formatMoney(product.price)}</span>
                          {product.stock} in stock
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => addToCart(product, 1)}
                          className="flex-1 py-2 bg-brand text-white text-xs font-semibold cursor-pointer rounded-btn"
                        >
                          Move to Bag
                        </button>
                        <button
                          onClick={() => toggleWishlist(product.id)}
                          aria-label={`Remove ${product.name}`}
                          className="p-2 border border-line-2 text-soft hover:text-ink cursor-pointer rounded-btn"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Welcome offer for first-time visitors, and real recent purchases */}
      <WelcomeOfferPopup
        settings={settings}
        onApply={async (code) => {
          const r = await applyCouponCode(code);
          showToast(r.success ? `Code ${code} will be used on your first order.` : `Use code ${code} at checkout.`);
        }}
      />
      <SocialProofToast
        enabled={settings.socialProofEnabled !== false}
        onOpen={(id) => {
          const p = products.find((x) => x.id === id);
          if (p) handleSelectProduct(p);
        }}
      />

      {/* Slide-Over Shopping Bag Drawer */}
      {cartDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
          <div className="w-full max-w-md bg-page h-full flex flex-col justify-between border-l border-line p-4 sm:p-6">
            <div className="flex items-center justify-between pb-4 border-b border-line">
              <h2 className="text-xl font-display font-bold text-ink">
                Shopping Bag ({cartCount})
              </h2>
              <div className="flex items-center gap-2">
                {cart.length > 0 && (
                  <button
                    onClick={clearCart}
                    className="px-2.5 py-1 border border-line-2 text-2xs text-soft hover:text-ink cursor-pointer rounded-btn"
                  >
                    Clear Bag
                  </button>
                )}
                <button
                  onClick={() => setCartDrawerOpen(false)}
                  aria-label="Close the bag"
                  className="w-9 h-9 -mr-1.5 rounded-full flex items-center justify-center text-soft hover:bg-mist-2 hover:text-ink transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-4 divide-y divide-line">
              {cart.length === 0 ? (
                <EmptyBox
                  plain
                  icon={<ShoppingBag />}
                  title="Your bag is empty"
                  text="Add products you like; they stay here until you order."
                  action={{
                    label: 'Start shopping',
                    onClick: () => {
                      setCartDrawerOpen(false);
                      openType('ALL');
                    },
                  }}
                />
              ) : (
                cart.map((item) => (
                  <div
                    key={`${item.productId}-${item.variantLabel}-${optionsKey(item.options)}`}
                    className="py-4 flex gap-4"
                  >
                    <div className="w-[72px] h-[72px] rounded-xl border border-line bg-mist shrink-0 overflow-hidden">
                      <ProductImage src={item.primaryImage} alt={item.name} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-[13px] leading-tight font-semibold text-ink line-clamp-2">
                          {item.name}
                        </h4>
                        <button
                          onClick={() => removeFromCart(item.productId, item.variantLabel, item.options)}
                          aria-label={`Remove ${item.name}`}
                          className="shrink-0 p-1.5 -mt-1.5 -mr-1.5 rounded-full text-mute hover:bg-mist-2 hover:text-sale transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-2xs text-mute mt-0.5">{item.variantLabel}</div>
                      {item.productType && (
                        <div className="mt-1 space-y-0.5">
                          <ProductTypeBadge type={item.productType} />
                          {item.options && (
                            <div className="text-2xs text-soft break-words">
                              {optionsSummary(item.productType, item.options, products.find((p) => p.id === item.productId)?.typeDetails)}
                            </div>
                          )}
                        </div>
                      )}
                      <div className="flex items-center justify-between mt-3">
                        <div className="flex items-center border border-line-2 bg-white rounded-full p-0.5">
                          <button
                            onClick={() =>
                              updateCartQuantity(
                                item.productId,
                                item.quantity - 1,
                                item.variantLabel,
                                item.options
                              )
                            }
                            aria-label="One less"
                            className="w-8 h-8 rounded-full flex items-center justify-center text-ink hover:bg-brand-tint hover:text-brand-2 transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="min-w-[1.75rem] text-center text-sm font-semibold font-mono tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() =>
                              updateCartQuantity(
                                item.productId,
                                item.quantity + 1,
                                item.variantLabel,
                                item.options
                              )
                            }
                            aria-label="One more"
                            className="w-8 h-8 rounded-full flex items-center justify-center text-ink hover:bg-brand-tint hover:text-brand-2 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="shrink-0 whitespace-nowrap text-[15px] leading-none font-mono tabular-nums font-bold text-right">
                          <div>{formatMoney(item.price * item.quantity)}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="pt-4 border-t border-line space-y-4">
                {/* Promotional Code Box */}
                {!codesOff && (
                <div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="Promo code"
                      className="flex-1 px-3 py-2 bg-white border border-line-2 text-xs font-mono uppercase"
                    />
                    <button
                      type="button"
                      disabled={checkingCode}
                      onClick={async () => {
                        setCheckingCode(true);
                        const res = await applyCouponCode(couponInput);
                        setCouponFeedback(res.message);
                        setCheckingCode(false);
                      }}
                      className="px-4 py-2 bg-brand text-white text-xs font-semibold cursor-pointer disabled:opacity-60 rounded-btn"
                    >
                      {checkingCode ? 'Checking...' : 'Apply'}
                    </button>
                  </div>
                  {(couponProblem || couponFeedback) && (
                    <div className="text-2xs text-soft mt-1 flex items-center justify-between gap-3" role="status">
                      <span className={couponProblem ? 'text-[#92400E]' : ''}>{couponProblem ? `${couponProblem} There is no discount now.` : couponFeedback}</span>
                      {appliedCoupon && (
                        <button
                          onClick={() => {
                            removeCoupon();
                            setCouponFeedback(null);
                          }}
                          className="underline text-[#991B1B] cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                </div>
                )}

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-soft">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatMoney(cartSubtotal)}</span>
                  </div>
                  {bundleUses.map((u) => (
                    <div key={u.id} className="flex justify-between gap-3 text-brand">
                      <span className="min-w-0 break-words">
                        Bundle: {u.name}
                        {u.times > 1 ? ` × ${u.times}` : ''}
                      </span>
                      <span className="font-mono tabular-nums whitespace-nowrap">-{formatMoney(u.off)}</span>
                    </div>
                  ))}
                  {couponAmount + creditAmount > 0 && (
                    <div className="flex justify-between text-brand">
                      <span>Discount{appliedCoupon && couponAmount > 0 ? ` (${appliedCoupon.code})` : ''}{creditAmount > 0 ? ' + referral credit' : ''}</span>
                      <span className="font-mono tabular-nums">-{formatMoney(couponAmount + creditAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-semibold text-ink pt-2 border-t border-line">
                    <span>Estimated Total</span>
                    <span className="font-mono tabular-nums text-right">
                      {formatMoney(Math.max(0, cartSubtotal - discountAmount))}
                      <LocalPrice pkr={Math.max(0, cartSubtotal - discountAmount)} />
                    </span>
                  </div>
                  <CurrencyNote />
                </div>

                <button
                  onClick={() => {
                    setCartDrawerOpen(false);
                    setConfirmedOrderNumber(null);
                    setCheckoutStep(0);
                    setSubView('CHECKOUT');
                  }}
                  disabled={storeClosed}
                  className="w-full py-4 bg-brand text-white text-sm font-bold hover:bg-brand-2 cursor-pointer rounded-btn disabled:opacity-40 disabled:pointer-events-none"
                >
                  {storeClosed ? ORDERS_CLOSED : 'Proceed to Checkout'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 8. Dedicated Store Policy & Order Tracking Pages */}
      {['REFUND_POLICY', 'TERMS', 'PRIVACY_POLICY', 'SHIPPING_POLICY', 'CONTACT_US', 'DELETE_ACCOUNT', 'ORDER_TRACKING'].includes(subView) && (
        <Suspense fallback={<div className="min-h-[50vh]" />}>
        <StorePolicyPages
          page={subView as PolicyPageType}
          settings={settings}
          initialOrderNumber={trackingOrderInput || confirmedOrderNumber || ''}
          initialPhone={customerPhone || ''}
          initialToken={trackingTokenInput || (trackingOrderInput ? '' : confirmedOrderAccessToken || '')}
          onOpenOrder={openOrderTracking}
          onSignIn={() => setAuthModalOpen(true)}
          onNavigate={(dest) => {
            if (dest === 'HOME' || dest === 'CATALOG') {
              setSubView(dest);
              window.history.pushState({ inSite: true, y: 0 }, '', dest === 'HOME' ? '/' : '/catalog');
            } else {
              setSubView(dest);
              window.history.pushState({ inSite: true, y: 0 }, '', storeRouteUrl(dest as StoreSubView, ''));
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
        </Suspense>
      )}

      {/* Quiet Editorial Footer */}
      <footer className="bg-brand-night text-white mt-14 sm:mt-20 pb-[var(--tabs)]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-11 sm:py-16 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-9 md:gap-10 text-xs">
          {/* Col 1: Store Brand & Direct WhatsApp */}
          <div className="col-span-2 md:col-span-1 space-y-4">
            <BrandLogo name={settings.storeName} tone="dark" size="lg" />
            <p className="text-white/60 leading-relaxed">
              Quality curated products, nationwide expedited delivery, and dedicated customer support. Operated with precision and care.
            </p>
          </div>

          {/* Col 2: Customer Policies & Legal */}
          <div className="space-y-2.5">
            <div className="text-sm font-semibold text-white">
              Customer Care &amp; Policies
            </div>
            <ul className="space-y-2 text-white/70">
              <li>
                <a href={sellerCenterUrl()} className="font-semibold text-gold hover:text-white transition-colors inline-block py-1">
                  Sell on {settings.storeName || 'My Store'} → Seller Center
                </a>
              </li>
              <li>
                <a href="/sell/dropshipping" className="inline-block hover:text-white transition-colors text-left py-1">
                  Dropshipping: sell without stock
                </a>
              </li>
              <li>
                <a href="/refund-policy" onClick={spaClick(() => { setSubView('REFUND_POLICY'); window.history.pushState({ inSite: true, y: 0 }, '', '/refund-policy'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="inline-block hover:text-white cursor-pointer transition-colors text-left py-1">
                  Refund &amp; Return Policy
                </a>
              </li>
              <li>
                <a href="/terms" onClick={spaClick(() => { setSubView('TERMS'); window.history.pushState({ inSite: true, y: 0 }, '', '/terms'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="inline-block hover:text-white cursor-pointer transition-colors text-left py-1">
                  Terms &amp; Conditions
                </a>
              </li>
              <li>
                <a href="/privacy-policy" onClick={spaClick(() => { setSubView('PRIVACY_POLICY'); window.history.pushState({ inSite: true, y: 0 }, '', '/privacy-policy'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="inline-block hover:text-white cursor-pointer transition-colors text-left py-1">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="/shipping-policy" onClick={spaClick(() => { setSubView('SHIPPING_POLICY'); window.history.pushState({ inSite: true, y: 0 }, '', '/shipping-policy'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="inline-block hover:text-white cursor-pointer transition-colors text-left py-1">
                  Shipping &amp; Delivery Policy
                </a>
              </li>
              <li>
                <a href="/contact" onClick={spaClick(() => { setSubView('CONTACT_US'); window.history.pushState({ inSite: true, y: 0 }, '', '/contact'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="inline-block hover:text-white cursor-pointer transition-colors text-left py-1">
                  Contact Us
                </a>
              </li>
            </ul>
          </div>

          {/* Col 3: Collections & Shopping */}
          <div className="space-y-2.5">
            <div className="text-sm font-semibold text-white">Categories</div>
            <ul className="space-y-1.5 text-white/60">
              {categories.map((c) => (
                <li key={c.id}>
                  <a
                    href={categoryPath(c.name)}
                    onClick={spaClick(() => {
                      setActiveCategory(c.name);
                      setSubView('CATALOG');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    })}
                    className="inline-block hover:text-white cursor-pointer transition-colors text-left py-1"
                  >
                    {c.name}
                  </a>
                </li>
              ))}
              <li className="pt-2">
                <PWAInstallButton variant="footer" />
              </li>
            </ul>
          </div>

          {/* Col 4: Helpline & Courier Logistics */}
          <div className="col-span-2 md:col-span-1 space-y-3">
            <div className="text-sm font-semibold text-white">
              Help &amp; couriers
            </div>
            <ul className="space-y-2 text-white/60">
              <li>
                <a
                  href={storeEmail ? `mailto:${storeEmail}` : undefined}
                  className="hover:text-white flex items-center gap-1.5 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-white/60 shrink-0" />
                  <span>{storeEmail || '\u00a0'}</span>
                </a>
              </li>
              {/* Only the number set in Admin → Settings → 05 (Helpline) */}
              {settings.helplinePhone?.trim() && (
                <li>
                  <a href={`tel:${settings.helplinePhone.replace(/[^\d+]/g, '')}`} className="hover:text-white flex items-center gap-1.5 transition-colors">
                    <Phone className="w-3.5 h-3.5 text-white/60 shrink-0" />
                    <span>{settings.helplinePhone}</span>
                  </a>
                </li>
              )}
              <li className="text-2xs text-white/60 pt-1">
                Nationwide Courier: TCS · Leopards · PostEx · Trax · M&amp;P
              </li>
              <li className="text-2xs text-white/60">
                Operating Hours: {settings.helplineHours || 'Mon–Sat: 9:00 AM – 9:00 PM'}
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar with Horizontal Policy Links */}
        <div className="max-w-[1400px] mx-auto px-6 py-6 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-4 text-2xs text-white/50">
          <span>© 2026 {settings.storeName}. All Rights Reserved.</span>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-5 text-white/60">
            <a href="/refund-policy" onClick={spaClick(() => { setSubView('REFUND_POLICY'); window.history.pushState({ inSite: true, y: 0 }, '', '/refund-policy'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="hover:text-white cursor-pointer">
              Refund Policy
            </a>
            <span>·</span>
            <a href="/terms" onClick={spaClick(() => { setSubView('TERMS'); window.history.pushState({ inSite: true, y: 0 }, '', '/terms'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="hover:text-white cursor-pointer">
              Terms &amp; Conditions
            </a>
            <span>·</span>
            <a href="/privacy-policy" onClick={spaClick(() => { setSubView('PRIVACY_POLICY'); window.history.pushState({ inSite: true, y: 0 }, '', '/privacy-policy'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="hover:text-white cursor-pointer">
              Privacy Policy
            </a>
            <span>·</span>
            <a href="/shipping-policy" onClick={spaClick(() => { setSubView('SHIPPING_POLICY'); window.history.pushState({ inSite: true, y: 0 }, '', '/shipping-policy'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="hover:text-white cursor-pointer">
              Shipping Policy
            </a>
            <span>·</span>
            <a href="/contact" onClick={spaClick(() => { setSubView('CONTACT_US'); window.history.pushState({ inSite: true, y: 0 }, '', '/contact'); window.scrollTo({ top: 0, behavior: 'smooth' }); })} className="hover:text-white cursor-pointer">
              Contact Us
            </a>
            {hasBlog && (
              <>
                <span>·</span>
                <a href="/blog" className="hover:text-white cursor-pointer">
                  Buying guides
                </a>
              </>
            )}
            {(consent.isActive('analytics') || consent.isActive('marketing')) && (
              <>
                <span>·</span>
                <button onClick={() => window.dispatchEvent(new Event('open-consent'))} className="hover:text-white cursor-pointer">
                  Cookie settings
                </button>
              </>
            )}
          </div>
        </div>
      </footer>

      {subView !== 'CHECKOUT' && <StoreTabs active={activeTab} bag={cartCount} saved={wishlist.length} onGo={goTab} covered={cartDrawerOpen} />}

      <ConsentNotice
        waiting={cartDrawerOpen}
        onPrivacy={() => {
          setSubView('PRIVACY_POLICY');
          window.history.pushState({ inSite: true, y: 0 }, '', '/privacy-policy');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />


      {/* ========================================================================= */}
      {/* 7.5. GUEST & MEMBER LIVE ORDER TRACKING MODAL */}
      {/* Accessible via /track?order=...&token=... or on-screen Tracking Link */}
      {/* ========================================================================= */}
      {isTrackingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-page border border-line shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto rounded-card">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-ink text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Package className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-semibold tracking-wide">Live Order Tracking & Status</h3>
                  <div className="text-3xs text-white/60">Courier & Verification Portal</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTrackingModalOpen(false)}
                className="text-white/60 hover:text-white cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6">
              {/* Search Form */}
              <div className="p-4 bg-white border border-line rounded space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-2xs font-semibold text-mute mb-1">
                      Order Reference (e.g. ORD-104928)
                    </label>
                    <input
                      type="text"
                      value={trackingOrderInput}
                      onChange={(e) => setTrackingOrderInput(e.target.value.toUpperCase())}
                      placeholder="ORD-XXXXXX"
                      className="w-full px-3 py-2 border border-line-2 text-xs font-mono uppercase bg-page"
                    />
                  </div>
                  <div>
                    <label className="block text-2xs font-semibold text-mute mb-1">
                      Access Token (for Guest Orders)
                    </label>
                    <input
                      type="text"
                      value={trackingTokenInput}
                      onChange={(e) => setTrackingTokenInput(e.target.value)}
                      placeholder="Token from confirmation or email"
                      className="w-full px-3 py-2 border border-line-2 text-xs font-mono bg-page"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={trackingLoading || !trackingOrderInput.trim()}
                    onClick={() => handleTrackOrder(trackingOrderInput, trackingTokenInput)}
                    className="px-5 py-2 bg-brand hover:bg-brand-2 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 rounded-btn"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {trackingLoading ? 'Searching...' : 'Locate Order'}
                  </button>
                </div>
              </div>

              {/* Error Alert */}
              {trackingError && (
                <div className="p-4 bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2 rounded-btn">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{trackingError}</span>
                </div>
              )}

              {/* Order Tracking Dossier */}
              {trackedOrder && (
                <div className="space-y-4">
                  <div className="p-4 bg-white border border-line rounded space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                      <div>
                        <div className="text-3xs text-gold-deep font-semibold">
                          Order Reference
                        </div>
                        <div className="text-lg font-mono font-bold text-ink">
                          {trackedOrder.orderNumber}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-1 text-2xs font-semibold rounded ${
                          trackedOrder.status === 'DELIVERED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : trackedOrder.status === 'SHIPPED'
                            ? 'bg-sky-100 text-sky-800'
                            : trackedOrder.status === 'CANCELLED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          Status: {trackedOrder.status}
                        </span>
                        <span className={`px-2.5 py-1 text-2xs font-semibold rounded ${
                          trackedOrder.paymentStatus === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          Payment: {trackedOrder.paymentStatus}
                        </span>
                      </div>
                    </div>

                    {trackedOrder.paymentMethod === 'CARD' && trackedOrder.checkoutId && (trackingTokenInput || confirmedOrderAccessToken) && (
                      <CardPaymentStatus
                        checkoutId={trackedOrder.checkoutId}
                        token={trackingTokenInput || confirmedOrderAccessToken || ''}
                        onPaid={() => {
                          if (trackedOrder.paymentStatus !== 'PAID') handleTrackOrder(trackedOrder.orderNumber, trackingTokenInput || confirmedOrderAccessToken || '');
                        }}
                      />
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono">
                      <div>
                        <span className="text-mute block">Payment Protocol:</span>
                        <strong className="text-ink">{trackedOrder.paymentMethod}</strong>
                        {trackedOrder.paymentReference && (
                          <div className="text-2xs text-gold-deep pt-0.5">
                            TID: {trackedOrder.paymentReference}
                          </div>
                        )}
                      </div>
                      <div>
                        <span className="text-mute block">Total Amount:</span>
                        <strong className="text-ink text-sm">
                          {trackedOrder.currency} {Number(trackedOrder.total).toLocaleString()}
                        </strong>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-mute block">Shipping Destination:</span>
                        <span className="text-ink">{trackedOrder.shippingAddressSummary}</span>
                      </div>
                      {trackedOrder.trackingNumber && (
                        <div className="sm:col-span-2 p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded">
                          <span className="font-semibold block">Courier Tracking:</span>
                          <span className="font-mono text-xs">
                            {trackedOrder.courierName || 'Courier'} — {trackedOrder.trackingNumber}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Order Items */}
                    {Array.isArray(trackedOrder.items) && trackedOrder.items.length > 0 && (
                      <div className="border-t border-line pt-3 space-y-2">
                        <div className="text-2xs font-semibold text-mute">
                          Ordered Items ({trackedOrder.items.length})
                        </div>
                        <div className="divide-y divide-black/[0.04]">
                          {trackedOrder.items.map((it: any, idx: number) => (
                            <div key={idx} className="py-2 flex items-center justify-between text-xs">
                              <div>
                                <span className="font-medium text-ink">{it.name}</span>
                                <span className="text-mute font-mono text-2xs ml-2">({it.sku})</span>
                              </div>
                              <div className="font-mono text-right">
                                <span>{it.quantity} × {trackedOrder.currency} {Number(it.price).toLocaleString()}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Cancel within the free-cancel time, or ask the seller (src/services/cancelPolicy.ts) */}
                    <div className="border-t border-line pt-3">
                      <OrderCancelBox
                        order={trackedOrder}
                        token={trackingTokenInput || confirmedOrderAccessToken || ''}
                        onDone={(m) => {
                          showToast?.(m);
                          handleTrackOrder(trackedOrder.orderNumber, trackingTokenInput || confirmedOrderAccessToken || '');
                        }}
                      />
                    </div>

                    {/* Chat with the seller (guests too: the order's token proves it is theirs) */}
                    <OrderChat
                      key={trackedOrder.orderNumber}
                      mode="customer"
                      orderNumber={trackedOrder.orderNumber}
                      token={trackingTokenInput || confirmedOrderAccessToken || tokenForOrder(trackedOrder.orderNumber) || ''}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 bg-white border-t border-line flex justify-end">
              <button
                type="button"
                onClick={() => setIsTrackingModalOpen(false)}
                className="px-5 py-2 bg-brand text-white text-xs font-semibold cursor-pointer hover:bg-brand-2 rounded-btn"
              >
                Close Tracking
              </button>
            </div>
          </div>
        </div>
      )}

      {/* (no floating help buttons: help is only the Helpline button next to the bag at the top) */}

      {/* "The seller answered your question" notice (questions asked from this phone) */}
      <QuestionAnswerNotifier />

      {/* Customer Helpline Drawer Modal (its code loads the first time it is opened, then stays) */}
      {helplineUsed.current && (
        <Suspense fallback={null}>
          <CustomerHelplineDrawer
            isOpen={isHelplineOpen}
            onClose={() => setIsHelplineOpen(false)}
            initialTab={helplineInitialTab}
            initialOrderNumber={helplineOrderNumber}
          />
        </Suspense>
      )}
    </div>
  );
};
