import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  askForNotifications,
  notificationsAllowed,
  notificationsBlocked,
  notificationsSupported,
  notify,
  onNotificationOpen,
  playChime,
  setSoundOn,
  soundOn,
  unlockSoundOnFirstTap,
} from '../services/sellerAlerts';
import { savedTab, useBackCloses, useTabHistory } from '../hooks/useTabHistory';
import { CourierBookBox } from './CourierBookBox';
import { SellerWalletPanel } from './SellerWalletPanel';
import { SellerProfitPanel } from './SellerProfitPanel';
import { courierApi } from '../services/courierClient';
import { shrinkToSquareJpeg } from '../services/imageShrink';
import {
  Store,
  Package,
  ShoppingCart,
  Wallet,
  UserCog,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Truck,
  MapPin,
  MessageSquare,
  Upload,
  Download,
  Camera,
  Copy,
  Search,
  Star,
  RotateCcw,
  Bot,
  MessageCircleQuestion,
  ShieldCheck,
  Trash2,
  TrendingUp,
  CheckCircle2,
  Tag,
  Users,
  Gift,
  Paintbrush,
  Pencil,
  ExternalLink,
  Lightbulb,
  ThumbsUp,
  ThumbsDown,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SellerAiAssistant } from './SellerAiAssistant';
import { SellerHelpButton, SellerHelpPanel } from './SellerHelpPanel';
import { QuestionsInbox, sellerWaitingQuestions } from './QuestionsInbox';
import { OrderChat } from './OrderChat';
import { SellerSocialLinks } from './SellerSocialLinks';
import { ProductInfoEditor } from './ProductInfoEditor';
import { SellerOnboardingWizard } from './SellerOnboardingWizard';
import { ProductShippingEditor, emptyShipping, shippingFormOf, type ShippingForm } from './ProductShippingEditor';
import { statedSize, type ProductInfo } from '../services/productInfo';
import { famousBrandIn } from '../services/brandRules';
import { CategoryPicker, VariantsEditor, type VariantRow } from './SellerListingFields';
import { groupOfCategory, suggestCategories } from '../data/productCategories';
import { DIRECT_SOURCE, SOURCE_APPS, isDirectSource, normalizeSource } from '../services/productSource';
import { fixLink, shrinkImage, checkPicture, mainPictureState, prepareMainPicture, useMainPicture, MAX_IMAGES } from './ProductMediaEditor';
import { ListingProblems, ListingQualityLine, ListingSide, ListingThumb, UnsavedListings, type UnsavedListing } from './ListingSide';
import { NAME_MAX, listingProblems, listingQuality, nameHints, type ListingDraft, type ListingField, type MainPicture } from '../services/listingQuality';
import { downloadCsv } from '../services/csvFile';
import { ordersCsvRows } from '../services/ordersCsv';
import { ShareProductButton, productShareUrl, shopShareUrl, storeOrigin } from './ShareProductButton';
import { PAYOUT_METHODS, type PayoutDetails, type SellerType } from '../services/vendorRules';
import { addressLine, type SellerAddressView } from '../services/sellerAddress';
import { ALL_WORLD_COUNTRIES } from '../services/addressAndPaymentVerification';
import { callingCodeOf } from '../services/intlAddress';
import { ShopCoachReport, type Coach } from './ShopCoachReport';
import { PolicyDocument } from './PolicyDocument';
import { CONDUCT_VERSION, REINSTATEMENT_FEE, SUPPLIER_CODE } from '../data/policies';
import { SELLER_CSV_TEMPLATE, matchPhotos, parseSellerCsv, sellerCsvAiPrompt, type SellerCsvRow } from '../services/sellerCsv';
import { ALL_PRODUCT_CATEGORIES } from '../data/productCategories';
import { useStore } from '../context/StoreContext';
import { auth } from '../lib/firebase';
import { AuthPanel } from './AuthPanel';
import { LoginStepUp } from './LoginStepUp';
import { PWAInstallButton } from './PWAInstallButton';
import { SellerAvatar } from './SellerAvatar';
import { BrandLogo } from './BrandLogo';
import { ProductMediaEditor } from './ProductMediaEditor';
import { formatPKR } from '../services/abstractions';
import type { Product, Order, SellerShop, SellerPrivate, SellerPayout } from '../types/store';
import { HelpDot } from './HelpDot';
import { Callout, Empty, FormSection, HowItWorks, Loading, MoreMenu, Panel, SegTabs, Stat, chipTone, sign, symbol, ui } from './SellerUi';
import { ProductTypeChosen, ProductTypeFields, ProductTypePicker, priceLabelFor, type DeliveryForm } from './SellerProductType';
import { ProductTypeBadge } from './ProductTypeIcon';
import { typeInfo, type ProductType, type ProductTypeDetails } from '../services/productTypes';
import { SellerShell } from './SellerShell';
import { SellerLanding } from './SellerLanding';
import { AdminAiKeysPanel } from './AdminAiKeysPanel';
import { VideoFixActions, VideoMakerModal } from './AiVideoMaker';
import { AiKeyNudge, askForAiKey } from './AiKeyNudge';
import { SellerTrafficTab } from './SellerTrafficTab';
import { SellerCodesTab } from './SellerCodesTab';
import { SellerBundlesTab } from './SellerBundlesTab';
import { SellerDesignTab } from './SellerDesignTab';
import { bundleOfOrder } from '../services/bundles';
import { HelperInvites, SellerHelpersTab } from './SellerHelpersTab';
import { PushSwitch } from './PushSwitch';
import { PUSH_CHANGED, keepPushAlive, pushIsOn, pushSupported, turnPushOn } from '../services/pushAlerts';
import { helperTabs, type HelperArea, type HelperInvite } from '../services/shopHelpers';
import { controlled, isOff, setShopOff, useOff } from '../services/functionSwitches';

// Seller Center (/seller): marketplace sellers apply, then manage their own products, orders,
// shipping/tracking and earnings. Everything goes through the /api/seller/* server routes.
//
// It opens instantly: the shop and product list from the last visit are shown at once (Firebase can
// take many seconds to restore a sign-in) and refreshed in the background.

const SELLER_TABS = ['DASHBOARD', 'TRAFFIC', 'BUNDLES', 'CODES', 'DESIGN', 'AI', 'PRODUCTS', 'ORDERS', 'RETURNS', 'EARNINGS', 'REVIEWS', 'QUESTIONS', 'MESSAGES', 'PROFILE', 'HELPERS', 'RULES'] as const;
type Tab = (typeof SELLER_TABS)[number];

type ThreadMessage = { id: string; from: 'SELLER' | 'ADMIN'; author: string; text: string; at: string };
type SellerThread = {
  id: string;
  subject: string;
  category: string;
  orderNumber?: string;
  status: 'OPEN' | 'ANSWERED' | 'CLOSED';
  startedBy: 'SELLER' | 'ADMIN';
  createdAt: string;
  lastMessageAt: string;
  lastFrom: 'SELLER' | 'ADMIN';
  lastMessagePreview: string;
  unreadForSeller: boolean;
  messageCount?: number;
  messages?: ThreadMessage[];
};
type NoticeSource = 'CUSTOMER' | 'ADMIN' | 'STORE' | 'COACH';
type StoreNotice = {
  id: string;
  title: string;
  body: string;
  level: 'INFO' | 'WARNING' | 'URGENT';
  createdAt: string;
  audience: string;
  source?: NoticeSource;
};
type SellerInbox = {
  threads: SellerThread[];
  notices: StoreNotice[];
  noticesReadAt: string;
  /** notices = from customers and the store team; coach = the AI coach's tips (kept off the bell) */
  unread: { threads: number; notices: number; coach?: number };
};
type SupplierItem = { productId: string; supplierName?: string; supplierSku?: string; supplierProductUrl?: string; supplierCostPrice?: number };
type SellerOrder = Order & {
  commissionAmount: number;
  commissionPercent: number;
  sellerEarning: number;
  payoutId: string | null;
  supplierItems?: SupplierItem[];
  supplierCost?: number;
  /** Own-courier COD: the seller collected the cash; storeDue went to their commission balance */
  cashWithSeller?: boolean;
  storeDue?: number;
  /** Packing steps after "Complete packing" (server/marketplace.ts POST /api/seller/orders/step) */
  fulfilment?: { LABEL?: string; READY?: string };
  /** After the parcel left: failed attempts and the way back (POST /api/seller/orders/delivery, courier check) */
  delivery?: {
    attempts?: { at: string; reason: string; by: 'SELLER' | 'COURIER' }[];
    returnStartedAt?: string;
    returnReason?: string;
    returnBy?: 'SELLER' | 'COURIER';
    returnReceivedAt?: string;
  };
};

// Every order sits in exactly one box, so the boxes always add up to the total (parcel count)
type ParcelBucket = 'OPEN' | 'ON_WAY' | 'RETURNING' | 'DELIVERED' | 'RETURNED' | 'CANCELLED';
const bucketOf = (o: SellerOrder): ParcelBucket => {
  if (o.status === 'DELIVERED') return 'DELIVERED';
  if (['RETURNED', 'REFUNDED'].includes(o.status)) return 'RETURNED';
  if (['CANCELLED', 'QUOTE_REJECTED', 'QUOTE_EXPIRED'].includes(o.status)) return 'CANCELLED';
  if (o.delivery?.returnStartedAt) return 'RETURNING';
  if (['SHIPPED', 'OUT_FOR_DELIVERY'].includes(o.status)) return 'ON_WAY';
  return 'OPEN';
};
const isReturning = (o: SellerOrder) => bucketOf(o) === 'RETURNING';

async function postOrderAction(o: SellerOrder, body: Record<string, any>, path = '/api/seller/orders/status') {
  await api(path, { method: 'POST', body: JSON.stringify({ orderId: o.id, ...body }) });
}
type ListProduct = Pick<Product, 'id' | 'sku' | 'name' | 'price' | 'stock' | 'category' | 'status' | 'primaryImage' | 'productType'> & {
  compareAtPrice?: number;
  adminHidden?: boolean;
  adminHiddenReason?: string;
  createdAt?: string;
  updatedAt?: string;
  /** How many pictures it has, and whether it has a video */
  pictures?: number;
  video?: boolean;
  variants?: unknown[];
};

// wa.me link with a ready message (Pakistani 03xx numbers become 923xx)
const whatsAppLink = (phone: string | undefined, text: string) => {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
};

const COURIERS = ['TCS', 'Leopards', 'PostEx', 'Trax', 'M&P', 'Call Courier', 'BlueEx', 'Swyft', 'Daewoo', 'Pakistan Post', 'Other'];
const OPEN_STATUSES = ['PENDING_CONFIRMATION', 'PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED'];
const PAGE_SIZE = 40;

async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  // Wait until Firebase has restored the saved sign-in, so the request carries the seller's token
  await auth.authStateReady();
  if (!auth.currentUser) throw Object.assign(new Error('Please sign in again.'), { code: 'SIGNED_OUT' });
  const token = await auth.currentUser.getIdToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  // Today's free AI uses are finished: ask the seller to add their own free AI key
  if (data?.code === 'AI_KEY_NEEDED' || data?.aiKeyNeeded) askForAiKey(data?.code === 'AI_KEY_NEEDED' ? data.error : data?.message);
  if (!res.ok) {
    // No answer from the store itself (e.g. the connection dropped): say so instead of a vague error
    const message =
      data?.error ||
      (res.status >= 500 || res.status === 0
        ? 'Could not reach the store right now (connection problem). Wait a minute and try again.'
        : res.status === 413
        ? 'The file is too large.'
        : 'Something went wrong. Please try again.');
    throw Object.assign(new Error(message), { code: data?.code });
  }
  return data as T;
}

// Uploads one product picture or video (sent as the raw file) and returns its URL
async function uploadMedia(file: Blob): Promise<string> {
  const { url } = await api<{ url: string }>('/api/seller/media/upload', {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  return url;
}

// ------------------------------------------------------------------ local cache (this device only)

const ME_CACHE_KEY = 'seller_me_cache_v1';
const PRODUCTS_CACHE_KEY = 'seller_products_cache_v1';
/** Listings that were started and not saved (this device only; without the private parts: source, cost, invoice, keys) */
const UNSAVED_KEY = 'seller_unsaved_listings_v1';

function readCache<T>(key: string, uid: string | undefined): T | null {
  if (!uid) return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    return parsed && parsed.uid === uid ? (parsed.data as T) : null;
  } catch {
    return null;
  }
}
function writeCache(key: string, uid: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify({ uid, data }));
  } catch {}
}
function clearSellerCache() {
  try {
    localStorage.removeItem(ME_CACHE_KEY);
    localStorage.removeItem(PRODUCTS_CACHE_KEY);
  } catch {}
}

// Orders and earnings stay in memory while the app is open, so switching tabs is instant
const memo: {
  coach?: Coach;
  orders?: SellerOrder[];
  earnings?: { summary: any; commissionPercent: number; payouts: SellerPayout[]; charges?: any[]; escrowDays?: number };
} = {};

const inputCls = ui.input;
const labelCls = ui.fieldLabel;

const statusLabel: Record<string, string> = {
  PENDING_CONFIRMATION: 'New order',
  PENDING: 'New order',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
  REFUNDED: 'Refunded',
};

const statusTone = (s: string) =>
  s === 'DELIVERED'
    ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
    : ['CANCELLED', 'RETURNED', 'REFUNDED'].includes(s)
    ? 'bg-rose-100 text-rose-900 border-rose-400'
    : ['SHIPPED', 'OUT_FOR_DELIVERY'].includes(s)
    ? 'bg-sky-100 text-sky-900 border-sky-400'
    : 'bg-amber-100 text-amber-900 border-amber-400';

// True while a helper of the shop is signed in (server/shopHelpers.ts): buttons that only the owner may use are not shown
const HelperMode = React.createContext(false);

export const SellerCenterView: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    authReady,
    emailVerified,
    refreshAccount,
    resendVerificationEmail,
    signOut,
    settings,
    categories,
    showToast,
    stepUpOk,
  } = useStore();
  const storeName = settings.storeName || 'My Store';
  // The signed-in user, or the one remembered from the last visit while Firebase restores the sign-in
  const uid = firebaseUser?.uid || userProfile?.uid;

  type Off = { id: string; name: string }[];
  type Me = { seller: SellerShop | null; commissionPercent: number | null; helper?: { areas: HelperArea[] } | null; off?: Off };
  const cachedMe = readCache<Me>(ME_CACHE_KEY, uid);
  const [seller, setSeller] = useState<SellerShop | null>(cachedMe?.seller || null);
  const [commissionPercent, setCommissionPercent] = useState<number | null>(cachedMe?.commissionPercent ?? null);
  const [sellerPrivate, setSellerPrivate] = useState<SellerPrivate | null>(null);
  // Set when this person helps the shop of somebody else, and what they may do there
  const [helper, setHelper] = useState<{ areas: HelperArea[] } | null>(cachedMe?.helper || null);
  const [invites, setInvites] = useState<HelperInvite[]>([]);
  // Functions the store switched off for all shops or this one (Admin → Control): hidden here, refused by the server
  const [switchedOff, setSwitchedOff] = useState<Off>(cachedMe?.off || []);
  const takeOff = useCallback((list: unknown) => {
    const next: Off = Array.isArray(list) ? list.filter((x) => x?.id && x?.name) : [];
    setSwitchedOff((cur) => (cur.length === next.length && cur.every((x, i) => x.id === next[i].id) ? cur : next));
  }, []);
  useEffect(() => setShopOff(switchedOff.map((x) => x.id)), [switchedOff]);
  const newShopsOff = useOff('seller.apply');
  const [loadingMe, setLoadingMe] = useState(!cachedMe);
  // The registration form shows only after the store has answered "no shop for this account" (before,
  // it showed while the answer was still on its way, and stayed on a slow or broken connection)
  const [meCheckedFor, setMeCheckedFor] = useState<string | null>(cachedMe ? uid || null : null);
  const [meError, setMeError] = useState('');
  const [slowMe, setSlowMe] = useState(false);
  const meTries = useRef(0);
  // A refresh opens the same tab again
  const [tab, setTab] = useState<Tab>(() => savedTab<Tab>('seller_center_tab', (t) => SELLER_TABS.includes(t as Tab), 'DASHBOARD'));
  // The phone's back button goes to the previous tab
  useTabHistory(tab, setTab, (t) => SELLER_TABS.includes(t as Tab), 'seller_center_tab');

  const loadMe = useCallback(async () => {
    if (!uid) {
      setSeller(null);
      setLoadingMe(false);
      return;
    }
    // Just signed in on this phone before: show the shop from the saved copy at once
    const saved = readCache<Me>(ME_CACHE_KEY, uid);
    if (saved?.seller) {
      setSeller(saved.seller);
      setCommissionPercent(saved.commissionPercent ?? null);
      setHelper(saved.helper || null);
      setMeCheckedFor(uid);
    }
    setMeError('');
    if (!saved?.seller) setLoadingMe(true);
    try {
      const data = await api('/api/seller/me');
      setSeller(data.seller);
      setSellerPrivate(data.privateData);
      setCommissionPercent(data.commissionPercent);
      setHelper(data.helper || null);
      setInvites(data.invites || []);
      takeOff(data.off);
      setMeCheckedFor(uid);
      meTries.current = 0;
      writeCache(ME_CACHE_KEY, uid, { seller: data.seller, commissionPercent: data.commissionPercent, helper: data.helper || null, off: data.off || [] });
    } catch (err: any) {
      if (err.code === 'SIGNED_OUT') {
        setSeller(null);
        clearSellerCache();
      } else if (!saved?.seller) {
        // No answer (slow or broken connection): never the registration form; try again by itself
        setMeError(err.message || 'Could not reach the store right now.');
        if (meTries.current++ < 3) setTimeout(() => loadMeRef.current(), 4000 * meTries.current);
      } else {
        showToast(err.message);
      }
    } finally {
      setLoadingMe(false);
    }
  }, [uid, showToast, takeOff]);
  const loadMeRef = useRef(loadMe);
  loadMeRef.current = loadMe;
  // A slow connection: say so while Seller Center opens
  useEffect(() => {
    if (!uid || seller || meCheckedFor === uid) return setSlowMe(false);
    const t = setTimeout(() => setSlowMe(true), 6000);
    return () => clearTimeout(t);
  }, [uid, seller, meCheckedFor]);

  // Seller login check (captcha / email code) when the server has it switched on
  const [sellerCheckRequired, setSellerCheckRequired] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    fetch('/api/auth/step-up/config')
      .then((r) => r.json())
      .then((c) => setSellerCheckRequired(Boolean(c.sellerRequired)))
      .catch(() => setSellerCheckRequired(false));
  }, []);
  const needsLoginCheck = Boolean(firebaseUser && sellerCheckRequired && !stepUpOk);

  useEffect(() => {
    if (authReady && sellerCheckRequired !== undefined && !needsLoginCheck) loadMe();
  }, [authReady, loadMe, sellerCheckRequired, needsLoginCheck]);

  // Messages with the store and store notices; checked every minute while the app is open
  const [inbox, setInbox] = useState<SellerInbox | null>(null);
  const allowed = helper ? helperTabs(helper.areas) : null;
  const seesOrders = !allowed || allowed.includes('ORDERS');
  const seesCustomers = !allowed || allowed.includes('QUESTIONS');
  const isHelper = Boolean(helper);
  const loadInbox = useCallback(async () => {
    if (!isHelper) {
      try {
        setInbox(await api<SellerInbox>('/api/seller/inbox'));
      } catch {
        // keep what is shown; the next check will try again
      }
    }
    if (!seesCustomers) return;
    // New reviews / likes (served from the cached seller record, no extra database read)
    api('/api/seller/activity')
      .then((d) => setActivityUnread(Number(d.activityUnread) || 0))
      .catch(() => {});
  }, [isHelper, seesCustomers]);
  const [activityUnread, setActivityUnread] = useState(0);
  const clearActivity = useCallback(() => setActivityUnread(0), []);
  const approved = seller?.status === 'APPROVED';
  useEffect(() => {
    if (!authReady || !approved) return;
    loadInbox();
    const t = setInterval(() => document.visibilityState === 'visible' && loadInbox(), 60_000);
    return () => clearInterval(t);
  }, [authReady, approved, loadInbox]);
  const unreadTotal = (inbox?.unread.threads || 0) + (inbox?.unread.notices || 0);

  // The ring: new orders and new customer chat messages play a chime (and a phone notification when
  // allowed). Checked every 45 s, also while the app is in the background (browsers slow that to ~1/min).
  const [alerts, setAlerts] = useState<{ chats: number; newOrders: number } | null>(null);
  const [sound, setSound] = useState(soundOn);
  // Help (top bar): every way to get help; it can open Messages → Store with a new message ready
  const [helpOpen, setHelpOpen] = useState(false);
  const [openStore, setOpenStore] = useState<{ key: number; compose: boolean } | null>(null);
  const lastAlerts = useRef<{ chats: number; newOrders: number } | null>(null);
  const checkAlerts = useCallback(async () => {
    try {
      const d = await api<{ chats: number; chatOrders: number; newOrders: number; off?: Off }>('/api/seller/alerts');
      if (d.off) takeOff(d.off);
      const prev = lastAlerts.current;
      lastAlerts.current = { chats: d.chats, newOrders: d.newOrders };
      setAlerts({ chats: d.chats, newOrders: d.newOrders });
      if (!prev) return; // first check: nothing "new" yet
      const moreOrders = d.newOrders > prev.newOrders;
      const moreChats = d.chats > prev.chats;
      if (!moreOrders && !moreChats) return;
      if (soundOn()) playChime(moreOrders ? 'order' : 'message');
      if (moreOrders) {
        const n = d.newOrders - prev.newOrders;
        showToast(`🔔 ${n} new order${n > 1 ? 's' : ''}!`);
        notify('🛍️ New order', `You have ${d.newOrders} order${d.newOrders > 1 ? 's' : ''} to confirm.`, 'ORDERS');
      }
      if (moreChats) {
        showToast('💬 A customer sent you a message.');
        notify('💬 New customer message', 'Open Orders to reply in the order chat.', 'ORDERS');
      }
    } catch {
      // the next check will try again
    }
  }, [showToast]);
  useEffect(() => {
    if (!authReady || !approved || !seesOrders) return;
    unlockSoundOnFirstTap();
    checkAlerts();
    const t = setInterval(checkAlerts, 45_000);
    const back = () => document.visibilityState === 'visible' && checkAlerts();
    document.addEventListener('visibilitychange', back);
    const off = onNotificationOpen((t) => setTab(t as Tab));
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', back);
      off();
    };
  }, [authReady, approved, seesOrders, checkAlerts]);
  const ordersBadge = (alerts?.newOrders || 0) + (alerts?.chats || 0);

  // Unanswered customer questions (badge on "Questions"); checked once when Seller Center opens
  const [questionsWaiting, setQuestionsWaiting] = useState(0);
  useEffect(() => {
    if (!authReady || !approved || !seesCustomers) return;
    sellerWaitingQuestions()
      .then(setQuestionsWaiting)
      .catch(() => {});
  }, [authReady, approved, seesCustomers]);

  const handleSignOut = async () => {
    clearSellerCache();
    delete memo.orders;
    delete memo.earnings;
    await signOut();
  };

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-page text-ink">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-line">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <BrandLogo name={storeName} size="sm" />
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-brand text-white text-3xs font-bold shrink-0">
              Seller Center
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a href={`${storeOrigin()}/`} className="text-xs font-semibold text-ink-2 hover:bg-mist px-3 py-1.5 rounded-lg hidden sm:inline">
              View store
            </a>
            <PWAInstallButton />
            {uid && (
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3 py-1.5 rounded-lg border border-line text-xs font-semibold flex items-center gap-1 cursor-pointer hover:bg-mist"
              >
                <LogOut className="w-3.5 h-3.5" /> Logout
              </button>
            )}
          </div>
        </div>
      </header>
      {children}
    </div>
  );

  if (needsLoginCheck) return <LoginStepUp portal="SELLER" />;

  if (!authReady || (uid && !seller && (loadingMe || meCheckedFor !== uid))) {
    return shell(
      <div className="p-10 text-center text-sm text-soft space-y-3">
        {meError && !loadingMe ? (
          <>
            <p className="font-semibold text-ink">Seller Center could not open: {meError}</p>
            <p>Internet slow ya band lag raha hai. Connection check karein aur dobara koshish karein.</p>
            <button
              type="button"
              onClick={() => {
                meTries.current = 0;
                loadMe();
              }}
              className={ui.primary}
            >
              Try again
            </button>
          </>
        ) : (
          <>
            <p>Opening Seller Center...</p>
            {slowMe && <p className="text-xs">Internet slow lag raha hai, thora intezar karein…</p>}
          </>
        )}
      </div>
    );
  }

  if (!uid) {
    // Seller app home page: offers, benefits, how it works, FAQ, with the sign-up / login box
    return shell(
      <>
      {newShopsOff && <p className="mx-auto max-w-6xl px-4 pt-4 text-sm font-semibold text-amber-950" data-new-shops-closed>New shops are not accepted at the moment. If you have a shop, please log in below.</p>}
      <SellerLanding
        authPanel={
          <AuthPanel
            title="Seller login / new account"
            subtitle="Step 1 of 5: create your account (or sign in). Then 4 short steps for your shop, ID, payout and review."
            allowSignup
            strongPassword
          />
        }
      />
      </>
    );
  }

  if (!seller || seller.status === 'REJECTED') {
    return shell(
      <>
      <HelperInvites api={api} invites={invites} onAnswered={loadMe} showToast={showToast} />
      {newShopsOff ? (
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-2" data-new-shops-closed>
          <h1 className="text-[22px] font-bold tracking-tight">New shops are not accepted at the moment</h1>
          <p className="text-sm text-soft">Please come back later. {storeName} opens applications again here.</p>
        </div>
      ) : (
      <SellerOnboardingWizard
        uid={uid}
        storeName={storeName}
        rejectedReason={seller?.status === 'REJECTED' ? seller.statusReason || 'Your application was not accepted.' : ''}
        emailVerified={emailVerified}
        onResendVerification={async () => {
          const r = await resendVerificationEmail();
          showToast(r.ok ? 'Verification email sent.' : r.message || 'Could not send the email.');
        }}
        onRecheck={async () => {
          await refreshAccount();
          await loadMe();
        }}
        defaultName={firebaseUser?.displayName || userProfile?.name || ''}
        onSubmitted={loadMe}
      />
      )}
      </>
    );
  }

  if (seller.status === 'PENDING') {
    return shell(
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className={`${ui.card} p-8 text-center space-y-4`}>
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 flex items-center justify-center text-amber-800">{symbol('⏳', 'w-7 h-7')}</div>
          <h1 className="text-[22px] font-bold tracking-tight">Your application is under review</h1>
          <p className="text-[13px] text-soft">
            We have received the application for <strong>{seller.shopName}</strong>. The {storeName} team will review and approve it. Once approved you
            can start adding products here.
          </p>
          <button type="button" onClick={loadMe} className={ui.secondary}>
            <RefreshCw className="w-3.5 h-3.5" /> Check again
          </button>
        </div>
      </div>
    );
  }

  if (seller.status === 'SUSPENDED') {
    return shell(
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <h1 className="text-[22px] font-bold tracking-tight">
          Your seller account is {(seller as any).permanentlySuspended ? 'permanently suspended' : 'suspended'}
        </h1>
        <p className="text-sm text-soft">{seller.statusReason || `Please contact ${storeName} for more information.`}</p>
        {(seller as any).suspensionCause === 'RATING' && (
          <div className="p-4 bg-amber-50 border border-amber-300 text-amber-950 text-sm text-left space-y-2 rounded-btn">
            <p>
              <strong>All your payments are frozen</strong> while the account is suspended.
            </p>
            {(seller as any).reinstatementUsed || (seller as any).permanentlySuspended ? (
              <p>You have already used your one reinstatement, so this account cannot be restored again.</p>
            ) : (
              <p>
                You can restore your account <strong>once</strong> by paying a reinstatement fee of{' '}
                <strong>PKR {REINSTATEMENT_FEE.toLocaleString('en-PK')}</strong>. Your rating then starts fresh, your products return to
                the store and your payments are unfrozen. If your rating falls below 3.0 again, the suspension becomes permanent.
                Contact {storeName} on WhatsApp or by message to arrange it.
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: any; badge?: number }[] = [
    { id: 'DASHBOARD', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'TRAFFIC', label: 'Traffic', icon: TrendingUp },
    { id: 'BUNDLES', label: 'Bundles', icon: Gift },
    { id: 'CODES', label: 'Discount codes', icon: Tag },
    { id: 'DESIGN', label: 'Shop look', icon: Paintbrush },
    { id: 'AI', label: 'AI Assistant', icon: Bot },
    { id: 'ORDERS', label: 'Orders', icon: ShoppingCart, badge: ordersBadge },
    { id: 'PRODUCTS', label: 'Products', icon: Package },
    { id: 'RETURNS', label: 'Returns', icon: RotateCcw },
    { id: 'EARNINGS', label: 'Earnings', icon: Wallet },
    { id: 'REVIEWS', label: 'Reviews', icon: Star, badge: activityUnread },
    { id: 'QUESTIONS', label: 'Questions', icon: MessageCircleQuestion, badge: questionsWaiting },
    { id: 'MESSAGES', label: 'Messages', icon: MessageSquare, badge: unreadTotal },
    { id: 'PROFILE', label: 'Profile', icon: UserCog },
    { id: 'HELPERS', label: 'Helpers', icon: Users },
  ];
  const urgentNotice = inbox?.notices.find((n) => n.level === 'URGENT' && String(n.createdAt) > inbox.noticesReadAt);

  // Every seller accepts the current Supplier Code of Conduct before using Seller Center
  if ((seller as any).conductVersion !== CONDUCT_VERSION) {
    if (helper) {
      return shell(
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-2">
          <h1 className="text-[22px] font-bold tracking-tight">The owner has to do something first</h1>
          <p className="text-sm text-soft">{seller.shopName} has not accepted the new seller rules yet. Please tell the owner of the shop.</p>
        </div>
      );
    }
    return shell(
      <ConductGate
        shopName={seller.shopName}
        onAccepted={(version) => {
          const next = { ...seller, conductVersion: version } as SellerShop;
          setSeller(next);
          writeCache(ME_CACHE_KEY, uid, { seller: next, commissionPercent });
        }}
      />
    );
  }

  // Each page's title, one-line explanation and "?" guide (shown in the page header)
  const PAGES: Record<string, { title: string; description: string; help?: string }> = {
    DASHBOARD: { title: 'Dashboard', description: '', help: 'seller.tab.DASHBOARD' },
    TRAFFIC: { title: 'Traffic', description: 'How many people visit your shop, and whether visits, orders and sales are going up or down.', help: 'seller.tab.TRAFFIC' },
    ORDERS: { title: 'Orders', description: 'Confirm, pack, ship and deliver your orders.', help: 'seller.tab.ORDERS' },
    RETURNS: { title: 'Returns', description: 'Return requests from customers and your side of the story.', help: 'seller.tab.RETURNS' },
    PRODUCTS: { title: 'Products', description: 'Add, edit and bulk-upload the products of your shop.', help: 'seller.tab.PRODUCTS' },
    REVIEWS: { title: 'Reviews', description: 'Your rating, customer reviews, likes and dislikes.', help: 'seller.tab.REVIEWS' },
    QUESTIONS: { title: 'Questions', description: 'Customers ask about your products; your answers show to everyone.', help: 'seller.tab.QUESTIONS' },
    MESSAGES: { title: 'Messages', description: 'Customers, the store team and the AI coach, each in its own box.', help: 'seller.tab.MESSAGES' },
    EARNINGS: { title: 'Earnings & payouts', description: 'What you earned on each order and what was paid to you.', help: 'seller.tab.EARNINGS' },
    HELPERS: { title: 'Helpers', description: 'People who work in your shop with their own login.', help: 'seller.tab.HELPERS' },
    BUNDLES: { title: 'Bundles', description: 'Your own products together at one lower price, so customers buy more at once.', help: 'seller.tab.BUNDLES' },
    DESIGN: { title: 'Shop look', description: 'Your colour, a welcome text, your best products first and your own pages.', help: 'seller.tab.DESIGN' },
    CODES: { title: 'Discount codes', description: 'Your own codes for your own products, to bring customers back.', help: 'seller.tab.CODES' },
    AI: { title: 'AI Assistant', description: 'Ask about your shop, get descriptions written and fixes suggested.', help: 'seller.tab.AI' },
    PROFILE: { title: 'Profile & payout', description: '', help: 'seller.tab.PROFILE' },
    RULES: { title: 'Seller rules', description: 'The rules every shop on the marketplace follows.', help: 'seller.tab.RULES' },
  };
  const byId = Object.fromEntries(tabs.map((t) => [t.id, t]));
  const offIds = new Set(switchedOff.map((x) => x.id));
  const hiddenTabs = new Set<string>([
    ...(offIds.has('seller.traffic') ? ['TRAFFIC'] : []),
    ...(offIds.has('seller.bundles') ? ['BUNDLES'] : []),
    ...(offIds.has('seller.codes') ? ['CODES'] : []),
    ...(offIds.has('seller.design') ? ['DESIGN'] : []),
    ...(offIds.has('seller.assistant') && offIds.has('seller.aiKeys') ? ['AI'] : []),
  ]);
  const groups = [
    { label: 'Overview', tabs: [byId.DASHBOARD, byId.TRAFFIC] },
    { label: 'Sales', tabs: [byId.ORDERS, byId.RETURNS] },
    { label: 'Catalog', tabs: [byId.PRODUCTS] },
    { label: 'Customers', tabs: [byId.REVIEWS, byId.QUESTIONS, byId.MESSAGES] },
    { label: 'Finance', tabs: [byId.EARNINGS] },
    { label: 'Growth', tabs: [byId.BUNDLES, byId.CODES, byId.DESIGN, byId.AI] },
    { label: 'Account', tabs: [byId.PROFILE, byId.HELPERS, { id: 'RULES', label: 'Seller rules', icon: ShieldCheck }] },
  ]
    .map((g) => ({ ...g, tabs: g.tabs.filter((t) => !hiddenTabs.has(t.id) && (!allowed || allowed.includes(t.id))) }))
    .filter((g) => g.tabs.length);
  // A helper opens on the first page they may use (the saved page may be the owner's)
  const page = (hiddenTabs.has(tab) ? allowed?.find((t) => !hiddenTabs.has(t)) || 'DASHBOARD' : !allowed || allowed.includes(tab) ? tab : allowed[0]) as Tab;
  const leaveShop = async () => {
    if (!window.confirm(`Stop helping ${seller.shopName}? You need a new invitation to come back.`)) return;
    try {
      await api('/api/seller/helper-leave', { method: 'POST' });
      clearSellerCache();
      delete memo.orders;
      setSeller(null);
      setHelper(null);
      await loadMe();
    } catch (err: any) {
      showToast(err.message);
    }
  };
  const followers = Number((seller as any).followers) || 0;

  return (
    <HelperMode.Provider value={isHelper}>
    <SellerShell
      helper={isHelper}
      storeName={storeName}
      shopName={seller.shopName}
      shopLogo={seller.logoUrl || firebaseUser?.photoURL}
      shopUrl={shopShareUrl(seller.id || uid)}
      shopId={(seller as any).vendorId || ''}
      storeUrl={`${storeOrigin()}/`}
      subtitle={
        <>
          {helper ? 'You help this shop' : `Commission ${commissionPercent ?? 0}%`} · {seller.city}
          {followers > 0 ? ` · ${followers.toLocaleString('en-PK')} ${followers === 1 ? 'follower' : 'followers'}` : ''}
        </>
      }
      groups={groups}
      mobileTabs={allowed ? allowed.slice(0, 4) : ['DASHBOARD', 'ORDERS', 'PRODUCTS', 'MESSAGES']}
      active={page}
      onTab={(id) => setTab(id as Tab)}
      page={PAGES[page] || PAGES.DASHBOARD}
      unread={unreadTotal}
      topExtra={
        <>
        {/* Help: every way to get help in one place (AI, store team, WhatsApp, e-mail, rules) */}
        {!helper && <SellerHelpButton onClick={() => setHelpOpen(true)} unread={inbox?.unread.threads || 0} />}
        <button
          type="button"
          aria-label={sound ? 'Turn the order bell sound off' : 'Turn the order bell sound on'}
          title={sound ? 'Bell sound on (tap to turn off)' : 'Bell sound off (tap to turn on)'}
          onClick={() => {
            const next = !sound;
            setSoundOn(next);
            setSound(next);
            if (next) playChime('message');
            showToast(next ? 'Bell sound on' : 'Bell sound off');
          }}
          className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-mist cursor-pointer text-[17px]"
        >
          {sound ? <Volume2 className="w-[18px] h-[18px]" /> : <VolumeX className="w-[18px] h-[18px] text-mute" />}
        </button>
        </>
      }
      onSignOut={handleSignOut}
      banner={
        helper ? (
          <div className="w-full p-3 rounded-xl text-xs border bg-sky-50 border-sky-200 text-sky-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              You help <strong>{seller.shopName}</strong>. The owner sees every change you make. <HelpDot id="seller.helper.invite" />
            </span>
            <button type="button" onClick={leaveShop} className="font-semibold underline cursor-pointer">
              Stop helping
            </button>
          </div>
        ) : tab !== 'MESSAGES' && unreadTotal > 0 ? (
          <button
            type="button"
            onClick={() => setTab('MESSAGES')}
            className={`w-full p-3 rounded-xl text-left text-xs border cursor-pointer ${
              urgentNotice ? 'bg-rose-50 border-rose-300 text-rose-950' : 'bg-sky-50 border-sky-200 text-sky-950'
            }`}
          >
            {urgentNotice ? (
              <>
                <strong>Urgent notice from the store:</strong> {urgentNotice.title} — tap to read.
              </>
            ) : (
              <>
                You have <strong>{unreadTotal}</strong> new {unreadTotal === 1 ? 'message / notice' : 'messages / notices'} from the
                store. Tap to read.
              </>
            )}
          </button>
        ) : null
      }
    >
      {switchedOff.length > 0 && (
        <div role="status" data-switched-off className="w-full p-3 rounded-xl text-xs border bg-amber-50 border-amber-200 text-amber-950">
          <strong>Switched off by the store for now:</strong> {switchedOff.map((x) => x.name).join(' · ')}. Questions? Please write to the store.
        </div>
      )}
      {/* Asks shops without their own free AI key to add one (welcome step + when the free uses run out) */}
      {!helper && !offIds.has('seller.aiKeys') && (
      <AiKeyNudge
        onAddKey={() => {
          setTab('AI');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      )}
      {(page === 'DASHBOARD' || page === 'ORDERS') && <AlertsSetupCard />}
      {page === 'DASHBOARD' && <DashboardTab onGo={setTab} seller={seller} />}
      {page === 'HELPERS' && <SellerHelpersTab api={api} shopName={seller.shopName} showToast={showToast} />}
      {page === 'ORDERS' && <OrdersTab refreshKey={`${alerts?.newOrders || 0}-${alerts?.chats || 0}`} />}
      {page === 'PRODUCTS' && (
        <ProductsTab
          uid={uid}
          categoryNames={categories.map((c) => c.name)}
          shipsFrom={String(seller?.shipsFromCountry || seller?.warehouseCountry || seller?.countryCode || 'PK').toUpperCase()}
          commission={helper ? null : commissionPercent}
        />
      )}
      {page === 'TRAFFIC' && <SellerTrafficTab api={api} shopUrl={shopShareUrl(seller.id || uid)} />}
      {page === 'BUNDLES' && <SellerBundlesTab api={api} showToast={showToast} />}
      {page === 'DESIGN' && uid && <SellerDesignTab api={api} sellerId={uid} showToast={showToast} />}
      {page === 'CODES' && <SellerCodesTab api={api} shopName={seller.shopName} shopUrl={shopShareUrl(seller.id || uid)} showToast={showToast} />}
      {page === 'EARNINGS' && <EarningsTab />}
      {page === 'RETURNS' && <ReturnsTab />}
      {page === 'AI' && (
        <div className="space-y-4">
          {/* The seller's own free Gemini keys (shown first): their AI work uses these first */}
          {!offIds.has('seller.aiKeys') && (
          <div className="bg-white">
            <AdminAiKeysPanel apiBase="/api/seller/ai-keys" forSeller />
          </div>
          )}
          <SellerAiAssistant
            shopName={seller.shopName}
            call={api}
            onGo={(t) => setTab(t as Tab)}
            onChanged={() => {
              delete memo.coach;
              // product list and orders are re-read next time those tabs open
              delete memo.orders;
              delete memo.earnings;
            }}
          />
        </div>
      )}
      {page === 'RULES' && (
        <Panel
          title="Supplier Code of Conduct"
          subtitle={`You accepted these rules on ${
            (seller as any).conductAcceptedAt ? new Date((seller as any).conductAcceptedAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' }) : 'joining'
          }`}
          icon={<ShieldCheck className="w-4 h-4" />}
        >
          <PolicyDocument intro={SUPPLIER_CODE.intro} sections={SUPPLIER_CODE.sections} />
        </Panel>
      )}
      {page === 'REVIEWS' && <ReviewsTab onSeen={clearActivity} />}
      {page === 'QUESTIONS' && <QuestionsInbox mode="seller" onWaitingChange={setQuestionsWaiting} />}
      {page === 'MESSAGES' && <MessagesTab inbox={inbox} reload={loadInbox} onTab={(t) => setTab(t as Tab)} openStore={openStore} />}
      <SellerHelpPanel
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        shopName={seller.shopName}
        whatsappDigits={String(settings.helplineWhatsApp || '').replace(/\D/g, '')}
        whatsappShown={(() => {
          const d = String(settings.helplineWhatsApp || '').replace(/\D/g, '');
          return /^923\d{9}$/.test(d) ? `+92 ${d.slice(2, 5)} ${d.slice(5)}` : String(settings.helplineWhatsAppFormatted || d);
        })()}
        email={settings.helplineEmail || settings.supportEmail || settings.contactEmail || ''}
        waitingReplies={inbox?.unread.threads || 0}
        onAi={() => setTab('AI')}
        onConversations={() => {
          setOpenStore({ key: Date.now(), compose: false });
          setTab('MESSAGES');
        }}
        onRules={() => setTab('RULES' as Tab)}
      />
      {page === 'PROFILE' &&
        (sellerPrivate ? (
          <ProfileTab seller={seller} privateData={sellerPrivate} onSaved={loadMe} commissionPercent={commissionPercent ?? 0} followers={followers} />
        ) : (
          <Loading text="Loading your profile..." />
        ))}
      {page === 'PROFILE' && sellerPrivate && !offIds.has('seller.couriers') && <SellerCourierChoice />}
      {page === 'PROFILE' && (
        // The rules this shop has agreed to follow
        <details className={`group ${ui.card}`}>
          <summary className="list-none cursor-pointer px-5 py-4 flex items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <span>
              <strong className="block text-[14px]">Seller Rules (Supplier Code of Conduct)</strong>
              <span className="text-xs text-mute">
                Accepted on{' '}
                {(seller as any).conductAcceptedAt ? new Date((seller as any).conductAcceptedAt).toLocaleDateString('en-PK') : 'joining'} · tap to
                read
              </span>
            </span>
            <span className="text-xs font-semibold text-brand group-open:hidden">Show</span>
            <span className="text-xs font-semibold text-brand hidden group-open:inline">Hide</span>
          </summary>
          <div className="px-5 pb-5 border-t border-line pt-4">
            <PolicyDocument intro={SUPPLIER_CODE.intro} sections={SUPPLIER_CODE.sections} compact />
          </div>
        </details>
      )}
    </SellerShell>
    </HelperMode.Provider>
  );
};

// ------------------------------------------------------------------ Shop Coach auto-fix

// Safe fixes that stop the account health from getting worse (never prices, the score or settings):
// hide live products with no stock, and write clearer descriptions. Runs daily by itself unless
// the seller switches it off; "Fix now" runs it at once after showing what will change.
const AutoFixBoxOpen: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { showToast } = useStore();
  const [plan, setPlan] = useState<{ enabled: boolean; lastRunAt: string | null; hide: { id: string; name: string }[]; rewrite: { id: string; name: string }[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const load = useCallback(() => {
    api('/api/seller/coach/autofix')
      .then(setPlan)
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (!plan) return null;
  const count = plan.hide.length + plan.rewrite.length;

  const toggle = async (enabled: boolean) => {
    try {
      await api('/api/seller/coach/autofix', { method: 'POST', body: JSON.stringify({ enabled }) });
      setPlan((p) => p && { ...p, enabled });
      showToast(enabled ? 'Auto-fix is on: the coach fixes these things once a day.' : 'Auto-fix is off.');
    } catch (err: any) {
      showToast(err.message);
    }
  };
  // One click: apply every safe fix now, switch the daily auto-fix on, and refresh the coach so the
  // fixed problems disappear (the rest stay with their "Fix it" buttons for the seller)
  const run = async () => {
    setBusy(true);
    setResult('');
    try {
      const r = await api('/api/seller/coach/autofix', { method: 'POST', body: '{}' });
      const msg = r.updated
        ? `Done. Out-of-stock products hidden: ${r.hidden.length}, descriptions improved: ${r.rewritten.length}. Daily auto-fix is on.`
        : 'Everything the coach can fix is already fine. Daily auto-fix is on.';
      setResult(msg);
      showToast(msg);
      load();
      onDone();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-bold text-emerald-950">
            {count ? `${count} thing${count > 1 ? 's' : ''} the coach can fix for you` : 'Nothing to fix automatically right now'}
          </div>
          <div className="text-2xs text-emerald-900/70">
            {plan.lastRunAt
              ? `Last run ${new Date(plan.lastRunAt).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
              : 'Hides out-of-stock products and improves weak descriptions'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={plan.enabled} onChange={(e) => toggle(e.target.checked)} className="accent-brand" />
            Every day
          </label>
          <button type="button" disabled={busy} onClick={run} className={ui.primary}>
            {busy ? 'Fixing...' : 'Auto-fix now'}
          </button>
        </div>
      </div>
      {count > 0 && (
        <button type="button" onClick={() => setOpen((o) => !o)} className={ui.link}>
          {open ? 'Hide details' : 'What will it change?'}
        </button>
      )}
      {result && (
        <p className="px-3 py-2 rounded-lg bg-white border border-emerald-200 text-emerald-900">
          {result} Anything still listed below needs you: press its “Fix it” button.
        </p>
      )}
      {open && (
        <div className="px-3 py-2.5 rounded-lg bg-white border border-line space-y-2">
          {plan.hide.length > 0 && (
            <div>
              <strong>Hide (out of stock, so no order gets cancelled):</strong>
              <ul className="list-disc pl-5">
                {plan.hide.slice(0, 10).map((p) => (
                  <li key={p.id}>{p.name}</li>
                ))}
                {plan.hide.length > 10 && <li>…and {plan.hide.length - 10} more</li>}
              </ul>
            </div>
          )}
          {plan.rewrite.length > 0 && (
            <div>
              <strong>Write clearer descriptions (AI):</strong>
              <ul className="list-disc pl-5">
                {plan.rewrite.map((p) => (
                  <li key={p.id}>{p.name}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-soft">Prices, your health score and your account settings are never changed.</p>
        </div>
      )}
    </div>
  );
};

// A product the Products tab should open in the form as soon as it shows (Shop Coach "Fix it myself")
let pendingEditId: string | null = null;

// Shop Coach: listings that use a famous brand's name. "Self fix it" lets the coach fix them all;
// "Fix it myself" lists them, each with Edit to open its form.
const BrandFixActionsOpen: React.FC<{
  products: { id: string; name: string; brand: string }[];
  onDone: () => void;
  onEdit: (productId: string) => void;
}> = ({ products, onDone, onEdit }) => {
  const { showToast } = useStore();
  const [busy, setBusy] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const selfFix = async () => {
    if (!window.confirm(`Fix ${products.length} ${products.length === 1 ? 'product' : 'products'}? The brand name will be removed from the title, an honest note added to the description, and the product marked "No brand".`)) return;
    setBusy(true);
    try {
      const r = await api('/api/seller/coach/fix-brands', { method: 'POST', body: JSON.stringify({}) });
      const skipped = (r.skipped || []).length;
      showToast(
        `Products fixed: ${r.updated}${r.usedAi ? ' with AI' : ''}.${skipped ? ` ${skipped} could not be changed: open them with "Fix it myself".` : ''} Details are in Messages.`
      );
      onDone();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap gap-2 mt-1">
        <button type="button" disabled={busy} onClick={selfFix} className={ui.primary}>
          {busy ? 'Fixing...' : sign('✨ Self fix it')}
        </button>
        <button type="button" onClick={() => setListOpen((o) => !o)} className={ui.secondary}>
          {listOpen ? 'Hide list' : `Fix it myself (${products.length})`}
        </button>
      </div>
      {listOpen && (
        <ul className="bg-white rounded-xl border border-line divide-y divide-line max-h-72 overflow-y-auto">
          {products.map((p) => (
            <li key={p.id} className="px-3 py-2 flex items-center gap-2">
              <span className="flex-1 min-w-0 truncate" title={p.name}>
                {p.name}
              </span>
              <span className={`${ui.chip} ${chipTone.red} shrink-0`}>{p.brand}</span>
              <button type="button" onClick={() => onEdit(p.id)} className={`${ui.secondary} !py-1 shrink-0`}>
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// Writes every short description with AI in the background, with progress
const RewriteAllButtonOpen: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { showToast } = useStore();
  const [job, setJob] = useState<{ total: number; done: number; failed: number; running: boolean; error?: string } | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    api('/api/seller/coach/rewrite-all')
      .then((d) => setJob(d.job))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!job?.running) return;
    const t = setInterval(() => {
      api('/api/seller/coach/rewrite-all')
        .then((d) => {
          setJob(d.job);
          if (d.job && !d.job.running) onDone();
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(t);
  }, [job?.running, onDone]);
  const start = async () => {
    setStarting(true);
    try {
      const d = await api('/api/seller/coach/rewrite-all', { method: 'POST', body: '{}' });
      if (d.message) showToast(d.message);
      setJob(d.job);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setStarting(false);
    }
  };
  if (job?.running) {
    const pct = Math.round((job.done / Math.max(1, job.total)) * 100);
    return (
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <div className="w-40 h-2 bg-mist rounded-full overflow-hidden">
          <div className="h-2 bg-brand rounded-full transition-all" style={{ width: `${pct}%` }} />
        </div>
        <span className="tabular-nums">
          Writing {job.done} / {job.total}… (you can leave this page)
        </span>
        <button type="button" onClick={() => api('/api/seller/coach/rewrite-all', { method: 'POST', body: JSON.stringify({ stop: true }) }).then((d) => setJob(d.job))} className={ui.link}>
          Stop
        </button>
      </div>
    );
  }
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2">
      <button type="button" disabled={starting} onClick={start} className={ui.primary}>
        {starting ? 'Starting...' : sign('✍️ Write them all with AI')}
      </button>
      {job && !job.running && job.done > 0 && <span className="text-emerald-800">Last run: {job.done} written.</span>}
    </span>
  );
};

// ------------------------------------------------------------------ flash deal on one product

const FlashDealBoxOpen: React.FC<{ productId: string; price: number; current: { price: string; endsAt: string } | null }> = ({ productId, price, current }) => {
  const { showToast } = useStore();
  const [deal, setDeal] = useState(current);
  const [dealPrice, setDealPrice] = useState('');
  const [hours, setHours] = useState('24');
  const [busy, setBusy] = useState(false);
  const save = async (body: any) => {
    setBusy(true);
    try {
      const r = await api(`/api/seller/products/${encodeURIComponent(productId)}/flash`, { method: 'POST', body: JSON.stringify(body) });
      setDeal(body.clear ? null : { price: String(r.flashPrice), endsAt: r.flashEndsAt });
      showToast(body.clear ? 'Deal ended.' : 'Flash deal started: it shows in Anokhi Daily Deals with a countdown.');
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="sm:col-span-2 p-3.5 rounded-xl border border-rose-200 bg-rose-50/50 space-y-2.5 text-xs">
      <div className="flex items-center gap-1.5">
        <span className="font-bold text-rose-800 flex items-center gap-1.5">{sign('⚡ Flash deal')}</span>
        <span className="text-2xs text-mute">limited-time price with a countdown in the store</span>
        <HelpDot id="seller.deals" />
      </div>
      {deal ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className={`${ui.chip} ${chipTone.red}`}>Live</span>
          <span>
            Deal price <strong>{formatPKR(Number(deal.price))}</strong> until{' '}
            {new Date(deal.endsAt).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </span>
          <button type="button" disabled={busy} onClick={() => save({ clear: true })} className={ui.secondary}>
            End deal
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${inputCls} !w-32`} value={dealPrice} onChange={(e) => setDealPrice(e.target.value)} placeholder="Deal price" inputMode="numeric" />
            <span className="text-mute">for</span>
            <select className={`${inputCls} !w-32`} value={hours} onChange={(e) => setHours(e.target.value)}>
              {['6', '12', '24', '48', '72', '168'].map((h) => (
                <option key={h} value={h}>
                  {Number(h) < 48 ? `${h} hours` : `${Number(h) / 24} days`}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !(Number(dealPrice) > 0 && Number(dealPrice) < price)}
              onClick={() => save({ flashPrice: Number(dealPrice), endsAt: new Date(Date.now() + Number(hours) * 3600_000).toISOString() })}
              className={ui.dangerSolid}
            >
              Start deal
            </button>
          </div>
          <p className="text-2xs text-mute">Must be lower than {formatPKR(price)}. You pay for the discount.</p>
        </>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ seller rules (code of conduct)

const ConductGate: React.FC<{ shopName: string; onAccepted: (version: string) => void }> = ({ shopName, onAccepted }) => {
  const { showToast } = useStore();
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const accept = async () => {
    setSaving(true);
    try {
      const d = await api('/api/seller/conduct/accept', { method: 'POST', body: JSON.stringify({ version: CONDUCT_VERSION }) });
      onAccepted(d.conductVersion);
      showToast('Thank you. Welcome to Seller Center.');
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className={`${ui.card} p-5 sm:p-7 space-y-4`}>
        <div>
          <div className={ui.label}>Seller rules</div>
          <h1 className="text-[22px] font-bold tracking-tight">Accept the seller rules</h1>
          <p className="text-xs text-mute mt-1">
            {shopName}: to keep selling, accept the store's Supplier Code of Conduct. Several rules are applied automatically.
          </p>
        </div>
        {/* Closed by default: open it to read, or just tick and accept */}
        <details className="group rounded-xl border border-line">
          <summary className="list-none cursor-pointer px-4 py-3 flex items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <span className="text-[13px] font-semibold">Seller rules (Supplier Code of Conduct)</span>
            <span className="text-xs font-semibold text-brand group-open:hidden">Read ▾</span>
            <span className="text-xs font-semibold text-brand hidden group-open:inline">Hide ▴</span>
          </summary>
          <div className="px-4 pb-4 border-t border-line pt-3 max-h-[60vh] overflow-y-auto">
            <PolicyDocument intro={SUPPLIER_CODE.intro} sections={SUPPLIER_CODE.sections} compact />
          </div>
        </details>
        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-mist border border-line text-[13px] font-semibold cursor-pointer">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-brand" />
          I have read these rules and my shop will follow them.
        </label>
        <button type="button" disabled={!agreed || saving} onClick={accept} className={`${ui.primary} !px-6 !py-2.5 !text-[13px]`}>
          {saving ? 'Saving...' : 'Accept and continue'}
        </button>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ returns

const REASON_LABEL: Record<string, string> = {
  DAMAGED: 'Damaged or defective',
  WRONG_ITEM: 'Wrong item, colour or size',
  QUALITY: 'Quality does not match the description',
  FAKE: 'Fake or replica product',
};

/** Returns tab: parcels the courier is bringing back (not delivered), shown with the usual order card */
const ComingBackParcels: React.FC = () => {
  const { showToast } = useStore();
  const [orders, setOrders] = useState<SellerOrder[] | null>(memo.orders || null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const d = await api('/api/seller/orders');
      memo.orders = d.orders;
      setOrders(d.orders);
    } catch {
      setOrders((o) => o || []);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const act: OrderAct = async (o, body, path) => {
    setBusy(o.id);
    try {
      await postOrderAction(o, body, path);
      showToast(`${o.orderNumber}: saved.`);
      await load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(null);
    }
  };
  const list = (orders || []).filter(isReturning);
  const back = (orders || []).filter((o) => o.delivery?.returnStartedAt && bucketOf(o) === 'RETURNED').length;
  if (!orders || (!list.length && !back)) return null;
  return (
    <div className="space-y-3">
      <Callout tone={list.length ? 'warning' : 'info'} icon="↩️">
        <strong>{list.length}</strong> parcel{list.length === 1 ? ' is' : 's are'} coming back to you (not delivered) · <strong>{back}</strong> already received back.
      </Callout>
      {list.map((o) => (
        <SellerOrderCard key={o.id} order={o} busy={busy === o.id} act={act} chatUnread={0} onChatRead={() => {}} />
      ))}
    </div>
  );
};

const ReturnsTab: React.FC = () => {
  const { showToast } = useStore();
  const [list, setList] = useState<any[] | null>(null);
  const [returnTo, setReturnTo] = useState<SellerAddressView | null>(null);
  const [replyFor, setReplyFor] = useState('');
  const [reply, setReply] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api('/api/seller/returns')
      .then((d) => {
        setList(d.returns || []);
        setReturnTo(d.returnTo || null);
      })
      .catch((err) => {
        showToast(err.message);
        setList([]);
      });
  }, [showToast]);

  const send = async (id: string) => {
    setSaving(true);
    try {
      await api(`/api/seller/returns/${encodeURIComponent(id)}/respond`, { method: 'POST', body: JSON.stringify({ note: reply }) });
      setList((l) => l && l.map((r) => (r.id === id ? { ...r, sellerResponse: reply } : r)));
      setReplyFor('');
      showToast('Your reply was sent to the store.');
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!list) return <Loading text="Loading return requests..." />;
  const open = list.filter((r) => r.status === 'OPEN').length;
  return (
    <div className="space-y-4">
      <ComingBackParcels />
      {returnTo && (
        // Where approved returns are sent (changed in Profile → Return address)
        <Callout tone={returnTo.complete ? 'info' : 'warning'} icon="📦">
          <strong>Returns come back to{returnTo.sameAsPickup ? ' your pickup address' : ' your return address'}:</strong>{' '}
          <span className="break-words">{returnTo.complete ? addressLine(returnTo) : 'address, city or phone is missing. Add it in Profile → Return address.'}</span>
        </Callout>
      )}
      <HowItWorks title="How returns work">
        <p>Customers can ask for a return or replacement within 7 days of delivery. The store decides each request, so give your side before it does.</p>
        <p>Upheld complaints count against the product (3 customers = delisted, fake = locked) and the return shipping is taken off your payout.</p>
      </HowItWorks>
      {list.length === 0 ? (
        <Panel>
          <Empty icon="↩️" title="No return requests" text="Keep it up! Requests from customers will show here." />
        </Panel>
      ) : (
        <>
          {open > 0 && (
            <Callout tone="warning" icon="⏳">
              <strong>{open}</strong> request{open > 1 ? 's are' : ' is'} waiting for the store. Give your side before it decides.
            </Callout>
          )}
          {list.map((r) => {
            const tone = r.status === 'OPEN' ? chipTone.amber : r.status === 'APPROVED' ? chipTone.red : chipTone.green;
            return (
              <article key={r.id} className={`${ui.card} text-xs overflow-hidden`}>
                <header className="px-4 py-3 flex flex-wrap items-center gap-2 border-b border-line bg-page">
                  <span className="font-mono font-bold text-[13px]">{r.orderNumber}</span>
                  <span className={`${ui.chip} ${tone}`}>
                    {r.status === 'OPEN' ? 'Waiting for the store' : r.status === 'APPROVED' ? 'Return approved' : 'Rejected'}
                  </span>
                  <span className={`${ui.chip} ${chipTone.grey}`}>{r.resolution === 'REPLACEMENT' ? 'Wants a replacement' : 'Wants a refund'}</span>
                  {r.fault === 'SELLER' && <span className={`${ui.chip} ${chipTone.red}`}>Your responsibility · −{formatPKR(r.returnCharge || 0)}</span>}
                  <span className="ml-auto text-2xs text-mute">{new Date(r.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</span>
                </header>
                <div className="p-4 space-y-3">
                  <div>
                    <div className={ui.label}>Reason</div>
                    <div className="font-semibold">{REASON_LABEL[r.reason] || r.reason}</div>
                    <div className="text-mute truncate">{(r.items || []).map((it: any) => it.name).join(', ')}</div>
                  </div>
                  <blockquote className="px-3 py-2 rounded-lg bg-mist text-ink-2 whitespace-pre-line">“{r.details}”</blockquote>
                  {r.photos?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {r.photos.map((p: string) => (
                        <a key={p} href={p} target="_blank" rel="noopener noreferrer">
                          <img src={p} alt="Customer photo" className="w-16 h-16 rounded-lg object-cover border border-line" />
                        </a>
                      ))}
                    </div>
                  )}
                  {r.sellerResponse && replyFor !== r.id && (
                    <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200">
                      <div className="text-2xs font-bold text-emerald-800">Your reply</div>
                      {r.sellerResponse}
                    </div>
                  )}
                  {r.decisionNote && (
                    <div className="px-3 py-2 rounded-lg bg-mist border border-line">
                      <div className="text-2xs font-bold text-soft">Store decision</div>
                      {r.decisionNote}
                    </div>
                  )}
                  {r.status === 'OPEN' &&
                    (replyFor === r.id ? (
                      <div className="space-y-2">
                        <textarea
                          value={reply}
                          onChange={(e) => setReply(e.target.value)}
                          rows={3}
                          maxLength={1500}
                          className={inputCls}
                          placeholder="Your side (e.g. the item was checked before dispatch; packing photo...)"
                        />
                        <div className="flex gap-2">
                          <button type="button" disabled={saving || !reply.trim()} onClick={() => send(r.id)} className={ui.primary}>
                            {saving ? 'Sending...' : 'Send to the store'}
                          </button>
                          <button type="button" onClick={() => setReplyFor('')} className={ui.secondary}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyFor(r.id);
                            setReply(r.sellerResponse || '');
                          }}
                          className={r.sellerResponse ? ui.secondary : ui.primary}
                        >
                          {r.sellerResponse ? 'Edit your reply' : 'Give your side'}
                        </button>{' '}
                        <HelpDot id="seller.returns.reply" />
                      </div>
                    ))}
                </div>
              </article>
            );
          })}
        </>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ reviews & likes

type ActivityItem = { id: string; type: string; text: string; at: string };
type SellerFeedback = {
  id: string;
  orderNumber: string;
  rating: number;
  comment: string;
  customerName: string;
  productNames: string[];
  status: string;
  createdAt: string;
  sellerReply?: string;
};
type RatingSummary = { ratingAvg: number; ratingCount: number; positivePercent: number; likes: number; dislikes: number };

const starText = (n: number) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));

const ReviewsTab: React.FC<{ onSeen: () => void }> = ({ onSeen }) => {
  const { showToast } = useStore();
  const [data, setData] = useState<{ summary: RatingSummary; feedback: SellerFeedback[]; activity: ActivityItem[] } | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState('');
  const [replyFor, setReplyFor] = useState('');
  const [replyText, setReplyText] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const d = await api('/api/seller/feedback');
      setData(d);
      if (d.activityUnread > 0) {
        api('/api/seller/activity/read', { method: 'POST' }).then(onSeen).catch(() => {});
      }
    } catch (err: any) {
      setError(err.message || 'Could not load your reviews.');
    }
    api('/api/seller/products')
      .then((d) => setProducts(Array.isArray(d.products) ? d.products : []))
      .catch(() => setProducts([]));
  }, [onSeen]);
  useEffect(() => {
    load();
  }, [load]);

  const saveReply = async (id: string) => {
    setSaving(true);
    try {
      await api(`/api/seller/feedback/${encodeURIComponent(id)}/reply`, { method: 'POST', body: JSON.stringify({ reply: replyText }) });
      setData((d) => d && { ...d, feedback: d.feedback.map((f) => (f.id === id ? { ...f, sellerReply: replyText.trim() } : f)) });
      setReplyFor('');
      showToast('Reply saved. Customers can see it on your shop page.');
    } catch (err: any) {
      showToast(err.message || 'Could not save your reply.');
    } finally {
      setSaving(false);
    }
  };

  if (error) {
    return (
      <Callout tone="danger" icon="⚠️" action={<button type="button" onClick={load} className={ui.secondary}>Try again</button>}>
        {error}
      </Callout>
    );
  }
  if (!data) return <Loading text="Loading your reviews..." />;

  const s = data.summary;
  const reacted = (products || [])
    .filter((p) => (p.likes || 0) + (p.dislikes || 0) > 0)
    .sort((a, b) => (b.likes || 0) + (b.dislikes || 0) - ((a.likes || 0) + (a.dislikes || 0)));
  const when = (iso: string) => new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat
          label="Customer rating"
          value={s.ratingCount ? s.ratingAvg.toFixed(1) : '—'}
          hint={<span className="text-gold-deep text-[13px]">{s.ratingCount ? starText(s.ratingAvg) : 'No ratings yet'}</span>}
          icon={Star}
          tone="bg-amber-100 text-amber-800"
        />
        <Stat
          label="Reviews"
          value={s.ratingCount}
          hint={s.ratingCount ? `${s.positivePercent}% positive` : 'From delivered orders'}
          icon={MessageSquare}
          tone="bg-sky-100 text-sky-800"
        />
        <Stat label="Product likes" value={s.likes} icon={ThumbsUp} tone="bg-emerald-100 text-emerald-800" valueClass="text-emerald-700" hint="Customers who liked a product" />
        <Stat label="Product dislikes" value={s.dislikes} icon={ThumbsDown} tone="bg-rose-100 text-rose-800" valueClass="text-rose-700" hint="Read why in the reviews below" />
      </div>

      <Panel title="Customer reviews" help={<HelpDot id="seller.reviews.reply" />} subtitle="Your reply shows on your shop page for everyone." flush>
        {data.feedback.length === 0 ? (
          <Empty icon="⭐" title="No reviews yet" text="Customers can rate you after their order is delivered." />
        ) : (
          <ul className="divide-y divide-line">
            {data.feedback.map((f) => (
              <li key={f.id} className="px-4 sm:px-5 py-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-gold text-[15px] leading-none">{starText(f.rating)}</span>
                  <strong>{f.customerName}</strong>
                  {f.status === 'HIDDEN' && <span className={`${ui.chip} ${chipTone.grey}`}>Hidden by the store</span>}
                  <span className="ml-auto text-2xs text-mute">
                    Order {f.orderNumber} · {new Date(f.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}
                  </span>
                </div>
                {f.comment && <p className="whitespace-pre-line text-ink-2">{f.comment}</p>}
                {f.productNames?.length > 0 && <p className="text-2xs text-mute truncate">Bought: {f.productNames.join(', ')}</p>}
                {replyFor === f.id ? (
                  <div className="space-y-2">
                    <textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} maxLength={600} rows={2} className={inputCls} placeholder="Your public reply" />
                    <div className="flex gap-2">
                      <button type="button" disabled={saving} onClick={() => saveReply(f.id)} className={ui.primary}>
                        {saving ? 'Saving...' : 'Save reply'}
                      </button>
                      <button type="button" onClick={() => setReplyFor('')} className={ui.secondary}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {f.sellerReply && (
                      <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200">
                        <div className="text-2xs font-bold text-emerald-800">Your reply</div>
                        {f.sellerReply}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setReplyFor(f.id);
                        setReplyText(f.sellerReply || '');
                      }}
                      className={ui.link}
                    >
                      {f.sellerReply ? 'Edit reply' : '↩ Reply'}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Likes & dislikes per product" flush>
          {products === null ? (
            <div className="p-4">
              <Loading rows={2} />
            </div>
          ) : reacted.length === 0 ? (
            <Empty icon="👍" title="No likes or dislikes yet" />
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-2xs text-mute">
                  <th className="px-4 sm:px-5 py-2 font-bold">Product</th>
                  <th className="px-2 py-2 font-bold text-right">Likes</th>
                  <th className="px-4 sm:px-5 py-2 font-bold text-right">Dislikes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {reacted.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 sm:px-5 py-2 truncate max-w-[220px]">{p.name}</td>
                    <td className="px-2 py-2 text-right text-emerald-700 font-bold tabular-nums">{p.likes || 0}</td>
                    <td className="px-4 sm:px-5 py-2 text-right text-rose-700 font-bold tabular-nums">{p.dislikes || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Recent activity" subtitle="New reviews, likes and dislikes" flush>
          {data.activity.length === 0 ? (
            <Empty icon="🔔" title="Nothing new" text="New reviews, likes and dislikes on your products will show here." />
          ) : (
            <ul className="divide-y divide-line max-h-80 overflow-y-auto">
              {data.activity.map((a) => (
                <li key={a.id} className="px-4 sm:px-5 py-2.5 text-xs flex justify-between gap-3">
                  <span>{a.text}</span>
                  <span className="text-2xs text-mute whitespace-nowrap">{when(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ dashboard

const DashboardTab: React.FC<{ onGo: (t: Tab) => void; seller: SellerShop }> = ({ onGo, seller }) => {
  const { settings } = useStore();
  // New sellers: 0% commission for the first days after approval (store setting)
  const freeDays = Number(settings.newSellerFreeDays ?? 30);
  const since = Date.parse((seller as any).approvedAt || (seller as any).createdAt || '');
  const freeUntil = freeDays > 0 && !isNaN(since) ? since + freeDays * 86400_000 : null;
  const [orders, setOrders] = useState<SellerOrder[] | null>(memo.orders || null);
  const [summary, setSummary] = useState<any>(memo.earnings?.summary || null);
  useEffect(() => {
    api('/api/seller/orders')
      .then((d) => {
        memo.orders = d.orders;
        setOrders(d.orders);
      })
      .catch(() => setOrders((o) => o || []));
    api('/api/seller/earnings')
      .then((d) => {
        memo.earnings = d;
        setSummary(d.summary);
      })
      .catch(() => {});
  }, []);
  const [coach, setCoach] = useState<Coach | null>(memo.coach || null);
  const [coachBusy, setCoachBusy] = useState(false);
  const coachOff = useOff('seller.coach'); // Admin → Control
  const loadCoach = useCallback(async (fresh = false) => {
    if (isOff('seller.coach')) return;
    setCoachBusy(true);
    try {
      const d = await api(`/api/seller/coach${fresh ? '?fresh=1' : ''}`);
      memo.coach = d.coach;
      setCoach(d.coach);
    } catch {
      // the rest of the dashboard still works
    } finally {
      setCoachBusy(false);
    }
  }, []);
  useEffect(() => {
    loadCoach();
  }, [loadCoach, coachOff]);
  const toShip = (orders || []).filter((o) => OPEN_STATUSES.includes(o.status)).length;
  const onTheWay = (orders || []).filter((o) => ['SHIPPED', 'OUT_FOR_DELIVERY'].includes(o.status)).length;
  const cards = [
    { label: 'Orders to ship', value: orders ? String(toShip) : '…', tab: 'ORDERS' as Tab, strong: toShip > 0, icon: Package, tone: 'bg-amber-100 text-amber-800', hint: toShip > 0 ? 'Ship within 48 hours' : 'All caught up' },
    { label: 'On the way', value: orders ? String(onTheWay) : '…', tab: 'ORDERS' as Tab, icon: Truck, tone: 'bg-sky-100 text-sky-800', hint: 'With the courier' },
    { label: 'Ready for payout', value: summary ? formatPKR(summary.available) : '…', tab: 'EARNINGS' as Tab, icon: Wallet, tone: 'bg-emerald-100 text-emerald-800', hint: 'From delivered orders' },
    { label: 'Paid out so far', value: summary ? formatPKR(summary.paid) : '…', tab: 'EARNINGS' as Tab, icon: Store, tone: 'bg-violet-100 text-violet-800', hint: 'Sent to your account' },
  ];
  const lowStock = coach?.lowStock || [];
  return (
    <div className="space-y-4">
      {freeUntil && freeUntil > Date.now() && (
        <Callout tone="success" icon="🎉">
          <strong>0% commission</strong> on every sale until{' '}
          {new Date(freeUntil).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })}. List your products and start selling!
        </Callout>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((c) => (
          <Stat key={c.label} label={c.label} value={c.value} hint={c.hint} icon={c.icon} tone={c.tone} highlight={c.strong} onClick={() => onGo(c.tab)} />
        ))}
      </div>

      {/* Today: new orders and products running out */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="New orders today" value={coach ? coach.newOrdersToday ?? 0 : coachOff ? '–' : '…'} icon={ShoppingCart} tone="bg-emerald-100 text-emerald-800" onClick={() => onGo('ORDERS')} />
        <div className={`${ui.card} sm:col-span-2 transition-shadow hover:shadow-md`}>
        <button type="button" onClick={() => onGo('PRODUCTS')} className="w-full p-4 text-left cursor-pointer">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-mute">Running low (5 or fewer left)</div>
            {lowStock.length > 0 && <span className={`${ui.chip} ${chipTone.amber}`}>{lowStock.length} product{lowStock.length === 1 ? '' : 's'}</span>}
          </div>
          {!coach && coachOff ? (
            <div className="mt-2 text-[13px] text-mute">Not counted while the Shop Coach is switched off. Open Products to see your stock.</div>
          ) : !coach ? (
            <div className="mt-2 h-4 w-40 rounded bg-mist animate-pulse" />
          ) : !lowStock.length ? (
            <div className="mt-2 text-[13px] text-emerald-700 font-semibold">✓ All live products have enough stock.</div>
          ) : (
            <ul className={`mt-2 grid gap-x-6 gap-y-1 text-xs ${lowStock.length > 1 ? 'sm:grid-cols-2' : ''}`}>
              {lowStock.slice(0, 6).map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span className="truncate">{p.name}</span>
                  <span className={`font-bold tabular-nums ${p.stock <= 2 ? 'text-rose-700' : 'text-amber-700'}`}>{p.stock} left</span>
                </li>
              ))}
            </ul>
          )}
        </button>
        <AlertSwitch
          path="/api/seller/stock-alerts"
          onText="You get a message and an e-mail when stock runs low (one a day at most)."
          offText="Low-stock messages are off."
          className="px-4 py-2.5 border-t border-line"
        >
          Tell me by message and e-mail when stock runs low (one a day at most)
        </AlertSwitch>
        </div>
      </div>

      {/* Shop Coach: health, charts and what to fix (also in the AI Assistant) */}
      {!coachOff && (
      <Panel
        icon={<Bot className="w-4 h-4" />}
        title="Shop Coach"
        help={<HelpDot id="seller.tab.DASHBOARD" />}
        subtitle="How your shop is doing and what to improve"
        actions={
          <>
            <button type="button" disabled={coachBusy} onClick={() => loadCoach(true)} className={ui.secondary}>
              <RefreshCw className={`w-3.5 h-3.5 ${coachBusy ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={() => onGo('AI')} className={ui.primary}>
              <Bot className="w-3.5 h-3.5" /> Ask the AI coach
            </button>
          </>
        }
      >
       <div className="space-y-3">
        <AutoFixBox onDone={() => loadCoach(true)} />
        {coach ? (
          <ShopCoachReport
            coach={coach}
            onGo={(t) => onGo(t as Tab)}
            compact
            onHide={async (key) => {
              try {
                await api('/api/seller/coach/hide', { method: 'POST', body: JSON.stringify({ key }) });
                loadCoach(true);
              } catch {}
            }}
            renderAction={(action, issue) =>
              action === 'REWRITE_ALL' ? (
                <RewriteAllButton onDone={() => loadCoach(true)} />
              ) : action === 'FIX_BRAND_NAMES' ? (
                <BrandFixActions
                  products={issue.products || []}
                  onDone={() => loadCoach(true)}
                  onEdit={(id) => {
                    pendingEditId = id;
                    onGo('PRODUCTS' as Tab);
                  }}
                />
              ) : action === 'ADD_AI_KEY' ? (
                <button type="button" onClick={() => onGo('AI' as Tab)} className={`mt-1 ${ui.primary}`}>
                  {sign('🔑 Add my free AI key')}
                </button>
              ) : action === 'MAKE_VIDEOS' ? (
                <VideoFixActions
                  products={issue.products || []}
                  onDone={() => loadCoach(true)}
                  onEdit={(id) => {
                    pendingEditId = id;
                    onGo('PRODUCTS' as Tab);
                  }}
                />
              ) : null
            }
          />
        ) : coachBusy ? (
          <Loading text="Preparing your shop report..." rows={2} />
        ) : (
          <Empty icon="📊" title="The shop report is not available right now" text="Press Refresh in a minute." />
        )}
       </div>
      </Panel>
      )}

      <HowItWorks title="When an order comes in: the 4 steps">
        <ol className="list-decimal pl-5 space-y-1">
          <li>Check the order (ask the customer in the order chat if anything is unclear), then press <strong>Confirm</strong>.</li>
          <li>Pack the item, then press <strong>Packed</strong>.</li>
          <li>Hand the parcel to the courier, enter the courier and tracking number, then press <strong>Ship</strong>.</li>
          <li>When the courier delivers it, press <strong>Delivered</strong>. Your earning then becomes ready for payout.</li>
        </ol>
        <div>
          <HelpDot id="seller.order.flow" />
        </div>
      </HowItWorks>
    </div>
  );
};

// ------------------------------------------------------------------ orders

// Asks the seller once to allow phone notifications, so the bell reaches them with the app in the
// background. Hidden once allowed, blocked (they must change it in the browser) or closed.
const ALERTS_CARD_KEY = 'anokha.seller.alertsCard';
const AlertsSetupCard: React.FC = () => {
  const { showToast, firebaseUser } = useStore();
  // Notifications while Seller Center is closed are for the owner of the shop (server/pushMessages.ts)
  const push = pushSupported() && !React.useContext(HelperMode);
  const uid = firebaseUser?.uid;
  useEffect(() => void (push && uid && keepPushAlive(uid, 'SELLER')), [push, uid]);
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(ALERTS_CARD_KEY) === 'closed';
    } catch {
      return false;
    }
  });
  const [, redraw] = useState(0);
  useEffect(() => {
    const look = () => redraw((n) => n + 1);
    window.addEventListener(PUSH_CHANGED, look);
    return () => window.removeEventListener(PUSH_CHANGED, look);
  }, []);
  if (hidden || !notificationsSupported() || (push ? pushIsOn(uid, 'SELLER') : notificationsAllowed())) return null;
  const close = () => {
    try {
      localStorage.setItem(ALERTS_CARD_KEY, 'closed');
    } catch {
      /* ignore */
    }
    setHidden(true);
  };
  return (
    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-wrap items-center gap-2">
      {symbol('🔔')}
      <div className="flex-1 min-w-[200px]">
        <strong>Never miss an order.</strong>{' '}
        {notificationsBlocked()
          ? 'Notifications are blocked for this site. Allow them in your browser settings (the lock icon next to the address) to get the bell on your phone.'
          : push
            ? 'Turn on notifications: a new order or customer message shows on this device, also when Seller Center is closed.'
            : 'Allow notifications: a new order or customer message will ring and show on your phone, even when Seller Center is in the background.'}{' '}
        <HelpDot id="seller.alerts" />
      </div>
      {!notificationsBlocked() && (
        <button
          type="button"
          onClick={async () => {
            if (push) {
              const r = await turnPushOn('SELLER');
              showToast(r.on ? 'Notifications are on for this device.' : r.error || 'Notifications were not allowed.');
            } else {
              const ok = await askForNotifications();
              showToast(ok ? 'Alerts are on. Keep Seller Center open in the background.' : 'Notifications were not allowed.');
            }
            playChime('order');
            redraw((n) => n + 1);
          }}
          className={ui.primary}
        >
          Turn on alerts
        </button>
      )}
      <button type="button" onClick={close} className="px-2 py-1 font-semibold cursor-pointer">
        Later
      </button>
    </div>
  );
};

// "AI replies to customers when I am away": always on top of Orders, also when there is no order yet
const ChatAiSwitchOpen: React.FC = () => {
  const { showToast } = useStore();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    api('/api/seller/order-chat-ai')
      .then((d) => setOn(d.aiOn !== false))
      .catch(() => setOn(null));
  }, []);
  if (on === null) return null;
  return (
    <label className="flex items-start gap-3 p-3.5 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-950 cursor-pointer">
      <input
        type="checkbox"
        checked={on}
        onChange={async (e) => {
          const next = e.target.checked;
          setOn(next);
          try {
            await api('/api/seller/order-chat-ai', { method: 'POST', body: JSON.stringify({ on: next }) });
            showToast(next ? 'The AI will answer your customers when you are away.' : 'AI replies are off. Only you answer the order chats.');
          } catch (err: any) {
            setOn(!next);
            showToast(err.message);
          }
        }}
        className="mt-0.5 w-4 h-4 accent-violet-700 shrink-0"
      />
      <span className="flex-1">
        <strong className="block text-[13px]">AI replies to my customers when I am away {on ? '(On)' : '(Off)'}</strong>
        In the order chat it answers "is my order accepted?", "why so late?", "where is my order?" and how cancelling works. It never shares bank
        details or numbers and never cancels an order. It stays quiet for 30 minutes after you write.
      </span>
      <HelpDot id="seller.order.chat" />
    </label>
  );
};

// One message on / off: the daily low-stock message (Dashboard, under "Running low") and the e-mail for a new order (Orders)
const AlertSwitch: React.FC<{ path: string; onText: string; offText: string; className: string; children: React.ReactNode }> = ({
  path,
  onText,
  offText,
  className,
  children,
}) => {
  const { showToast } = useStore();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    api(path)
      .then((d) => setOn(d.on !== false))
      .catch(() => setOn(null));
  }, [path]);
  if (on === null) return null;
  return (
    <label className={`flex items-center gap-2.5 text-xs text-ink-2 cursor-pointer ${className}`}>
      <input
        type="checkbox"
        checked={on}
        onChange={async (e) => {
          const next = e.target.checked;
          setOn(next);
          try {
            await api(path, { method: 'POST', body: JSON.stringify({ on: next }) });
            showToast(next ? onText : offText);
          } catch (err: any) {
            setOn(!next);
            showToast(err.message);
          }
        }}
        className="w-4 h-4 accent-brand shrink-0"
      />
      <span className="flex-1 min-w-0">{children}</span>
    </label>
  );
};

// The parcel boxes are also the list picker (one place, no second row of tabs)
type OrderFilter = ParcelBucket | 'ALL';
const inFilter = (o: SellerOrder, f: OrderFilter) => f === 'ALL' || bucketOf(o) === f;

const PARCEL_BOXES: { id: ParcelBucket; label: string; tone: string; ring: string }[] = [
  { id: 'OPEN', label: 'To ship', tone: 'bg-amber-50 border-amber-200 text-amber-950', ring: 'ring-amber-500' },
  { id: 'ON_WAY', label: 'On the way', tone: 'bg-sky-50 border-sky-200 text-sky-950', ring: 'ring-sky-500' },
  { id: 'RETURNING', label: 'Coming back', tone: 'bg-rose-50 border-rose-200 text-rose-950', ring: 'ring-rose-500' },
  { id: 'DELIVERED', label: 'Delivered', tone: 'bg-emerald-50 border-emerald-200 text-emerald-950', ring: 'ring-emerald-600' },
  { id: 'RETURNED', label: 'Returned', tone: 'bg-orange-50 border-orange-200 text-orange-950', ring: 'ring-orange-500' },
  { id: 'CANCELLED', label: 'Cancelled', tone: 'bg-mist border-line text-ink-2', ring: 'ring-soft' },
];

/** Parcel count: every order in one box, with its value; the boxes add up to the total. A box opens its list. */
const ParcelCount: React.FC<{ orders: SellerOrder[]; value: OrderFilter; onPick: (f: OrderFilter) => void; onRefresh: () => void }> = ({
  orders,
  value,
  onPick,
  onRefresh,
}) => {
  const sums = Object.fromEntries(PARCEL_BOXES.map((b) => [b.id, { n: 0, value: 0 }])) as Record<ParcelBucket, { n: number; value: number }>;
  let attempts = 0;
  for (const o of orders) {
    const s = sums[bucketOf(o)];
    s.n++;
    s.value += Number(o.total) || 0;
    attempts += o.delivery?.attempts?.length || 0;
  }
  const counted = PARCEL_BOXES.reduce((t, b) => t + sums[b.id].n, 0);
  const finished = sums.DELIVERED.n + sums.RETURNED.n + sums.RETURNING.n;
  const returnRate = finished ? Math.round(((sums.RETURNED.n + sums.RETURNING.n) / finished) * 100) : 0;
  return (
    <section className={`${ui.card} p-3 space-y-2`}>
      <div className="flex items-center gap-1 text-[13px] font-bold text-ink">
        Parcel count <HelpDot id="seller.order.count" />
        <button type="button" onClick={onRefresh} className={`${ui.secondary} ml-auto !py-1`}>
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {PARCEL_BOXES.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onPick(b.id)}
            aria-pressed={value === b.id}
            className={`p-2 rounded-xl border text-left cursor-pointer hover:brightness-95 ${b.tone} ${value === b.id ? `ring-2 ${b.ring}` : ''}`}
          >
            <div className="text-3xs font-semibold opacity-80">{b.label}</div>
            <div className="text-[18px] font-bold leading-tight">{sums[b.id].n}</div>
            <div className="text-3xs opacity-75">{formatPKR(sums[b.id].value)}</div>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-mute">
        <button
          type="button"
          onClick={() => onPick('ALL')}
          className={`cursor-pointer ${value === 'ALL' ? 'font-bold text-ink underline' : 'hover:underline'}`}
        >
          All orders: <strong className="text-ink">{orders.length}</strong>{' '}
          {counted === orders.length ? <span className="text-emerald-700 font-semibold">✓ all counted</span> : <span className="text-rose-700 font-semibold">check</span>}
        </button>
        <span>
          Return rate: <strong className={returnRate > 15 ? 'text-rose-700' : 'text-ink'}>{returnRate}%</strong>
        </span>
        <span>
          Failed delivery attempts: <strong className="text-ink">{attempts}</strong>
        </span>
      </div>
    </section>
  );
};

const OrdersTab: React.FC<{ refreshKey?: string }> = ({ refreshKey }) => {
  const { showToast } = useStore();
  const [orders, setOrders] = useState<SellerOrder[] | null>(memo.orders || null);
  const [filter, setFilter] = useState<OrderFilter>('OPEN');
  const [busy, setBusy] = useState<string | null>(null);

  // New customer messages per order (order chat)
  const [chatUnread, setChatUnread] = useState<Record<string, number>>({});
  const load = useCallback(async () => {
    try {
      const [d, u] = await Promise.all([api('/api/seller/orders'), api('/api/seller/order-chats/unread').catch(() => ({ unread: {} }))]);
      memo.orders = d.orders;
      setOrders(d.orders);
      setChatUnread(u.unread || {});
    } catch (err: any) {
      showToast(err.message);
      setOrders((o) => o || []);
    }
  }, [showToast]);

  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    return () => clearInterval(t);
  }, [load]);
  // The bell found a new order or message: refresh the list at once
  const firstKey = useRef(refreshKey);
  useEffect(() => {
    if (refreshKey === firstKey.current) return;
    firstKey.current = refreshKey;
    load();
  }, [refreshKey, load]);

  const visible = useMemo(() => (orders || []).filter((o) => inFilter(o, filter)), [orders, filter]);

  const act = async (o: SellerOrder, body: Record<string, any>, path = '/api/seller/orders/status') => {
    setBusy(o.id);
    try {
      await postOrderAction(o, body, path);
      showToast(`${o.orderNumber}: saved.`);
      await load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(null);
    }
  };

  const pickedLabel = filter === 'ALL' ? 'All orders' : PARCEL_BOXES.find((b) => b.id === filter)?.label;
  const readOnly = useOff('seller.orders'); // Admin → Control: the store does the steps

  const isHelper = React.useContext(HelperMode);

  return (
    <div className="space-y-4">
      {!isHelper && (
      <>
      <ChatAiSwitch />
      <AlertSwitch
        path="/api/seller/order-emails"
        onText="You get an e-mail for every new order."
        offText="No e-mails for new orders. The bell in Seller Center still rings."
        className="px-3.5 py-2.5 rounded-xl bg-white border border-line"
      >
        E-mail me about every new order <HelpDot id="seller.alerts" />
      </AlertSwitch>
      <PushSwitch kind="SELLER" className="px-3.5 py-2.5 rounded-xl bg-white border border-line">
        <HelpDot id="seller.alerts" />
      </PushSwitch>
      </>
      )}
      {orders && <ParcelCount orders={orders} value={filter} onPick={setFilter} onRefresh={load} />}
      {orders && orders.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-bold text-ink">
            {pickedLabel} <span className="font-normal text-mute">({visible.length})</span>
          </div>
          {visible.length > 0 && !isHelper && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => downloadCsv(`orders_${filter.toLowerCase()}_${new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)}.csv`, ordersCsvRows(visible))}
                className={ui.secondary}
              >
                <Download className="w-4 h-4" /> Download CSV
              </button>
              <HelpDot id="seller.order.csv" />
            </div>
          )}
        </div>
      )}

      {orders === null ? (
        <p className="text-xs text-soft">Loading orders...</p>
      ) : visible.length === 0 ? (
        <div className={`${ui.card} p-10 text-center`}>
          <ShoppingCart className="w-8 h-8 mx-auto text-faint" />
          <p className="mt-2 text-sm font-semibold">No orders in this list</p>
          <p className="text-xs text-mute">New orders appear here as soon as a customer buys from your shop.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((o) => (
            <SellerOrderCard
              key={o.id}
              order={o}
              busy={busy === o.id || readOnly}
              act={act}
              chatUnread={chatUnread[o.id] || 0}
              onChatRead={() => setChatUnread((u) => ({ ...u, [o.id]: 0 }))}
            />
          ))}
        </div>
      )}
    </div>
  );
};

// The store's connected courier accounts (asked once per visit; [] when none or not open for sellers),
// each with whether it picks up in the seller's city, and the courier the seller ships with
type SellerCouriers = {
  couriers: Array<{ id: string; label: string; picksUp?: boolean | null }>;
  defaultCourier: string | null;
  chosen?: string | null;
  city?: string;
};
let sellerCouriersPromise: Promise<SellerCouriers> | null = null;
const sellerCouriersListeners = new Set<(v: SellerCouriers) => void>();
function useSellerCouriers() {
  const [v, setV] = useState<SellerCouriers>({ couriers: [], defaultCourier: null });
  useEffect(() => {
    if (!sellerCouriersPromise) {
      sellerCouriersPromise = courierApi('/api/seller/couriers').catch(() => {
        sellerCouriersPromise = null;
        return { couriers: [], defaultCourier: null };
      });
    }
    let live = true;
    sellerCouriersPromise.then((r) => live && setV(r));
    sellerCouriersListeners.add(setV);
    return () => {
      live = false;
      sellerCouriersListeners.delete(setV);
    };
  }, []);
  return v;
}

// Profile: the courier this seller ships with. Only couriers that pick up in the seller's city can be
// chosen; the customer pays this courier's charge at checkout, and "Book & ship" opens on it.
export const SellerCourierChoice = () => {
  const v = useSellerCouriers();
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!v.couriers.length) return null;
  const choose = async (id: string) => {
    setBusy(id);
    setMsg(null);
    try {
      await courierApi('/api/seller/couriers/choose', { method: 'POST', body: JSON.stringify({ courier: id }) });
      const next = { ...v, chosen: id, defaultCourier: id };
      sellerCouriersPromise = Promise.resolve(next);
      sellerCouriersListeners.forEach((f) => f(next));
      setMsg({ ok: true, text: 'Saved. Your parcels go with this courier.' });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'Could not save.' });
    } finally {
      setBusy('');
    }
  };
  return (
    <div className={`${ui.card} p-5 sm:p-6 space-y-3`}>
      <div className="flex items-center gap-2">
        <Truck className="w-4 h-4" />
        <strong className="text-[14px]">Your courier</strong>
        <HelpDot id="seller.courier" />
      </div>
      <p className="text-xs text-mute">
        Choose the courier that picks up parcels from you{v.city ? ` in ${v.city}` : ''}. Customers see every courier’s charge at checkout, but
        they pay the charge of your courier, and your parcels are booked with it.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {v.couriers.map((c) => {
          const active = (v.chosen || v.defaultCourier) === c.id;
          const blocked = c.picksUp === false;
          return (
            <button
              key={c.id}
              type="button"
              disabled={blocked || !!busy || (active && !!v.chosen)}
              onClick={() => choose(c.id)}
              className={`text-left px-3 py-2.5 border text-xs transition-colors rounded-btn ${
                active ? 'border-ink bg-mist' : 'border-black/[0.12] hover:border-black/40'
              } ${blocked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <span className="flex items-center justify-between gap-2">
                <strong>{c.label}</strong>
                {active && <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />}
              </span>
              <span className={`block text-2xs ${blocked ? 'text-rose-700' : 'text-mute'}`}>
                {busy === c.id
                  ? 'Saving...'
                  : blocked
                    ? `No pickup in ${v.city || 'your city'}`
                    : c.picksUp
                      ? `Picks up in ${v.city}`
                      : 'Pickup not checked yet'}
                {active && !v.chosen ? ' · store’s choice for now' : ''}
              </span>
            </button>
          );
        })}
      </div>
      {!v.city && <p className="text-2xs text-amber-800">Add your warehouse city in your profile so the right couriers can be checked.</p>}
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-800' : 'text-rose-700'}`}>{msg.text}</p>}
    </div>
  );
};
// The order's road from "accepted" to "delivered". Each dot is one job; the seller presses the next
// one when it is done and the customer gets an update in their order bell (tracking line).
const FULFIL_STEPS: { key: string; label: string; button: string }[] = [
  { key: 'CONFIRMED', label: 'Order accepted', button: '✓ Accept order' },
  { key: 'PROCESSING', label: 'Start packing', button: '📦 Start packing' },
  { key: 'PACKED', label: 'Complete packing', button: '✓ Packing complete' },
  { key: 'LABEL', label: 'Attach label', button: '🏷️ Label attached' },
  { key: 'READY', label: 'Ready for pickup', button: '📍 Ready for pickup' },
  { key: 'SHIPPED', label: 'Hand over to courier', button: 'Handed to courier' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for delivery', button: '🛵 Out for delivery' },
  { key: 'DELIVERED', label: 'Delivered', button: '✓ Delivered' },
];

/** How many steps are done */
const stepsDone = (o: SellerOrder) => {
  switch (o.status) {
    case 'CONFIRMED':
      return 1;
    case 'PROCESSING':
      return 2;
    case 'PACKED':
      // Packed before these steps existed: label and pickup count as done
      return o.fulfilment ? (o.fulfilment.READY ? 5 : o.fulfilment.LABEL ? 4 : 3) : 5;
    case 'SHIPPED':
      return 6;
    case 'OUT_FOR_DELIVERY':
      return 7;
    case 'DELIVERED':
      return 8;
    case 'RETURNED':
    case 'REFUNDED':
      // Came back without being delivered: the road stopped where the parcel turned back
      if (!o.delivery?.returnStartedAt) return 0;
      return (o.trackingEvents || []).some((e: any) => e.status === 'OUT_FOR_DELIVERY') ? 7 : 6;
    default:
      return 0;
  }
};

const shortWhen = (iso?: string) => {
  const d = iso ? new Date(iso) : null;
  return d && !isNaN(d.getTime()) ? d.toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
};

const FulfilmentTrack: React.FC<{
  order: SellerOrder;
  busy: boolean;
  onStep: (key: string) => void;
}> = ({ order: o, busy, onStep }) => {
  const done = stepsDone(o);
  const scroller = useRef<HTMLOListElement>(null);
  // When each step happened: status steps from the tracking history, the packing steps from `fulfilment`
  const at = (key: string) =>
    key === 'LABEL' || key === 'READY'
      ? o.fulfilment?.[key]
      : [...(o.trackingEvents || [])].reverse().find((e: any) => e.status === key)?.at;

  // On a phone the road scrolls sideways: bring the next step into view
  useEffect(() => {
    const box = scroller.current;
    const next = box?.children[Math.min(done, FULFIL_STEPS.length - 1)] as HTMLElement | undefined;
    if (box && next) box.scrollLeft = Math.max(0, next.offsetLeft - box.clientWidth / 2 + next.clientWidth / 2);
  }, [done]);

  return (
    <ol ref={scroller} className="flex overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Order progress">
      {FULFIL_STEPS.map((s, i) => {
        const isDone = i < done;
        // A parcel turned back has no next step on this road (see ReturnTrack)
        const isNext = i === done && !o.delivery?.returnStartedAt;
        const canPress = isNext && s.key !== 'SHIPPED' && !busy;
        return (
          <li key={s.key} className="flex-1 min-w-[72px] flex flex-col items-center text-center">
            <span
              className={`h-8 px-0.5 flex items-end justify-center text-3xs leading-tight font-semibold ${
                isDone ? 'text-brand-2' : isNext ? 'text-ink' : 'text-mute'
              }`}
            >
              {s.label}
            </span>
            <div className="flex items-center w-full mt-1">
              <span className={`h-[3px] flex-1 ${i === 0 ? 'invisible' : i <= done ? 'bg-brand' : 'bg-ink/20'}`} />
              <button
                type="button"
                disabled={!canPress}
                onClick={() => onStep(s.key)}
                title={canPress ? `Press when done: ${s.label}` : s.label}
                aria-label={isDone ? `${s.label}: done` : s.label}
                className={`w-6 h-6 !p-0 !rounded-full shrink-0 flex items-center justify-center text-2xs font-bold text-white transition-colors ${
                  isDone
                    ? 'bg-brand'
                    : isNext
                      ? 'bg-white border-2 border-brand ring-4 ring-amber-300 animate-pulse cursor-pointer disabled:cursor-default'
                      : 'bg-white border-2 border-line-2'
                }`}
              >
                {isDone ? '✓' : ''}
              </button>
              <span
                className={`h-[3px] flex-1 ${i === FULFIL_STEPS.length - 1 ? 'invisible' : i < done - 1 ? 'bg-brand' : 'bg-ink/20'}`}
              />
            </div>
            <span className="mt-1 h-6 text-3xs leading-tight text-mute">{isDone ? shortWhen(at(s.key)) : isNext ? 'Next' : ''}</span>
          </li>
        );
      })}
    </ol>
  );
};

type OrderAct = (o: SellerOrder, body: Record<string, any>, path?: string) => Promise<void>;
const DELIVERY_API = '/api/seller/orders/delivery';
const PROBLEM_REASONS = ['Customer not reachable', 'Customer refused the parcel', 'Customer cancelled at the door', 'Wrong or incomplete address', 'Customer asked for another day'];

/** The way back: not delivered → on the way back to you → received back */
const ReturnTrack: React.FC<{ order: SellerOrder; busy: boolean; act: OrderAct }> = ({ order: o, busy, act }) => {
  const dl = o.delivery || {};
  const received = Boolean(dl.returnReceivedAt) || ['RETURNED', 'REFUNDED'].includes(o.status);
  const steps = [
    { label: 'Not delivered', at: dl.returnStartedAt, done: true },
    { label: 'Coming back to you', at: dl.returnStartedAt, done: true },
    { label: 'Received back', at: dl.returnReceivedAt, done: received },
  ];
  return (
    <div className="pt-3 border-t border-rose-200 space-y-2">
      <div className="text-xs font-bold text-rose-900 flex items-center gap-1">
        ↩ Return: {dl.returnReason} {dl.returnBy === 'COURIER' && <span className="font-normal text-rose-700">(reported by the courier)</span>}
      </div>
      <ol className="flex">
        {steps.map((s, i) => (
          <li key={s.label} className="flex-1 flex flex-col items-center text-center">
            <span className={`h-7 flex items-end text-3xs leading-tight font-semibold ${s.done ? 'text-rose-900' : 'text-ink'}`}>{s.label}</span>
            <div className="flex items-center w-full mt-1">
              <span className={`h-[3px] flex-1 ${i === 0 ? 'invisible' : s.done ? 'bg-rose-600' : 'bg-ink/20'}`} />
              <span
                className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-2xs font-bold text-white ${
                  s.done ? 'bg-rose-600' : 'bg-white border-2 border-rose-600 ring-4 ring-amber-300 animate-pulse'
                }`}
              >
                {s.done ? '✓' : ''}
              </span>
              <span className={`h-[3px] flex-1 ${i === steps.length - 1 ? 'invisible' : steps[i + 1].done ? 'bg-rose-600' : 'bg-ink/20'}`} />
            </div>
            <span className="mt-1 h-6 text-3xs leading-tight text-mute">{s.done ? shortWhen(s.at) : 'Next'}</span>
          </li>
        ))}
      </ol>
      {!received && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              window.confirm(`Do you have parcel ${o.orderNumber} back in your hands? Its stock will be added back.`) &&
              act(o, { action: 'RETURN_RECEIVED' }, DELIVERY_API)
            }
            className={`${ui.primary} !bg-rose-700 hover:!bg-rose-800`}
          >
            {sign('📦 Return received')}
          </button>
          <span className="text-2xs text-mute">Press only when the parcel is back with you. Check it is complete.</span>
        </div>
      )}
    </div>
  );
};

/** On the way: a failed delivery attempt, or the parcel turning back */
const DeliveryProblem: React.FC<{ order: SellerOrder; busy: boolean; act: OrderAct }> = ({ order: o, busy, act }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(PROBLEM_REASONS[0]);
  const [other, setOther] = useState('');
  const why = reason === 'OTHER' ? other.trim() : reason;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${ui.secondary} !border-orange-300 !text-orange-900`}>
        {sign('⚠️ Delivery problem?')} <HelpDot id="seller.order.delivery" />
      </button>
    );
  }
  return (
    <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 space-y-2">
      <div className="font-bold text-orange-950">What happened with the delivery?</div>
      <select value={reason} onChange={(e) => setReason(e.target.value)} className={`${ui.field} w-full`}>
        {PROBLEM_REASONS.map((r) => (
          <option key={r}>{r}</option>
        ))}
        <option value="OTHER">Something else...</option>
      </select>
      {reason === 'OTHER' && (
        <input value={other} onChange={(e) => setOther(e.target.value)} maxLength={120} placeholder="Write the reason" className={`${ui.field} w-full`} />
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || why.length < 3}
          onClick={() => act(o, { action: 'ATTEMPT', reason: why }, DELIVERY_API).then(() => setOpen(false))}
          className={ui.secondary}
        >
          Attempt failed, rider will try again
        </button>
        <button
          type="button"
          disabled={busy || why.length < 3}
          onClick={() =>
            window.confirm('Mark this parcel as coming back to you? It will move to "Coming back" and will not earn a payout.') &&
            act(o, { action: 'RETURN_START', reason: why }, DELIVERY_API).then(() => setOpen(false))
          }
          className={ui.dangerSolid}
        >
          ↩ Parcel is coming back
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-2 text-xs font-semibold text-mute cursor-pointer">
          Close
        </button>
      </div>
    </div>
  );
};

/** Everywhere the parcel has been: every tracking line, newest first */
const ParcelHistory: React.FC<{ order: SellerOrder }> = ({ order: o }) => {
  const [all, setAll] = useState(false);
  const events = [...(o.trackingEvents || [])].reverse();
  if (!events.length) return null;
  const shown = all ? events : events.slice(0, 4);
  return (
    <div className="p-3 rounded-xl border border-line bg-white">
      <div className="text-xs font-bold text-ink mb-2">Parcel history</div>
      <ul className="space-y-2 border-l-2 border-line pl-3">
        {shown.map((e: any, i: number) => (
          <li key={`${e.at}-${i}`} className="relative">
            <span className={`absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full ${i === 0 ? 'bg-brand' : 'bg-line-2'}`} />
            <div className="text-ink">
              {e.location && (
                <span className="inline-flex items-center gap-0.5 font-semibold mr-1">
                  <MapPin className="w-3 h-3" />
                  {e.location} ·
                </span>
              )}
              {e.note}
            </div>
            <div className="text-3xs text-mute">{shortWhen(e.at)}</div>
          </li>
        ))}
      </ul>
      {events.length > 4 && (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 text-2xs font-semibold text-brand cursor-pointer">
          {all ? 'Show less' : `Show all ${events.length}`}
        </button>
      )}
    </div>
  );
};

/** Cash on delivery, not sent yet: what became of this customer's earlier orders on the store (three numbers, nothing else) */
const CustomerRecordCheckOpen: React.FC<{ orderId: string }> = ({ orderId }) => {
  const { showToast } = useStore();
  const [record, setRecord] = useState<{ delivered: number; cancelled: number; cameBack: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const ask = async () => {
    setAsking(true);
    try {
      setRecord((await api(`/api/seller/orders/${encodeURIComponent(orderId)}/customer-record`)).record);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setAsking(false);
    }
  };
  const lost = record ? record.cancelled + record.cameBack : 0;
  return (
    <div className="flex items-center gap-1 pt-1">
      {!record ? (
        <button type="button" disabled={asking} onClick={ask} className="font-semibold text-brand underline underline-offset-2 cursor-pointer disabled:opacity-50">
          {asking ? 'Checking...' : 'Check earlier orders'}
        </button>
      ) : (
        <span role="status" className={`px-2 py-1 rounded-lg border ${lost > record.delivered ? 'bg-amber-50 border-amber-300 text-amber-950' : 'bg-page border-line text-ink-2'}`}>
          {lost + record.delivered ? `Earlier orders: ${record.delivered} delivered, ${record.cancelled} cancelled, ${record.cameBack} came back` : 'No finished orders before this one'}
        </span>
      )}
      <HelpDot id="seller.order.record" />
    </div>
  );
};

const SellerOrderCard: React.FC<{
  order: SellerOrder;
  busy: boolean;
  act: (o: SellerOrder, body: Record<string, any>, path?: string) => Promise<void>;
  chatUnread: number;
  onChatRead: () => void;
}> = ({ order: o, busy, act, chatUnread, onChatRead }) => {
  const { settings, showToast } = useStore();
  const isHelper = React.useContext(HelperMode);
  const [courier, setCourier] = useState(o.courierName || 'TCS');
  const [tracking, setTracking] = useState(o.trackingNumber || '');
  const [declineReply, setDeclineReply] = useState('');
  const apiCouriers = useSellerCouriers();
  const closed = ['CANCELLED', 'RETURNED', 'REFUNDED', 'DELIVERED'].includes(o.status);
  const shipped = ['SHIPPED', 'OUT_FOR_DELIVERY'].includes(o.status);
  const btn = 'rounded-btn px-2.5 py-1.5 text-2xs font-semibold border cursor-pointer disabled:opacity-50';
  const storeName = settings.storeName || 'our store';
  const supplierFor = (productId: string) => (o.supplierItems || []).find((s) => s.productId === productId);
  // Items sourced from another app (Oshi, YourMart, ...): the seller orders them there
  const hasSupplier = (o.items || []).some((it) => {
    const s = supplierFor(it.productId);
    return s && !isDirectSource(s.supplierName);
  });
  // Own-courier COD: the seller kept the cash, so their earning is the cash minus the store's share
  const earning = o.cashWithSeller ? Number(o.total) - (Number(o.storeDue) || 0) + (Number(o.sellerEarning) || 0) : Number(o.sellerEarning) || 0;
  const profit = earning - (Number(o.supplierCost) || 0);

  // Text to paste into the supplier's portal / WhatsApp when forwarding a dropshipping order
  const supplierText =
    `Order ${o.orderNumber}\n` +
    (o.items || [])
      .map((i) => {
        const s = supplierFor(i.productId);
        return `• ${i.name} x${i.quantity}${s?.supplierSku ? ` (SKU ${s.supplierSku})` : ''}${s?.supplierProductUrl ? `\n  ${s.supplierProductUrl}` : ''}`;
      })
      .join('\n') +
    `\n\nDeliver to: ${o.customerName}, ${o.customerPhone || '(phone shows after you press "Sent to supplier")'}\n${o.shippingAddressSummary || ''}\n` +
    (o.paymentMethod === 'COD' ? `Collect cash on delivery: ${formatPKR(o.total)}\n` : 'Prepaid, do not collect cash\n');

  const copySupplierText = async () => {
    try {
      await navigator.clipboard.writeText(supplierText);
      showToast('Order details copied. Paste them into the supplier portal.');
    } catch {
      window.prompt('Copy these order details for the supplier:', supplierText);
    }
  };

  const isNew = ['PENDING_CONFIRMATION', 'PENDING'].includes(o.status);
  const returning = isReturning(o);
  // What the shop itself takes off: its bundle price, then a code
  const bundleOff = bundleOfOrder(o).off;
  const codeOff = Number((Number(o.discount || 0) - (Number((o as any).promoDiscount) || 0) - bundleOff).toFixed(2));
  const attempts = o.delivery?.attempts || [];
  const nextStep = closed || returning ? undefined : FULFIL_STEPS[stepsDone(o)];
  // Tracking number form: at the "Hand over to courier" step (supplier orders: any time after
  // "Sent to supplier", since the supplier packs and ships them)
  const showShipForm = !closed && !shipped && !isNew && (nextStep?.key === 'SHIPPED' || hasSupplier);
  const doStep = (key: string) =>
    key === 'LABEL' || key === 'READY' ? act(o, { step: key }, '/api/seller/orders/step') : act(o, { status: key });
  // Supplier-app items are sent by the supplier, so the store's courier is not booked for them
  const couriersOff = useOff('seller.couriers'); // Admin → Control
  const showCourierBox = !closed && (!couriersOff || o.courierBooking?.trackingNumber) && (o.courierBooking?.trackingNumber || (!hasSupplier && !shipped && o.status !== 'PENDING_CONFIRMATION' && apiCouriers.couriers.length > 0));
  const trackingWhatsApp = whatsAppLink(
    o.customerPhone,
    `Hello ${o.customerName}!\n\nYour order #${o.orderNumber} has been handed to ${o.courierName || 'the courier'}.\n` +
      `Tracking number: ${o.trackingNumber}\n` +
      (o.paymentMethod === 'COD' ? `Please pay ${formatPKR(o.total)} on delivery.\n` : '') +
      `Thank you! ${storeName}`
  );

  return (
    <div className={`${ui.card} text-xs`}>
      {/* ---------------- header: number, status, payment, date, amount */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-page rounded-t-2xl">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-bold text-[13px]">{o.orderNumber}</span>
          <span className={`${ui.chip} ${statusTone(o.status)}`}>{statusLabel[o.status] || o.status}</span>
          <span className={`${ui.chip} bg-white border-line-2 text-ink-2`}>{o.paymentMethod === 'COD' ? 'Cash on Delivery' : o.paymentMethod}</span>
          {o.cancelRequest?.status === 'PENDING' && !closed && <span className={`${ui.chip} bg-rose-50 border-rose-300 text-rose-800`}>Cancel requested</span>}
          {returning && <span className={`${ui.chip} bg-rose-50 border-rose-300 text-rose-800`}>↩ Coming back</span>}
          {attempts.length > 0 && (
            <span className={`${ui.chip} bg-orange-50 border-orange-300 text-orange-900`}>
              {attempts.length} failed attempt{attempts.length > 1 ? 's' : ''}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-mute">
            {new Date(o.createdAt).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </span>
          <span className="text-[14px] font-bold">{formatPKR(o.total)}</span>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {!closed || o.status === 'DELIVERED' || o.delivery?.returnStartedAt ? (
          <div className="p-3 rounded-xl border border-line bg-page space-y-3">
            <FulfilmentTrack order={o} busy={busy} onStep={doStep} />
            {o.delivery?.returnStartedAt && <ReturnTrack order={o} busy={busy} act={act} />}
            {nextStep && (
              <div className="pt-3 border-t border-line space-y-2">
                {showShipForm && (
                  <div className="space-y-2">
                    <div className="font-semibold text-ink-2 flex items-center gap-1">
                      <Truck className="w-4 h-4" /> Hand over to courier: enter the tracking number <HelpDot id="seller.order.ship" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select value={courier} onChange={(e) => setCourier(e.target.value)} className={ui.field}>
                        {COURIERS.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                      <input
                        value={tracking}
                        onChange={(e) => setTracking(e.target.value)}
                        placeholder="Courier tracking #"
                        className={`${ui.field} font-mono w-44`}
                      />
                      <button
                        type="button"
                        disabled={busy || tracking.trim().length < 4}
                        onClick={() => act(o, { status: 'SHIPPED', courierName: courier, trackingNumber: tracking.trim() })}
                        className={ui.dark}
                      >
                        <Truck className="w-3.5 h-3.5" /> Handed to courier
                      </button>
                    </div>
                  </div>
                )}
                {nextStep.key !== 'SHIPPED' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={busy} onClick={() => doStep(nextStep.key)} className={ui.primary}>
                      {sign(nextStep.button)}
                    </button>
                    <span className="text-2xs text-mute flex items-center gap-1">
                      Press when this is done. The customer gets an update. <HelpDot id="seller.order.steps" />
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}

        {/* ---------------- customer · items · money */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1">
            <div className={ui.label}>Customer</div>
            <div className="font-semibold text-[13px]">{o.customerName}</div>
            {o.customerPhone ? (
              <a href={`tel:${o.customerPhone}`} className="font-mono text-brand font-semibold">
                {o.customerPhone}
              </a>
            ) : (
              <div className="text-mute flex items-center gap-1">
                {symbol('📵', 'w-3.5 h-3.5 shrink-0')} Phone shows after you press <strong>Ready for pickup</strong> <HelpDot id="seller.order.chat" />
              </div>
            )}
            <div className="text-mute leading-relaxed">{o.shippingAddressSummary}</div>
            {o.paymentMethod === 'COD' && !closed && !shipped && !returning && <CustomerRecordCheck orderId={o.id} />}
          </div>
          <div className="space-y-2">
            <div className={ui.label}>Items</div>
            {(o.items || []).map((it, i) => {
              // Where this product comes from (private: the customer's order never shows it)
              const source = normalizeSource(supplierFor(it.productId)?.supplierName);
              return (
                <div key={i} className="flex items-start gap-2">
                  {it.image ? (
                    <img src={it.image} alt="" className="w-10 h-10 rounded-lg object-cover border border-line shrink-0" />
                  ) : (
                    <span className="w-10 h-10 rounded-lg bg-mist flex items-center justify-center shrink-0">
                      <Package className="w-4 h-4 text-mute" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold leading-snug">
                      {it.quantity} × {it.name}
                      {it.variant ? <span className="text-mute"> ({it.variant})</span> : null}
                    </div>
                    {/* Kind of product and what the customer chose / wrote (text to print, rental days, job details) */}
                    {it.productType && <ProductTypeBadge type={it.productType} className="mt-0.5" />}
                    {it.optionsText && (
                      <div className="mt-1 px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-950 break-words">{it.optionsText}</div>
                    )}
                    <span
                      className={`${ui.chip} mt-0.5 ${
                        source === DIRECT_SOURCE ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-violet-50 border-violet-300 text-violet-900'
                      }`}
                    >
                      {source === DIRECT_SOURCE ? 'Direct seller' : `From ${source}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="space-y-1 md:pl-4 md:border-l md:border-line">
            <div className={ui.label}>Money</div>
            {bundleOff > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-mute break-words min-w-0">Bundle: {bundleOfOrder(o).names.join(', ')}</span>
                <span className="whitespace-nowrap">− {formatPKR(bundleOff)}</span>
              </div>
            )}
            {o.couponCode && codeOff > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-mute break-all">Discount with {o.couponCode}</span>
                <span className="whitespace-nowrap">− {formatPKR(codeOff)}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-mute">Customer pays</span>
              <strong>{formatPKR(o.total)}</strong>
            </div>
            {!isHelper && (
            <>
            <div className="flex justify-between gap-2">
              <span className="text-mute">Commission ({o.commissionPercent}%)</span>
              <span>− {formatPKR(o.commissionAmount)}</span>
            </div>
            {Number(o.supplierCost) > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-mute">Cost of goods</span>
                <span>− {formatPKR(Number(o.supplierCost))}</span>
              </div>
            )}
            <div className="flex justify-between gap-2 pt-1 mt-1 border-t border-dashed border-line-2 text-emerald-800 font-bold">
              <span>{Number(o.supplierCost) > 0 ? 'Your profit' : 'Your earning'}</span>
              <span className={Number(o.supplierCost) > 0 && profit < 0 ? 'text-rose-700' : ''}>
                {formatPKR(Number(o.supplierCost) > 0 ? profit : earning)}
              </span>
            </div>
            {o.cashWithSeller && (
              <div className="mt-1 p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 leading-snug">
                You collected {formatPKR(o.total)} cash (own courier). The store's share {formatPKR(Number(o.storeDue) || 0)} was taken from your{' '}
                <strong>Commission balance</strong> (Earnings).
              </div>
            )}
            {!o.cashWithSeller && o.paymentMethod === 'COD' && !o.courierBooking?.trackingNumber && !closed && (
              <div className="mt-1 text-2xs text-mute leading-snug">
                Sent with your own courier, the cash comes to you: the store's share is then taken from your Commission balance. With “Book &amp; ship” the store collects it.
              </div>
            )}
            {o.payoutId && <div className="text-emerald-800 font-semibold">✓ {o.payoutId === 'OWN_SHOP' ? 'Settled' : 'Paid out'}</div>}
            </>
            )}
            {(returning || bucketOf(o) === 'RETURNED') && <div className="text-rose-700 font-semibold">Not delivered: no payout for this order</div>}
          </div>
        </div>

        {/* Chat with the customer while the order runs (no phone numbers / links: server/orderChat.ts) */}
        <OrderChat mode="seller" orderId={o.id} customerName={o.customerName} unread={chatUnread} onRead={onChatRead} />

        {hasSupplier && !closed && !shipped && (
          <div className="p-3 rounded-xl bg-violet-50 border border-violet-200 space-y-2">
            <div className="font-bold text-violet-950">Order these items on the source app</div>
            {(o.items || []).map((it, i) => {
              const sp = supplierFor(it.productId);
              if (!sp || isDirectSource(sp.supplierName)) return null;
              return (
                <div key={i} className="text-ink">
                  {it.quantity} × {it.name}
                  {it.variant ? ` (${it.variant})` : ''} — <strong>{normalizeSource(sp.supplierName)}</strong>
                  {sp.supplierSku ? ` · SKU ${sp.supplierSku}` : ''}
                  {Number(sp.supplierCostPrice) > 0 ? ` · cost ${formatPKR(Number(sp.supplierCostPrice))}` : ''}
                  {sp.supplierProductUrl && (
                    <a href={sp.supplierProductUrl} target="_blank" rel="noopener noreferrer" className="ml-2 font-semibold underline text-violet-900">
                      Open on {normalizeSource(sp.supplierName)}
                    </a>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copySupplierText} className={ui.secondary}>
                Copy order for supplier <HelpDot id="seller.order.supplier" />
              </button>
              {o.status === 'CONFIRMED' && (
                <button type="button" disabled={busy} onClick={() => act(o, { status: 'PROCESSING' })} className={`${ui.primary} !bg-violet-700 hover:!bg-violet-800`}>
                  {sign('✓ Sent to supplier')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* The customer asked to cancel after the free-cancel time: accept (cancels the order) or decline */}
        {!closed && o.cancelRequest?.status === 'PENDING' && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
            <div className="font-bold text-rose-900">
              The customer asked to cancel this order: {o.cancelRequest.reason}
              {o.cancelRequest.note ? ` — "${o.cancelRequest.note}"` : ''}
            </div>
            <div className="text-mute">If the parcel is not packed yet, please accept. Decline only when it is already being packed or sent, and say why.</div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy} onClick={() => act(o, { status: 'CANCELLED' })} className={ui.dangerSolid}>
                Accept and cancel order <HelpDot id="seller.order.cancelRequest" />
              </button>
              <input
                value={declineReply}
                onChange={(e) => setDeclineReply(e.target.value)}
                placeholder="Why it cannot be cancelled (e.g. already packed)"
                maxLength={200}
                className={`${ui.field} flex-1 min-w-[180px]`}
              />
              <button
                type="button"
                disabled={busy || declineReply.trim().length < 5}
                onClick={() => act(o, { reply: declineReply.trim() }, '/api/seller/orders/cancel-request/decline')}
                className={ui.secondary}
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {showCourierBox && (
          <CourierBookBox
            orderId={o.id}
            couriers={apiCouriers.couriers}
            defaultCourier={apiCouriers.defaultCourier}
            preferredCourier={(o as any).deliveryCourier}
            apiBase="/api/seller/couriers"
            defaultWeightKg={o.shippingCalculationSnapshot?.actualWeightKg || o.shippingCalculationSnapshot?.billableWeightKg}
            booking={o.courierBooking}
            onBooked={(p) => act(o, { status: 'SHIPPED', courierName: p.courierName, trackingNumber: p.trackingNumber })}
          />
        )}

        {/* ---------------- next step: one main button, the rest in "More" */}
        {!closed && (
          <div className="pt-3 border-t border-line space-y-3">
            {shipped && !returning && <DeliveryProblem order={o} busy={busy} act={act} />}
            <div className="flex flex-wrap items-center gap-2">
              {o.status === 'SHIPPED' && !returning && (
                <button type="button" disabled={busy} onClick={() => act(o, { status: 'DELIVERED' })} className={ui.secondary}>
                  {sign('✓ Delivered (skip Out for delivery)')}
                </button>
              )}
              {shipped && !returning && o.trackingNumber && (
                <a href={trackingWhatsApp} target="_blank" rel="noopener noreferrer" className={ui.whatsapp}>
                  Send tracking on WhatsApp
                </a>
              )}
              {/* The seller can cancel until the parcel is handed to the courier's rider */}
              {!shipped && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const reason = window.prompt(`Reason for cancelling order ${o.orderNumber}? (the customer sees it; the stock is restored)`);
                    if (reason !== null) act(o, { status: 'CANCELLED', reason: reason.trim() });
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-300 text-rose-700 text-xs font-semibold hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                >
                  {sign('✕ Cancel order')} <HelpDot id="seller.order.cancel" />
                </button>
              )}
              <div className="ml-auto">
                <MoreMenu
                  items={[
                    shipped && {
                      label: (
                        <>
                          <MapPin className="w-4 h-4" /> Add parcel location
                        </>
                      ),
                      disabled: busy,
                      onClick: () => {
                        const location = window.prompt('Where is the parcel now? (e.g. "Lahore hub")');
                        if (location && location.trim()) act(o, { location: location.trim() }, '/api/seller/orders/event');
                      },
                    },
                  ]}
                />
              </div>
            </div>
          </div>
        )}
        {o.trackingNumber && (
          <div className="text-2xs text-mute flex items-center gap-1.5">
            <Truck className="w-3.5 h-3.5" /> {o.courierName}: <span className="font-mono font-semibold text-ink-2">{o.trackingNumber}</span>
          </div>
        )}
        {o.trackingNumber && <ParcelHistory order={o} />}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ products

const emptyProduct = {
  id: '',
  name: '',
  price: '',
  compareAtPrice: '',
  stock: '10',
  category: '',
  brand: '',
  primaryImage: '',
  images: [] as string[],
  videoUrl: '',
  brandProofUrl: '',
  flashPrice: '',
  flashEndsAt: '',
  shortDescription: '',
  description: '',
  weightKg: '0.5',
  dimensions: '',
  info: {} as ProductInfo,
  shipping: emptyShipping as ShippingForm,
  variants: [] as VariantRow[],
  variantTitle: '',
  status: 'ACTIVE' as 'ACTIVE' | 'DRAFT',
  supplierName: '',
  supplierCostPrice: '',
  supplierProductUrl: '',
  supplierSku: '',
  adminHiddenReason: '',
  /** Set when the form was opened with "Copy": the name of the first product */
  copiedFrom: '',
  // Kind of product (chosen first; '' = not chosen yet) and its own fields (src/services/productTypes.ts)
  productType: '' as ProductType | '',
  typeDetails: {} as ProductTypeDetails,
  // Downloads: link / instructions / licence keys the buyer gets after paying (private)
  delivery: { link: '', note: '', keys: '' } as DeliveryForm,
};

type ProductFilter = 'ALL' | 'ACTIVE' | 'DRAFT' | 'OUT' | 'IMPROVE' | 'ARCHIVED';

const KEPT = (Object.keys(emptyProduct) as (keyof typeof emptyProduct)[]).filter(
  (k) => !['id', 'delivery', 'shipping', 'adminHiddenReason', 'flashPrice', 'flashEndsAt', 'brandProofUrl', 'supplierName', 'supplierCostPrice', 'supplierProductUrl', 'supplierSku'].includes(k)
);
/** A new listing counts as started once one of these is filled in */
const STARTED: (keyof typeof emptyProduct)[] = ['name', 'price', 'images', 'videoUrl', 'shortDescription', 'description', 'variants', 'category'];
const alike = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The form as src/services/listingQuality.ts reads it */
const draftOf = (e: typeof emptyProduct): ListingDraft => {
  const kind = typeInfo((e.productType || 'PHYSICAL') as ProductType);
  return {
    ...e,
    brandType: e.info.brandType,
    info: e.info,
    variants: kind.countsStock ? e.variants : [],
    ships: kind.ships,
    countsStock: kind.countsStock,
    isDownload: e.productType === 'DIGITAL' || e.productType === 'SOFTWARE',
    hasDelivery: Boolean(e.delivery.link.trim() || e.delivery.keys.trim() || e.delivery.note.trim()),
  };
};

type ProductSort = 'NEW' | 'NAME' | 'LOW_STOCK' | 'PRICE_UP' | 'PRICE_DOWN';
const SORTS: [ProductSort, string][] = [
  ['NEW', 'Last changed first'],
  ['NAME', 'Name A to Z'],
  ['LOW_STOCK', 'Lowest stock first'],
  ['PRICE_UP', 'Lowest price first'],
  ['PRICE_DOWN', 'Highest price first'],
];
const sorted = (list: ListProduct[], by: ProductSort) =>
  by === 'NEW'
    ? list
    : [...list].sort((a, b) =>
        by === 'NAME' ? String(a.name).localeCompare(String(b.name)) : by === 'LOW_STOCK' ? Number(a.stock) - Number(b.stock) : by === 'PRICE_UP' ? Number(a.price) - Number(b.price) : Number(b.price) - Number(a.price)
      );
/** Few pictures sell less: the "To improve" filter */
const FEW_PICTURES = 5;
const toImprove = (p: ListProduct) => p.status !== 'ARCHIVED' && p.pictures !== undefined && p.pictures < FEW_PICTURES;

/** Price and stock changed in the list itself */
const QuickEdit: React.FC<{ product: ListProduct; onSaved: (p: ListProduct) => void; onClose: () => void }> = ({ product: p, onSaved, onClose }) => {
  const { showToast } = useStore();
  const [price, setPrice] = useState(String(p.price));
  const [stock, setStock] = useState(String(p.stock));
  const [busy, setBusy] = useState(false);
  const withStock = typeInfo((p.productType || 'PHYSICAL') as ProductType).countsStock && !p.variants?.length;
  const saveIt = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { product } = await api(`/api/seller/products/${encodeURIComponent(p.id)}/quick`, {
        method: 'POST',
        body: JSON.stringify({ price: Number(price), ...(withStock ? { stock: Number(stock) } : {}) }),
      });
      onSaved(product);
      showToast('Saved.');
    } catch (err: any) {
      showToast(err.message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={saveIt} className="mt-2 pt-2 border-t border-line flex flex-wrap items-end gap-2" data-quick-edit>
      <label className="flex-1 min-w-[70px] text-2xs font-semibold text-mute">
        Price (PKR)
        <input autoFocus value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" className={`${ui.field} mt-0.5 w-full`} />
      </label>
      {withStock && (
        <label className="w-[72px] text-2xs font-semibold text-mute">
          Stock
          <input value={stock} onChange={(e) => setStock(e.target.value)} inputMode="numeric" className={`${ui.field} mt-0.5 w-full`} />
        </label>
      )}
      <div className="flex gap-1">
        <button type="submit" disabled={busy} className={`${ui.primary} !px-2.5`}>
          {busy ? 'Saving...' : 'Save'}
        </button>
        <button type="button" onClick={onClose} className={`${ui.secondary} !px-2.5`}>
          Close
        </button>
      </div>
    </form>
  );
};

const ProductsTab: React.FC<{ uid: string; categoryNames: string[]; shipsFrom: string; commission: number | null }> = ({ uid, categoryNames, shipsFrom, commission }) => {
  // Admin → Control
  const addOff = useOff('seller.addProducts');
  const editOff = useOff('seller.editProducts');
  const { showToast } = useStore();
  const isHelper = React.useContext(HelperMode);
  const [products, setProducts] = useState<ListProduct[] | null>(() => readCache<ListProduct[]>(PRODUCTS_CACHE_KEY, uid));
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<typeof emptyProduct | null>(null);
  // Phone back button while the product form is open: closes the form and stays on Products
  useBackCloses(!!editing, () => setEditing(null));
  // The AI video maker window for the product being edited
  const [videoFor, setVideoFor] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ProductFilter>('ALL');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [sort, setSort] = useState<ProductSort>('NEW');
  const [quickFor, setQuickFor] = useState('');
  // After "Publish" or "Save as draft" with something missing: everything that is missing, until it is filled in
  const [wanted, setWanted] = useState<'ACTIVE' | 'DRAFT' | null>(null);
  const [justSaved, setJustSaved] = useState<{ id: string; name: string; price: number; live: boolean; why?: string } | null>(null);
  // Why the store did not take the listing (its own words); stays until the next try
  const [refused, setRefused] = useState('');
  // Work that was not saved stays on this device: closing the form, a lost connection or an empty battery cost nothing
  const [unsaved, setUnsaved] = useState<UnsavedListing[]>([]);
  const openedAs = useRef<{ key: string; form: typeof emptyProduct } | null>(null);
  const lastForm = useRef<typeof emptyProduct | null>(null);
  const readUnsaved = () => readCache<UnsavedListing[]>(UNSAVED_KEY, uid) || [];
  const keepWork = (form: typeof emptyProduct) => {
    const o = openedAs.current;
    if (!o) return;
    const list = readUnsaved().filter((u) => u.key !== o.key);
    if ((form.id ? KEPT : STARTED).some((k) => !alike(form[k], o.form[k]))) {
      const from = form.id ? o.form : emptyProduct;
      const changes = Object.fromEntries(KEPT.filter((k) => !alike(form[k], from[k])).map((k) => [k, form[k]]));
      list.unshift({ key: o.key, id: form.id, name: form.name, image: form.images[0] || '', at: Date.now(), changes });
    }
    writeCache(UNSAVED_KEY, uid, list.slice(0, 5));
  };
  const dropWork = (key: string) => {
    const list = readUnsaved().filter((u) => u.key !== key);
    writeCache(UNSAVED_KEY, uid, list);
    setUnsaved(list);
  };
  useEffect(() => {
    if (!editing) {
      if (lastForm.current) keepWork(lastForm.current);
      lastForm.current = null;
      setWanted(null);
      setRefused('');
      setUnsaved(readUnsaved());
      return;
    }
    lastForm.current = editing;
    const t = setTimeout(() => keepWork(editing), 700);
    return () => clearTimeout(t);
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  // Another page of Seller Center is opened while the form is open: the last words are kept too
  useEffect(
    () => () => {
      if (lastForm.current) keepWork(lastForm.current);
    },
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );
  /** The category the form chose by itself from the listing name */
  const guessed = useRef('');
  const startNew = (changes: Partial<typeof emptyProduct> = {}, key = `new-${Date.now()}`) => {
    openedAs.current = { key, form: emptyProduct };
    guessed.current = '';
    setJustSaved(null);
    setEditing({ ...emptyProduct, ...changes });
    window.scrollTo({ top: 0 });
  };
  const mainPicture = useMainPicture(editing?.images[0]);

  const applyList = useCallback(
    (list: ListProduct[]) => {
      setProducts(list);
      writeCache(PRODUCTS_CACHE_KEY, uid, list);
    },
    [uid]
  );

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const d = await api('/api/seller/products');
      applyList(d.products);
    } catch (err: any) {
      showToast(err.message);
      setProducts((p) => p || []);
    } finally {
      setRefreshing(false);
    }
  }, [applyList, showToast]);
  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => setShown(PAGE_SIZE), [search, filter, sort]);

  const counts = useMemo(() => {
    const list = products || [];
    return {
      ALL: list.filter((p) => p.status !== 'ARCHIVED').length,
      ACTIVE: list.filter((p) => p.status === 'ACTIVE').length,
      DRAFT: list.filter((p) => p.status === 'DRAFT').length,
      OUT: list.filter((p) => p.status !== 'ARCHIVED' && Number(p.stock) <= 0).length,
      IMPROVE: list.filter(toImprove).length,
      ARCHIVED: list.filter((p) => p.status === 'ARCHIVED').length,
    };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (products || []).filter((p) => {
      if (filter === 'ALL' && p.status === 'ARCHIVED') return false;
      if (filter === 'IMPROVE' && !toImprove(p)) return false;
      if (filter === 'ACTIVE' && p.status !== 'ACTIVE') return false;
      if (filter === 'DRAFT' && p.status !== 'DRAFT') return false;
      if (filter === 'OUT' && (p.status === 'ARCHIVED' || Number(p.stock) > 0)) return false;
      if (filter === 'ARCHIVED' && p.status !== 'ARCHIVED') return false;
      return !q || [p.name, p.sku, p.category].some((v) => String(v || '').toLowerCase().includes(q));
    });
    return sorted(list, sort);
  }, [products, search, filter, sort]);

  // asCopy: the same form filled in as a new draft. What belongs to the first product only (its codes, stock, sale,
  // brand proof, download link and licence keys) is left out.
  // The main picture a product was on sale with when it was opened: with it, price, stock and texts can always be saved
  const liveWith = useRef({ id: '', main: '' });
  const keepsLivePicture = (e: typeof emptyProduct) => Boolean(e.id && e.id === liveWith.current.id && e.images[0] && e.images[0] === liveWith.current.main);
  const openEditor = async (p: ListProduct, asCopy = false, unfinished?: UnsavedListing) => {
    setOpening(p.id);
    try {
      const { product: full, supplier, brandProofUrl, delivery } = await api(`/api/seller/products/${encodeURIComponent(p.id)}`);
      const flashLive = Number(full.flashPrice) > 0 && full.flashEndsAt && Date.parse(full.flashEndsAt) > Date.now();
      liveWith.current = { id: ['DRAFT', 'ARCHIVED'].includes(String(full.status)) ? '' : String(full.id), main: String((Array.isArray(full.images) && full.images[0]) || full.primaryImage || '') };
      const form: typeof emptyProduct = {
        brandProofUrl: brandProofUrl || '',
        flashPrice: flashLive ? String(full.flashPrice) : '',
        flashEndsAt: flashLive ? full.flashEndsAt : '',
        supplierName: supplier?.supplierName || '',
        supplierCostPrice: supplier?.supplierCostPrice ? String(supplier.supplierCostPrice) : '',
        supplierProductUrl: supplier?.supplierProductUrl || '',
        supplierSku: supplier?.supplierSku || '',
        adminHiddenReason: full.adminHidden ? full.adminHiddenReason || 'Hidden by the store' : '',
        id: full.id,
        name: full.name,
        price: String(full.price),
        compareAtPrice: full.compareAtPrice ? String(full.compareAtPrice) : '',
        stock: String(full.stock),
        category: full.category,
        brand: full.brand || '',
        primaryImage: full.primaryImage || '',
        images: Array.isArray(full.images) && full.images.length ? full.images : full.primaryImage ? [full.primaryImage] : [],
        videoUrl: full.videoUrl || '',
        shortDescription: full.shortDescription || '',
        description: full.description || '',
        weightKg: String(full.weightKg || 0.5),
        dimensions: statedSize(full.dimensions),
        // Older products have no choice saved: their brand is the shop name unless a real one was set
        info: {
          ...(full.info || {}),
          brandType: full.info?.brandType || (full.brand && full.brand !== full.sellerName ? 'BRANDED' : 'NONE'),
        },
        shipping: shippingFormOf(full.shipping),
        variants: (Array.isArray(full.variants) ? full.variants : []).map((v: any) => ({
          id: String(v.id || Math.random().toString(36).slice(2, 10)),
          name: String(v.name || ''),
          price: typeof v.price === 'number' ? String(v.price) : '',
          stock: String(v.stock ?? 0),
          sku: String(v.sku || ''),
        })),
        variantTitle: full.variantTitle || '',
        status: full.status === 'DRAFT' ? 'DRAFT' : 'ACTIVE',
        productType: (full.productType as ProductType) || 'PHYSICAL',
        typeDetails: full.typeDetails || {},
        delivery: {
          link: delivery?.link || '',
          note: delivery?.note || '',
          keys: Array.isArray(delivery?.keys) ? delivery.keys.join('\n') : '',
        },
        copiedFrom: '',
      };
      let next: typeof emptyProduct = { ...form, ...(unfinished?.changes || {}) };
      if (asCopy) {
        const { barcode, ...info } = form.info;
        next = {
          ...form,
          id: '',
          copiedFrom: full.name,
          name: `${String(full.name).slice(0, 180)} (copy)`,
          status: 'DRAFT',
          stock: '0',
          flashPrice: '',
          flashEndsAt: '',
          brandProofUrl: '',
          adminHiddenReason: '',
          info,
          variants: form.variants.map((v) => ({ ...v, id: crypto.getRandomValues(new Uint32Array(1))[0].toString(36), sku: '', stock: '0' })),
          delivery: { link: '', note: '', keys: '' },
        };
      }
      openedAs.current = { key: next.id || `new-${Date.now()}`, form: asCopy ? next : form };
      guessed.current = '';
      setJustSaved(null);
      setEditing(next);
      window.scrollTo({ top: 0 });
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setOpening(null);
    }
  };

  // Opened from the Shop Coach ("Fix it myself" → Edit): show that product's form right away
  useEffect(() => {
    if (!pendingEditId) return;
    const id = pendingEditId;
    pendingEditId = null;
    openEditor({ id } as ListProduct);
  }, []);

  const save = async (as?: 'ACTIVE' | 'DRAFT') => {
    if (!editing) return;
    const status = as || editing.status;
    const ptype = (editing.productType || 'PHYSICAL') as ProductType;
    const kind = typeInfo(ptype);
    const isDownload = ptype === 'DIGITAL' || ptype === 'SOFTWARE';
    // A product that ships goes live only with its main picture on a pure white background (a draft can be saved).
    // One that is live already and keeps its main picture can be saved: only new pictures have to follow the rule
    const main = editing.images[0];
    const picture: MainPicture = !main ? 'none' : kind.ships && status === 'ACTIVE' ? mainPictureState(main, await checkPicture(main)) : 'white';
    const missing = listingProblems(draftOf(editing), status === 'ACTIVE', picture, keepsLivePicture(editing));
    if (missing.length) {
      setWanted(status);
      showToast(missing[0].text);
      setTimeout(() => document.querySelector('[data-listing-problems]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
      return;
    }
    setRefused('');
    // Downloads, services and subscriptions have no colours / sizes
    const variants = kind.countsStock ? editing.variants.filter((v) => v.name.trim()) : [];
    setSaving(true);
    try {
      // Shipping is cleared, as every product is delivered in the customer's own country with the
      // store's rates. The source (direct seller / Oshi / YourMart / ...) is private: only the seller
      // and the store team see it, on the product and on its orders.
      const { shipping, delivery, copiedFrom, ...fields } = editing;
      const direct = isDirectSource(editing.supplierName) || !kind.ships;
      const { product, heldForProof } = await api('/api/seller/products', {
        method: 'POST',
        body: JSON.stringify({
          ...fields,
          status,
          shipping: null,
          supplierName: normalizeSource(editing.supplierName),
          supplierProductUrl: direct ? '' : fixLink(editing.supplierProductUrl),
          supplierCostPrice: kind.ships ? Number(editing.supplierCostPrice) || 0 : 0,
          supplierSku: direct ? '' : editing.supplierSku,
          subcategory: groupOfCategory(editing.category) || undefined,
          price: Number(editing.price),
          compareAtPrice: Number(editing.compareAtPrice) || 0,
          stock: Number(editing.stock),
          weightKg: Number(editing.weightKg),
          variants,
          variantTitle: variants.length ? editing.variantTitle || 'Option' : '',
          productType: ptype,
          typeDetails: editing.typeDetails,
          ...(isDownload ? { delivery: { link: delivery.link.trim(), note: delivery.note, keys: delivery.keys } } : {}),
        }),
      });
      showToast(
        product.adminHidden
          ? 'Saved. The store has hidden this product, so it stays hidden until the store restores it.'
          : heldForProof
          ? 'Saved as a draft: branded items need a purchase invoice or brand approval. Upload it to go live.'
          : status === 'ACTIVE'
          ? 'Listing saved and live in the store.'
          : 'Draft saved.'
      );
      if (openedAs.current) dropWork(openedAs.current.key);
      openedAs.current = null;
      lastForm.current = null;
      setJustSaved({ id: product.id, name: product.name, price: Number(product.price) || 0, live: product.status === 'ACTIVE' && !product.adminHidden, why: product.adminHidden ? 'HIDDEN' : heldForProof ? 'PROOF' : '' });
      setEditing(null);
      window.scrollTo({ top: 0 });
      const rest = (products || []).filter((p) => p.id !== product.id);
      applyList([product, ...rest]);
    } catch (err: any) {
      showToast(err.message);
      setRefused(err.message);
      setTimeout(() => document.querySelector('[data-listing-refused]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    } finally {
      setSaving(false);
    }
  };

  // Copies the pictures in batches of 150 until all are stored
  const archiveImages = async () => {
    setArchiving(true);
    try {
      let total = 0;
      for (let round = 0; round < 40; round++) {
        const r = await api('/api/seller/media/archive', { method: 'POST' });
        total += r.archived || 0;
        if (!r.remaining || !r.archived) break;
        showToast(`${total} images saved, ${r.remaining} to go...`);
      }
      showToast(total ? `${total} images saved to the store.` : 'All images are already saved.');
      if (total) await load();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setArchiving(false);
    }
  };

  const archive = async (p: ListProduct) => {
    if (!window.confirm(`Remove "${p.name}" from the store?`)) return;
    try {
      await api(`/api/seller/products/${encodeURIComponent(p.id)}/archive`, { method: 'POST' });
      applyList((products || []).map((x) => (x.id === p.id ? { ...x, status: 'ARCHIVED' } : x)));
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const set = (k: keyof typeof emptyProduct) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setEditing((p) => (p ? { ...p, [k]: e.target.value } : p));

  if (bulkOpen) {
    return (
      <BulkUpload
        categoryNames={categoryNames}
        onClose={() => setBulkOpen(false)}
        onDone={async () => {
          setBulkOpen(false);
          await load();
        }}
      />
    );
  }

  const writeWithAi = async () => {
    if (!editing || editing.name.trim().length < 3) return showToast('Write the listing name first.');
    if ((editing.shortDescription.trim() || editing.description.trim()) && !window.confirm('The AI writes a new description and new key features. Replace the text you have now?')) return;
    setAiBusy(true);
    try {
      const r = await api('/api/ai/generate-product-content', {
        method: 'POST',
        body: JSON.stringify({ name: editing.name, category: editing.category, price: Number(editing.price) || 0 }),
      });
      setEditing((p) =>
        p ? { ...p, shortDescription: r.shortDescription || p.shortDescription, description: r.description || p.description } : p
      );
      showToast(
        r.fallback
          ? 'The AI is busy, so a simple description was written. Check and improve it before saving.'
          : 'Description written. Check it before saving.'
      );
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setAiBusy(false);
    }
  };

  // New listing: first choose what kind of product it is (each kind has its own form)
  if (editing && !editing.productType) {
    return (
      <ProductTypePicker
        onCancel={() => setEditing(null)}
        onPick={(t) =>
          setEditing((p) =>
            p
              ? {
                  ...p,
                  productType: t,
                  typeDetails: t === 'WHOLESALE' ? { minOrderQty: 10 } : t === 'RENTAL' ? { minDays: 1, maxDays: 30 } : t === 'SERVICE' ? { deliveryDays: 3, revisions: 2 } : {},
                  // Downloads, services and subscriptions are not a brand's goods
                  info: typeInfo(t).ships ? p.info : { ...p.info, brandType: p.info.brandType || 'NONE' },
                }
              : p
          )
        }
      />
    );
  }

  if (editing) {
    const nameSuggestions = suggestCategories(editing.name);
    const ptype = (editing.productType || 'PHYSICAL') as ProductType;
    const kind = typeInfo(ptype);
    const withVariants = kind.countsStock && editing.variants.length > 0;
    const onSale = Boolean(editing.id && editing.id === liveWith.current.id);
    const draft = draftOf(editing);
    const quality = listingQuality(draft, mainPicture);
    const missing = wanted ? listingProblems(draft, wanted === 'ACTIVE', mainPicture, keepsLivePicture(editing)) : [];
    const bad = new Set(missing.map((m) => m.field));
    // Where "what is missing" and "what makes it better" lead to, marked red while something is missing
    const field = (f: ListingField, cls = '') => ({ 'data-field': f, className: `${cls} rounded-xl transition-shadow scroll-mt-28 ${bad.has(f) ? 'ring-2 ring-rose-400 ring-offset-4 ring-offset-white' : ''}` });
    const hints = nameHints(editing.name);
    return (
      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_280px] xl:gap-4 xl:items-start">
      <div className={`${ui.card} p-4 sm:p-6 space-y-4 min-w-0`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setEditing(null)} className={ui.secondary}>
              ← Back
            </button>
            <div className="min-w-0">
              <h2 className="text-lg font-bold tracking-tight">{editing.id ? 'Edit listing' : 'New listing'}</h2>
              {editing.copiedFrom && <p className="text-xs text-soft line-clamp-2">Copy of “{editing.copiedFrom}”. Set its stock, then make it live.</p>}
            </div>
          </div>
          <span className={`${ui.chip} ${editing.adminHiddenReason ? chipTone.red : onSale ? chipTone.green : chipTone.grey}`}>
            {editing.adminHiddenReason ? 'Hidden by the store' : onSale ? '● Live in the store' : editing.id ? 'Draft, not in the store' : 'Not published yet'}
          </span>
        </div>
        {missing.length > 0 && <ListingProblems problems={missing} live={wanted === 'ACTIVE'} />}
        {refused && (
          <div role="alert" data-listing-refused>
            <Callout tone="danger" icon="⚠️">
              <strong className="block text-[13px]">The listing was not saved</strong>
              {refused} Your work is still here: change it and press the button again.
            </Callout>
          </div>
        )}
        <ListingQualityLine score={quality.score} items={quality.items} />
        {editing.adminHiddenReason && (
          <div className="px-3.5 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs">
            The store has hidden this product: <strong>{editing.adminHiddenReason}</strong>. You can still edit it; please contact the
            store to make it live again.
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ProductTypeChosen type={ptype} onChange={() => setEditing((p) => (p ? { ...p, productType: '' } : p))} />
          <FormSection n={1} title="Basic information" hint={kind.countsStock ? 'Name, price, stock, category and brand' : 'Name, price, category'} />
          <div {...field('name', 'sm:col-span-2')}>
            <label className={labelCls} htmlFor="listing-name">Listing name * <HelpDot id="seller.product.name" /></label>
            <input
              id="listing-name"
              className={inputCls}
              maxLength={190}
              value={editing.name}
              onChange={(e) => {
                const name = e.target.value;
                // The category follows the name until the seller picks one themselves; a half-typed word
                // ("tab" of "table") must not leave its category behind
                const follows = !editing.category || editing.category === guessed.current;
                const category = follows ? suggestCategories(name, 1)[0] || '' : editing.category;
                if (follows) guessed.current = category;
                setEditing((p) => (p ? { ...p, name, category } : p));
              }}
              placeholder="e.g. Wireless Bluetooth Earbuds with Charging Case, Black"
            />
            <span className="mt-1 flex items-start justify-between gap-3 text-2xs text-soft">
              <span className={hints.length ? 'text-amber-800' : ''}>{hints[0] || 'What it is + type + colour or size. Customers search with these words.'}</span>
              <span className={`tabular-nums shrink-0 ${editing.name.length > NAME_MAX ? 'text-amber-800 font-semibold' : ''}`}>
                {editing.name.length}/{NAME_MAX}
              </span>
            </span>
          </div>
          <div {...field('price')}>
            <label className={labelCls}>{priceLabelFor(ptype, editing.typeDetails)} * <HelpDot id="seller.product.price" /></label>
            <input className={inputCls} value={editing.price} onChange={set('price')} inputMode="decimal" />
          </div>
          <div>
            <label className={labelCls}>Old price (shown crossed out, optional) <HelpDot id="seller.product.price" /></label>
            <input className={inputCls} value={editing.compareAtPrice} onChange={set('compareAtPrice')} inputMode="decimal" />
          </div>
          <div {...field('stock')}>
            <label className={labelCls}>Stock * <HelpDot id="seller.product.stock" /></label>
            {!kind.countsStock ? (
              <div className={`${inputCls} bg-mist text-soft`}>No stock count needed (sells any number)</div>
            ) : withVariants ? (
              <div className={`${inputCls} bg-mist text-soft`}>
                {editing.variants.reduce((s, v) => s + Math.max(0, Math.floor(Number(v.stock) || 0)), 0)} (sum of the variants below)
              </div>
            ) : (
              <input className={inputCls} value={editing.stock} onChange={set('stock')} inputMode="numeric" />
            )}
          </div>
          <div {...field('category')}>
          <CategoryPicker
            value={editing.category}
            onChange={(category) => setEditing((p) => (p ? { ...p, category } : p))}
            storeCategories={categoryNames}
            suggestions={nameSuggestions}
          />
          </div>
          <div {...field('brand', 'sm:col-span-2 p-3.5 border border-line bg-page space-y-2')}>
            <span className={labelCls}>Brand * <HelpDot id="seller.product.brand" /></span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  ['BRANDED', 'Branded', 'Made by a known brand (e.g. Dolphin, Kemei, Samsung). Big brands and electronics need the purchase invoice.'],
                  ['NONE', 'No brand', 'Unbranded / generic item. Shown as "No brand"; the title may not use a brand’s name.'],
                ] as const
              ).map(([value, title, hint]) => (
                <label
                  key={value}
                  className={`p-3 rounded-xl border cursor-pointer flex gap-2.5 transition-colors ${
                    editing.info.brandType === value ? 'border-brand bg-brand/[0.06] ring-1 ring-brand/30' : 'border-line-2 bg-white hover:border-[#A8A59D]'
                  }`}
                >
                  <input
                    type="radio"
                    name="brandType"
                    checked={editing.info.brandType === value}
                    onChange={() => setEditing((p) => (p ? { ...p, info: { ...p.info, brandType: value } } : p))}
                    className="mt-0.5 accent-brand"
                  />
                  <span>
                    <span className="block text-[13px] font-bold text-ink">{title}</span>
                    <span className="block text-2xs text-soft">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {editing.info.brandType === 'BRANDED' && (
              <input className={inputCls} value={editing.brand} onChange={set('brand')} maxLength={75} placeholder="Brand name, e.g. Dolphin" />
            )}
            {editing.info.brandType === 'NONE' && famousBrandIn(`${editing.name} ${editing.shortDescription}`) && (
              <p className="text-2xs font-semibold text-rose-700">
                The title or short description mentions “{famousBrandIn(`${editing.name} ${editing.shortDescription}`)}”. Remove the brand’s name, or
                choose “Branded” and upload the purchase invoice.
              </p>
            )}
          </div>
          {ptype !== 'PHYSICAL' && (
            <>
              <FormSection n={1} title={`${kind.label} details`} hint="What only this kind of product needs" />
              <div {...field('details', 'sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4')}>
              <ProductTypeFields
                type={ptype}
                details={editing.typeDetails}
                onDetails={(typeDetails) => setEditing((p) => (p ? { ...p, typeDetails } : p))}
                delivery={editing.delivery}
                onDelivery={(delivery) => setEditing((p) => (p ? { ...p, delivery } : p))}
                price={editing.price}
                upload={uploadMedia}
                onError={showToast}
              />
              </div>
            </>
          )}
          <FormSection n={2} title="Photos & video" hint={kind.ships ? 'The first photo is the main one customers see' : 'A cover picture: book cover, app screen, sample of your work'} />
          <div {...field('pictures', 'sm:col-span-2 p-3.5 border border-line bg-page')}>
            <ProductMediaEditor
              needsWhite={kind.ships}
              keepsLive={keepsLivePicture(editing)}
              copyLink={async (url) => String((await api('/api/seller/media/from-link', { method: 'POST', body: JSON.stringify({ url }) })).url)}
              images={editing.images}
              videoUrl={editing.videoUrl}
              onChange={(m) => setEditing((p) => (p ? { ...p, ...m, primaryImage: m.images[0] || '' } : p))}
              upload={uploadMedia}
              onError={showToast}
              makeWhite={
                kind.ships && !isHelper && !isOff('seller.whiteBackground')
                  ? async (url) =>
                      String((await api('/api/seller/media/white-background', { method: 'POST', body: JSON.stringify({ url }) })).url)
                  : undefined
              }
            />
            {/* Shop Coach's video maker: an ad made from the saved pictures (needs the product saved once) */}
            {!editing.videoUrl && !isHelper && !isOff('seller.aiVideo') && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-2xs">
                {editing.id && editing.images.length ? (
                  <button type="button" onClick={() => setVideoFor(true)} className={ui.primary}>
                    {sign('✨ No video? Make one with AI')}
                  </button>
                ) : (
                  <span className="text-mute">No video? Add pictures and save once, then the AI can make a video from them.</span>
                )}
                <HelpDot id="seller.product.video" />
              </div>
            )}
            {videoFor && editing.id && (
              <VideoMakerModal
                product={{ id: editing.id, name: editing.name, brand: '' }}
                onClose={(added, url) => {
                  if (added && url) setEditing((p) => (p ? { ...p, videoUrl: url } : p));
                  setVideoFor(false);
                }}
              />
            )}
          </div>
          <FormSection n={3} title={kind.countsStock ? 'Variants & deals' : 'Deals'} hint={kind.countsStock ? 'Colours / sizes with their own stock, and a short-time deal price' : 'A short-time deal price'} />
          {editing.id && !isHelper && <FlashDealBox productId={editing.id} price={Number(editing.price) || 0} current={editing.flashPrice ? { price: editing.flashPrice, endsAt: editing.flashEndsAt } : null} />}
          {kind.countsStock && (
            <div {...field('variants', 'sm:col-span-2 grid')}>
            <VariantsEditor
              title={editing.variantTitle}
              rows={editing.variants}
              basePrice={editing.price}
              onChange={({ title, rows }) => setEditing((p) => (p ? { ...p, variantTitle: title, variants: rows } : p))}
            />
            </div>
          )}
          {!kind.countsStock && !editing.id && <p className="sm:col-span-2 text-2xs text-mute">A deal price can be set after the first save.</p>}
          {/* Only branded products need the proof; "No brand" hides it */}
          {editing.info.brandType === 'BRANDED' && (
          <div className="sm:col-span-2 p-3.5 rounded-xl border border-line bg-page space-y-2">
            <span className="text-xs font-bold text-ink block">
              Purchase invoice or brand approval (needed for branded electronics and well-known brands)
            </span>
            <p className="text-2xs text-soft">
              Only the store sees this file. Branded electronics and well-known brands without it are saved as drafts.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {editing.brandProofUrl ? (
                <>
                  <a href={editing.brandProofUrl} target="_blank" rel="noopener noreferrer" className={ui.link}>
                    View uploaded file
                  </a>
                  <button
                    type="button"
                    onClick={() => setEditing((p) => (p ? { ...p, brandProofUrl: '' } : p))}
                    className={`${ui.secondary} !py-1`}
                  >
                    Remove
                  </button>
                </>
              ) : (
                <label className={ui.secondary}>
                  <Upload className="w-3.5 h-3.5" /> Upload invoice (PDF or picture)
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      try {
                        const url = await uploadMedia(f);
                        setEditing((p) => (p ? { ...p, brandProofUrl: url } : p));
                        showToast('Invoice uploaded. Save the product to keep it.');
                      } catch (err: any) {
                        showToast(err.message);
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>
          )}
          <FormSection n={4} title="Description" hint="What it is, and its key features as bullet points" />
          {!isHelper && !isOff('seller.aiTexts') && (
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-violet-50/70 border border-violet-200">
            <span className="text-2xs text-violet-950">Let AI write the description and key features from the name and category. <HelpDot id="seller.product.ai" /></span>
            <button
              type="button"
              disabled={aiBusy}
              onClick={writeWithAi}
              className={`${ui.primary} !bg-gradient-to-r !from-violet-600 !to-sky-600`}
            >
              {aiBusy ? 'Writing...' : sign('✨ Write description with AI')}
            </button>
          </div>
          )}
          <div {...field('short', 'sm:col-span-2')}>
            <label className={labelCls}>Description <HelpDot id="seller.product.description" /></label>
            <textarea
              className={inputCls}
              rows={3}
              maxLength={480}
              value={editing.shortDescription}
              onChange={set('shortDescription')}
              placeholder="2-3 lines about the product: what it is and why it is good"
            />
            <span className="mt-0.5 block text-right text-2xs text-soft tabular-nums">{editing.shortDescription.length}/480</span>
          </div>
          <div {...field('features', 'sm:col-span-2')}>
            <label className={labelCls}>Key features (bullet points, one per line) <HelpDot id="seller.product.keyfeatures" /></label>
            <textarea
              className={inputCls}
              rows={5}
              value={editing.description}
              onChange={set('description')}
              placeholder={'Bluetooth 5.3, connects in 1 second\n30 hours battery with the case\nWater resistant (IPX5)\nIncluded: earbuds, case, USB-C cable'}
            />
            <span className="block mt-1 text-2xs text-soft">Each line is shown as a bullet point on the product page.</span>
          </div>
          <FormSection n={5} title={kind.ships ? 'Shipping & visibility' : 'Visibility'} hint={kind.ships ? 'Parcel weight for the delivery charge, and Live or Draft' : 'Live or Draft (no courier, no delivery charge)'} />
          {kind.ships && (
            <div {...field('weight')}>
              <label className={labelCls}>Weight (kg) <HelpDot id="seller.product.weight" /></label>
              <input className={inputCls} value={editing.weightKg} onChange={set('weightKg')} inputMode="decimal" />
              {(() => {
                const w = Number(editing.weightKg);
                if (!(w > 0)) return <span className="block mt-1 text-2xs font-semibold text-rose-700">Enter the packed weight of the product.</span>;
                if (w < 0.1) return <span className="block mt-1 text-2xs font-semibold text-rose-700">{w} kg is very low. Weigh the product with its box and packing.</span>;
                if (w > 30) return <span className="block mt-1 text-2xs font-semibold text-amber-800">{w} kg is very heavy. Check the number (kg, not grams).</span>;
                return null;
              })()}
              <span className="block mt-1 text-2xs text-soft">
                Write the real weight with the box. If the courier weighs the parcel heavier, its extra charge is taken from your balance.
              </span>
            </div>
          )}
          <div>
            <label className={labelCls}>Status <HelpDot id="seller.product.status" /></label>
            {onSale ? (
              <select className={inputCls} value={editing.status} onChange={set('status')} aria-label="Status">
                <option value="ACTIVE">Live (visible in the store)</option>
                <option value="DRAFT">Draft (hidden)</option>
              </select>
            ) : (
              <p className={`${inputCls} bg-mist text-soft`}>Not in the store yet. “Publish listing” puts it on sale; a draft stays hidden.</p>
            )}
          </div>
          <FormSection n={6} title="More details (optional)" hint="Specifications, how to use, care, manual" />
          <div {...field('specs', 'sm:col-span-2 grid')}>
          <ProductInfoEditor
            info={editing.info}
            dimensions={editing.dimensions}
            onChange={(info) => setEditing((p) => (p ? { ...p, info } : p))}
            onDimensions={(dimensions) => setEditing((p) => (p ? { ...p, dimensions } : p))}
            upload={uploadMedia}
            onError={showToast}
          />
          </div>
          {kind.ships && !isHelper && <FormSection n={7} title="Where you get it (private)" hint="Only you and the store team see this" />}
          {/* Private: customers never see where the product comes from (only for things that ship) */}
          {kind.ships && !isHelper && (
          <div className="sm:col-span-2 p-3 border border-violet-300 bg-violet-50/60 space-y-2 rounded-btn">
            <div>
              <div className="text-xs font-bold text-ink">Product source (only you and the store team see this) <HelpDot id="seller.product.source" /></div>
              <p className="text-2xs text-soft">
                Where you get this product. It is shown on every order of this product, so you know where to order it. Customers never see it.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[DIRECT_SOURCE, ...SOURCE_APPS].map((s) => {
                const on = normalizeSource(editing.supplierName) === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setEditing((p) => (p ? { ...p, supplierName: s } : p))}
                    className={`px-2.5 py-1.5 border text-xs font-semibold cursor-pointer rounded-btn ${
                      on ? 'border-violet-700 bg-violet-700 text-white' : 'border-line-2 bg-white hover:border-black'
                    }`}
                  >
                    {s === DIRECT_SOURCE ? 'Direct seller (own stock)' : s}
                  </button>
                );
              })}
              <input
                value={[DIRECT_SOURCE, ...SOURCE_APPS].includes(normalizeSource(editing.supplierName)) ? '' : editing.supplierName}
                onChange={set('supplierName')}
                placeholder="other app..."
                className="w-32 px-2 py-1.5 border border-line-2 bg-white text-xs focus:border-black focus:outline-none"
              />
            </div>
            {isDirectSource(editing.supplierName) ? (
              <div className="sm:w-1/3">
                <label className={labelCls} htmlFor="product-cost">Cost price per piece (optional)</label>
                <input id="product-cost" className={inputCls} value={editing.supplierCostPrice} onChange={set('supplierCostPrice')} inputMode="decimal" />
                <p className="mt-1 text-2xs text-soft">What one piece costs you. Your profit report uses it.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Product link on {normalizeSource(editing.supplierName)} (optional)</label>
                  <input className={inputCls} value={editing.supplierProductUrl} onChange={set('supplierProductUrl')} placeholder="https://..." />
                </div>
                <div>
                  <label className={labelCls}>Their price per piece (optional)</label>
                  <input className={inputCls} value={editing.supplierCostPrice} onChange={set('supplierCostPrice')} inputMode="decimal" />
                </div>
              </div>
            )}
          </div>
          )}
        </div>
        <div className="sticky bottom-[68px] lg:bottom-0 z-20 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 px-4 sm:px-6 py-3 bg-white/95 backdrop-blur border-t border-line flex items-center justify-between gap-2 rounded-b-[14px]">
          <span className="text-2xs text-mute hidden sm:block min-w-0">* = required. Unsaved work is kept on this device.</span>
          <div className="flex flex-wrap sm:flex-nowrap sm:shrink-0 justify-end gap-2 ml-auto">
            <button type="button" onClick={() => setEditing(null)} className={ui.secondary}>
              Cancel
            </button>
            {onSale ? (
              <button type="button" disabled={saving} onClick={() => save()} className={`${ui.primary} !px-6`}>
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            ) : (
              <>
                <button type="button" disabled={saving} onClick={() => save('DRAFT')} className={ui.secondary}>
                  Save as draft
                </button>
                <button type="button" disabled={saving} onClick={() => save('ACTIVE')} className={`${ui.primary} sm:!px-6`}>
                  {saving ? 'Saving...' : 'Publish listing'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="hidden xl:block sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto">
        <ListingSide
          score={quality.score}
          items={quality.items}
          name={editing.name}
          image={editing.images[0] || ''}
          price={Number(editing.price) || 0}
          oldPrice={Number(editing.compareAtPrice) || 0}
          commission={isHelper ? null : commission}
          cost={kind.ships && !isHelper ? Number(editing.supplierCostPrice) || 0 : 0}
        />
      </div>
      </div>
    );
  }

  const filterTabs: [ProductFilter, string][] = [
    ['ALL', 'All'],
    ['ACTIVE', 'Live'],
    ['DRAFT', 'Draft'],
    ['OUT', 'Out of stock'],
    ['IMPROVE', 'To improve'],
    ['ARCHIVED', 'Removed'],
  ];

  return (
    <div className="space-y-4">
      {/* ---------------- toolbar: count + actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] text-mute">
          {products ? (
            <>
              <strong className="text-ink">{counts.ALL}</strong> products
            </>
          ) : (
            'Loading products...'
          )}
          {refreshing && products ? ' · updating…' : ''}
        </span>
        <div className="flex flex-wrap gap-2">
          {/* Pictures on this website are stored already; only links to other websites are left to copy */}
          {products && !isHelper && products.some((p) => p.status !== 'ARCHIVED' && String(p.primaryImage || '').startsWith('http')) && (
            <button
              type="button"
              disabled={archiving}
              onClick={archiveImages}
              title="Copy product pictures into the store's storage so they stay even if the supplier deletes them"
              className={ui.secondary}
            >
              {archiving ? 'Saving images...' : 'Save images to store'}
            </button>
          )}
          {!isHelper && !addOff && (
          <button type="button" onClick={() => setBulkOpen(true)} className={ui.secondary}>
            <Upload className="w-4 h-4" /> CSV / Bulk listing <HelpDot id="seller.bulk" />
          </button>
          )}
          {!addOff && (
          <button type="button" onClick={() => startNew()} className={ui.primary}>
            <Plus className="w-4 h-4" /> New listing <HelpDot id="seller.product.new" />
          </button>
          )}
        </div>
      </div>

      {justSaved && (
        <Callout
          tone={justSaved.why ? 'warning' : 'success'}
          icon={justSaved.why ? '⚠️' : '✓'}
          action={
            <>
              {justSaved.why === 'PROOF' && (
                <button type="button" onClick={() => openEditor({ id: justSaved.id } as ListProduct)} className={ui.primary}>
                  <Upload className="w-3.5 h-3.5" /> Add the invoice
                </button>
              )}
              {justSaved.live && (
                <>
                  <a href={productShareUrl(justSaved.id)} target="_blank" rel="noopener noreferrer" className={ui.secondary}>
                    <ExternalLink className="w-3.5 h-3.5" /> View in the store
                  </a>
                  <ShareProductButton productId={justSaved.id} productName={justSaved.name} price={justSaved.price} className={ui.secondary} showToast={showToast} />
                </>
              )}
              {!addOff && (
                <button type="button" onClick={() => startNew()} className={ui.primary}>
                  <Plus className="w-3.5 h-3.5" /> Add another
                </button>
              )}
              <button type="button" onClick={() => setJustSaved(null)} className={ui.link}>
                Close
              </button>
            </>
          }
        >
          <strong className="block text-[13px]">
            {justSaved.why === 'PROOF'
              ? 'Saved as a draft: it needs an invoice to go live'
              : justSaved.why === 'HIDDEN'
              ? 'Saved, but the store keeps this listing hidden'
              : justSaved.live
              ? 'Your listing is live in the store'
              : 'Your draft is saved'}
          </strong>
          {justSaved.why === 'PROOF' && <span className="block">Branded items and electronics need a purchase invoice or the brand's approval. Upload it in the Brand part of the form, then press “Publish listing”.</span>}
          {justSaved.why === 'HIDDEN' && <span className="block">The reason is written at the top of the listing. Write to the store team under Messages to make it live again.</span>}
          <span className="line-clamp-1">{justSaved.name}</span>
        </Callout>
      )}
      <UnsavedListings
        list={unsaved.filter((u) => (u.id ? !editOff : !addOff))}
        onContinue={(u) => (u.id ? openEditor({ id: u.id } as ListProduct, false, u) : startNew(u.changes, u.key))}
        onDiscard={(u) => dropWork(u.key)}
      />

      {/* ---------------- search + filters */}
      {products && products.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by listing name, SKU or category" className={`${ui.field} w-full pl-9`} />
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value as ProductSort)} aria-label="Order of the list" className={`${ui.field} cursor-pointer`}>
            {SORTS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <SegTabs value={filter} onChange={setFilter} items={filterTabs.map(([id, label]) => ({ id, label, count: counts[id] }))} />
        </div>
      )}

      {products && products.length === 0 && (
        <div className={`${ui.card} p-10 text-center space-y-2`}>
          <Package className="w-9 h-9 mx-auto text-faint" />
          <p className="text-sm font-semibold">No products yet</p>
          <p className="text-xs text-mute">Add your first product, or upload many at once from a CSV file.</p>
          <div className={addOff ? 'hidden' : 'flex justify-center gap-2 pt-1'}>
            {!isHelper && (
            <button type="button" onClick={() => setBulkOpen(true)} className={ui.secondary}>
              <Upload className="w-4 h-4" /> CSV / Bulk listing
            </button>
            )}
            <button type="button" onClick={() => startNew()} className={ui.primary}>
              <Plus className="w-4 h-4" /> New listing
            </button>
          </div>
        </div>
      )}
      {products && products.length > 0 && filtered.length === 0 && (
        <div className={`${ui.card} p-8 text-center text-xs text-mute`}>No products match this search or filter.</div>
      )}

      {/* ---------------- product cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.slice(0, shown).map((p) => {
          const low = p.status === 'ACTIVE' && Number(p.stock) <= 5;
          return (
            <div
              key={p.id}
              className={`${ui.card} p-3 flex gap-3 text-xs [content-visibility:auto] [contain-intrinsic-size:auto_124px] hover:shadow-md transition-shadow`}
            >
              <div className="w-[88px] h-[88px] rounded-xl bg-mist shrink-0 overflow-hidden border border-line">
                <ListingThumb src={p.primaryImage} />
              </div>
              <div className="min-w-0 flex-1 flex flex-col">
                <div className="font-semibold text-[13px] leading-snug line-clamp-2">{p.name}</div>
                <ProductTypeBadge type={p.productType} className="mt-1" />
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-[14px] font-bold">{formatPKR(p.price)}</span>
                  {Number((p as any).compareAtPrice) > Number(p.price) && (
                    <span className="text-2xs text-mute line-through">{formatPKR(Number((p as any).compareAtPrice))}</span>
                  )}
                  {p.status !== 'ARCHIVED' && !editOff && quickFor !== p.id && (
                    <button type="button" onClick={() => setQuickFor(p.id)} aria-label={`Change price and stock of ${p.name}`} title="Change price and stock here" className="self-center p-1 rounded-md text-mute hover:text-brand hover:bg-mist cursor-pointer">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <span
                    className={`${ui.chip} ${
                      p.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-slate-50 text-slate-700 border-slate-300'
                    }`}
                  >
                    {p.status === 'ACTIVE' ? '● Live' : p.status === 'DRAFT' ? 'Draft' : 'Removed'}
                  </span>
                  <span
                    className={`${ui.chip} ${
                      Number(p.stock) <= 0
                        ? 'bg-rose-50 text-rose-800 border-rose-300'
                        : low
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-white text-ink-2 border-line-2'
                    }`}
                  >
                    {Number(p.stock) <= 0 ? 'Out of stock' : `Stock ${p.stock}`}
                  </span>
                  {p.adminHidden && (
                    <span className={`${ui.chip} bg-rose-50 text-rose-800 border-rose-300`} title={p.adminHiddenReason}>
                      Hidden by store
                    </span>
                  )}
                  {toImprove(p) && (
                    <span className={`${ui.chip} bg-white text-soft border-line-2`} title={`Listings with ${FEW_PICTURES} or more pictures tell customers more`}>
                      <Lightbulb className="w-3 h-3 text-gold-deep" /> {p.pictures} of {MAX_IMAGES} pictures
                    </span>
                  )}
                </div>
                {quickFor === p.id && (
                  <QuickEdit
                    product={p}
                    onClose={() => setQuickFor('')}
                    onSaved={(fresh) => {
                      setQuickFor('');
                      applyList((products || []).map((x) => (x.id === fresh.id ? { ...x, ...fresh } : x)));
                    }}
                  />
                )}
                <div className="mt-auto pt-2 flex flex-wrap items-center gap-1">
                  <button type="button" disabled={opening === p.id || editOff} title={editOff ? 'Switched off by the store for now' : undefined} onClick={() => openEditor(p)} className={`${ui.secondary} !px-2 !py-1.5`}>
                    {opening === p.id ? 'Opening...' : 'Edit'}
                  </button>
                  {p.status === 'ACTIVE' && !p.adminHidden && (
                    <ShareProductButton
                      productId={p.id}
                      productName={p.name}
                      price={p.price}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-brand/40 bg-brand-tint text-brand-2 text-xs font-semibold cursor-pointer hover:bg-brand-tint"
                      showToast={showToast}
                    />
                  )}
                  <button
                    type="button"
                    disabled={!!opening || addOff}
                    onClick={() => openEditor(p, true)}
                    aria-label={`Copy ${p.name}`}
                    title="Make a new listing from this one"
                    className={`${ui.secondary} !px-2 !py-1.5`}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {p.status !== 'ARCHIVED' && !isHelper && (
                    <button
                      type="button"
                      onClick={() => archive(p)}
                      aria-label={`Remove ${p.name}`}
                      title="Remove from the store"
                      className={`${ui.danger} !px-2 !py-1.5 ml-auto`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {filtered.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE_SIZE * 2)} className={`${ui.secondary} w-full`}>
          Show more ({filtered.length - shown} more)
        </button>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ bulk listing (CSV)

const BULK_CHUNK = 200;

const BulkUpload: React.FC<{ categoryNames: string[]; onClose: () => void; onDone: () => void }> = ({
  categoryNames,
  onClose,
  onDone,
}) => {
  const { showToast, settings } = useStore();
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<SellerCsvRow[]>([]);
  const [defaultCategory, setDefaultCategory] = useState('');
  const [asDraft, setAsDraft] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ created: number; updated: number; unchanged: number; errors: { row: number; error: string }[] } | null>(null);
  // Fingerprint of the chosen file: the server refuses a file that is already on the store
  const [fileHash, setFileHash] = useState('');
  const [sameFile, setSameFile] = useState('');

  // Rows without their own source (Oshi, YourMart, ...) take the one chosen here; it must be chosen
  // when the file has such rows, so no product is listed as own stock by mistake
  const [defaultSource, setDefaultSource] = useState('');
  const [otherSource, setOtherSource] = useState(false);
  const rowsWithoutSource = rows.filter((r) => !r.supplierName.trim()).length;
  // Rows without their own category take the one chosen here
  const prepared = useMemo(
    () =>
      rows.map((r) => {
        const category = r.category || defaultCategory.trim();
        const problem = r.problem === 'No category' && category.length >= 2 ? '' : r.problem;
        return { ...r, category, problem, status: asDraft ? ('DRAFT' as const) : r.status };
      }),
    [rows, defaultCategory, asDraft]
  );
  const ready = prepared.filter((r) => !r.problem);
  const skipped = prepared.length - ready.length;

  // Product photos chosen together with the file, matched to its lines by file name (see matchPhotos)
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoProgress, setPhotoProgress] = useState<{ done: number; total: number } | null>(null);
  // Photos the seller put on a line by hand (tap the picture box of that line), or that were placed
  // in order with "Put in order"; these come before the ones matched by file name
  const [manual, setManual] = useState<Map<number, File[]>>(new Map());
  const photoMatch = useMemo(() => {
    const m = matchPhotos(rows, photos);
    const handPicked = new Set<File>();
    manual.forEach((list) => list.forEach((f) => handPicked.add(f)));
    const byRow = new Map<number, File[]>();
    m.byRow.forEach((list, row) => byRow.set(row, list.filter((f) => !handPicked.has(f))));
    manual.forEach((list, row) => byRow.set(row, [...list, ...(byRow.get(row) || [])]));
    byRow.forEach((list, row) => !list.length && byRow.delete(row));
    return { byRow, unmatched: m.unmatched.filter((f) => !handPicked.has(f)) };
  }, [rows, photos, manual]);
  const pickForRow = (row: number, list: FileList | null) => {
    const picked = Array.from(list || []).filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (!picked.length) return;
    setResult(null);
    setManual((prev) => new Map(prev).set(row, picked));
  };
  // Photos whose names match nothing go, in name order, to the products without a photo, in the file's order
  const placeInOrder = () => {
    const free = [...photoMatch.unmatched].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const next = new Map(manual);
    for (const r of ready) {
      if (!free.length) break;
      if (!photoMatch.byRow.has(r.row)) next.set(r.row, [free.shift()!]);
    }
    setManual(next);
  };
  const thumbs = useMemo(() => {
    const m = new Map<number, string>();
    photoMatch.byRow.forEach((list, row) => m.set(row, URL.createObjectURL(list[0])));
    return m;
  }, [photoMatch]);
  useEffect(() => () => thumbs.forEach((u) => URL.revokeObjectURL(u)), [thumbs]);
  const rowsWithPhotos = ready.filter((r) => photoMatch.byRow.has(r.row)).length;
  // Main picture on white: only those products go live; the others are saved as drafts
  const [seenMain, setSeenMain] = useState<{ rows: SellerCsvRow[]; thumbs: Map<number, string>; white: Map<number, boolean> } | null>(null);
  // Until every first picture is looked at, nobody can say which products go live
  const checkingPictures = rows.length > 0 && (seenMain?.rows !== rows || seenMain?.thumbs !== thumbs);
  const whiteMain = seenMain?.white || new Map<number, boolean>();
  useEffect(() => {
    if (!rows.length) return;
    let alive = true;
    const next = new Map<number, boolean>();
    const show = () => {
      if (alive) setSeenMain({ rows, thumbs, white: new Map(next) });
    };
    // A website that does not answer holds nobody up: its pictures count as not checked
    const late = setTimeout(show, 30000);
    Promise.all(
      rows.map(async (r) => {
        const src = thumbs.get(r.row) || r.primaryImage;
        const c = src ? await checkPicture(src) : null;
        // a nearly white background of an own photo is made pure white when it is uploaded
        next.set(r.row, c?.whiteBackground === true || (thumbs.has(r.row) && c?.plain === 'light'));
      })
    ).then(() => {
      clearTimeout(late);
      show();
    });
    return () => {
      alive = false;
      clearTimeout(late);
    };
  }, [rows, thumbs]);
  const draftForPicture = ready.filter((r) => r.status === 'ACTIVE' && whiteMain.get(r.row) !== true).length;
  /** Why this product becomes a draft although the file says live ('' = it goes live, or was a draft anyway) */
  const draftWhy = (r: SellerCsvRow) =>
    r.problem || r.status !== 'ACTIVE' || checkingPictures || whiteMain.get(r.row) === true ? '' : thumbs.has(r.row) || r.primaryImage ? 'Draft: picture not on white' : 'Draft: no picture';
  const noPhotoCount = ready.filter((r) => !photoMatch.byRow.has(r.row) && !r.primaryImage).length;
  const addPhotos = (list: FileList | null) => {
    const all = Array.from(list || []);
    const picked = all.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    // iPhone HEIC and other kinds do not show in browsers
    if (picked.length < all.length) showToast(`${all.length - picked.length} files were skipped: use JPG, PNG or WEBP photos (iPhone: Settings → Camera → Formats → Most Compatible).`);
    if (!picked.length) return;
    setResult(null);
    setPhotos((prev) => [...prev.filter((p) => !picked.some((n) => n.name === p.name)), ...picked]);
  };

  const readFile = async (file: File) => {
    setResult(null);
    if (file.size > 15 * 1024 * 1024) {
      showToast('The file is larger than 15 MB. Please split it into smaller files.');
      return;
    }
    const text = await file.text();
    const parsed = parseSellerCsv(text, settings.usdToPkrRate);
    if (parsed.error) {
      showToast(parsed.error);
      setRows([]);
      return;
    }
    setSameFile('');
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.replace(/\r\n/g, '\n').trim()));
      setFileHash(Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(''));
    } catch {
      setFileHash('');
    }
    setFileName(file.name);
    setPhotos([]);
    setManual(new Map());
    setRows(parsed.rows);
    if (parsed.shopify) {
      const withChoices = parsed.rows.filter((r) => r.variants?.length).length;
      const pictures = parsed.rows.reduce((s, r) => s + (r.images?.length || (r.primaryImage ? 1 : 0)), 0);
      showToast(
        `Shopify file found: ${parsed.rows.length} product${parsed.rows.length === 1 ? '' : 's'}, ${pictures} picture${pictures === 1 ? '' : 's'}${withChoices ? `, ${withChoices} with colour / size choices` : ''}. Check the list, then upload.`
      );
    }
  };

  // Instructions the seller pastes into ChatGPT / Gemini / Claude with their product details
  const copyAiPrompt = async () => {
    const text = sellerCsvAiPrompt(Array.from(new Set(ALL_PRODUCT_CATEGORIES.map((c) => c.name))));
    try {
      await navigator.clipboard.writeText(text);
      showToast('AI prompt copied. Paste it in ChatGPT or Gemini, add your product details and photos below it, and send.');
    } catch {
      // Clipboard blocked: give it as a text file instead
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ai-prompt-for-csv.txt';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(['﻿' + SELLER_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'seller-products-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const upload = async () => {
    if (!ready.length) return;
    if (rowsWithoutSource > 0 && !defaultSource) return showToast('Choose where these products come from (Direct seller, Oshi, YourMart, ...) first.');
    const total = ready.length;
    const sum = { created: 0, updated: 0, unchanged: 0, errors: [] as { row: number; error: string }[] };
    let held = 0;
    // Photos first: each one is uploaded and its link goes on its product line
    const pictures = new Map<number, string[]>();
    // First photos that could not be made white after all: these products are saved as drafts
    const notWhite = new Set<number>();
    const toSend = ready.filter((r) => photoMatch.byRow.has(r.row));
    const photoTotal = toSend.reduce((s, r) => s + Math.min(MAX_IMAGES, photoMatch.byRow.get(r.row)!.length), 0);
    if (photoTotal) {
      let done = 0;
      setPhotoProgress({ done, total: photoTotal });
      try {
        for (const r of toSend) {
          const urls: string[] = [];
          for (const f of photoMatch.byRow.get(r.row)!.slice(0, MAX_IMAGES)) {
            if (urls.length) urls.push(await uploadMedia(await shrinkImage(f)));
            else {
              const main = await prepareMainPicture(f);
              if (!main.white && (await checkPicture(thumbs.get(r.row) || ''))?.whiteBackground !== true) notWhite.add(r.row);
              urls.push(await uploadMedia(main.blob));
            }
            setPhotoProgress({ done: ++done, total: photoTotal });
          }
          pictures.set(r.row, urls);
        }
      } catch (err: any) {
        showToast(`Photos could not be uploaded: ${err.message} Nothing was listed; try again.`);
        return;
      } finally {
        setPhotoProgress(null);
      }
    }
    // The same file with photos added counts as a new upload (it puts pictures on products that have none)
    let hashToSend = fileHash;
    if (photoTotal && fileHash) {
      try {
        const used = toSend.flatMap((r) => photoMatch.byRow.get(r.row)!.slice(0, MAX_IMAGES).map((p) => `${r.row}=${p.name}:${p.size}`));
        const sig = fileHash + '|' + used.sort().join('|');
        const dg = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sig));
        hashToSend = Array.from(new Uint8Array(dg), (b) => b.toString(16).padStart(2, '0')).join('');
      } catch {}
    }
    setProgress({ done: 0, total });
    try {
      for (let i = 0; i < total; i += BULK_CHUNK) {
        const chunk = ready.slice(i, i + BULK_CHUNK).map(({ problem, ...raw }) => {
          // not on white -> saved as a draft (the seller fixes the main picture, then makes it live)
          const r = raw.status === 'ACTIVE' && (whiteMain.get(raw.row) !== true || notWhite.has(raw.row)) ? { ...raw, status: 'DRAFT' as const } : raw;
          const urls = pictures.get(r.row);
          if (!urls?.length) return r;
          // A link already in the file stays the main picture, the chosen photos follow it
          const images = Array.from(new Set([...(r.images || [r.primaryImage]), ...urls].filter(Boolean))).slice(0, MAX_IMAGES);
          return { ...r, primaryImage: images[0], images };
        });
        const d = await api('/api/seller/products/bulk', {
          method: 'POST',
          body: JSON.stringify({
            products: chunk,
            fileHash: hashToSend,
            fileName,
            defaultSource,
            totalRows: total,
            chunk: i / BULK_CHUNK,
            lastChunk: i + BULK_CHUNK >= total,
          }),
        });
        sum.created += d.created || 0;
        sum.updated += d.updated || 0;
        sum.unchanged += d.unchanged || 0;
        held += d.heldForProof || 0;
        sum.errors.push(...(d.errors || []));
        setProgress({ done: Math.min(total, i + BULK_CHUNK), total });
      }
      setResult(sum);
      showToast(
        `${sum.created} new · ${sum.updated} prices updated · ${sum.unchanged} already listed, no change.` +
          (draftForPicture + notWhite.size ? ` Saved as drafts: ${draftForPicture + notWhite.size}. Put the main picture on a white background, then publish.` : '') +
          (held ? ` ${held} branded items were saved as drafts: open each one and upload its invoice to go live.` : '')
      );
    } catch (err: any) {
      // The same file was uploaded before: nothing was saved
      if (err.code === 'SAME_FILE') {
        setSameFile(err.message);
        return;
      }
      setResult(sum);
      showToast(err.message);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className={`${ui.card} p-4 sm:p-6 space-y-4 text-xs`}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} className={ui.secondary}>
            ← Back
          </button>
          <h2 className="text-lg font-bold tracking-tight">Bulk listing from CSV</h2>
          <HelpDot id="seller.bulk" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copyAiPrompt} className={ui.secondary} title="Instructions for ChatGPT / Gemini to make this file for you">
            <Bot className="w-3.5 h-3.5" /> Copy AI prompt
          </button>
          <button type="button" onClick={downloadTemplate} className={ui.secondary}>
            <Download className="w-3.5 h-3.5" /> Sample file
          </button>
        </div>
      </div>

      <HowItWorks title="How to make the file">
        <p>
          Make a product list in Excel or Google Sheets and save it as <strong>CSV</strong>. Export files from Daraz, Shopify or WooCommerce also work.
        </p>
        <p>
          <strong>Moving from Shopify?</strong> In Shopify open <strong>Products → Export → All products → CSV for Excel</strong> and choose that file
          here. All pictures, colour / size choices, prices, old prices, stock, brand and descriptions come over; categories are matched to this store's.
          Draft or archived Shopify products come as drafts.
        </p>
        <p>
          Required columns: <strong>name, price, category</strong>. Optional: sku, old_price, stock, image_url, short_description, description,
          weight_kg. Product source: <strong>source</strong> (Oshi, YourMart, HHC, Markaz, or empty for your own stock), source_link, source_price.
          Only you and the store team see the source.
        </p>
        <p>
          <strong>No double listings:</strong> the same file cannot be uploaded twice. A product already in your shop (same sku, name or source link) is
          not listed again: only its price is updated when it changed.
        </p>
        <p>
          <strong>Make it with AI:</strong> tap <strong>Copy AI prompt</strong>, paste it in ChatGPT or Gemini, add your product details (or WhatsApp
          catalogue text and photos) below it and send. Download the CSV it makes and choose it here.
        </p>
        <p>
          <strong>Photos:</strong> after choosing the file, tap <strong>Choose photos</strong> and pick all product photos at once. Name each photo like
          the product's sku (or 1.jpg, 2.jpg in the file's order); they are uploaded with the products. Products already in your shop without a picture
          get theirs too.
        </p>
      </HowItWorks>

      <label className="block p-8 rounded-2xl border-2 border-dashed border-line-2 bg-page text-center cursor-pointer transition-colors hover:border-brand hover:bg-emerald-50/40">
        <span className="w-12 h-12 mx-auto mb-2 rounded-2xl bg-white border border-line flex items-center justify-center">
          <Upload className="w-5 h-5 text-brand" />
        </span>
        <span className="block font-bold text-[13px] text-ink">{fileName ? fileName : 'Choose a CSV file'}</span>
        <span className="block text-2xs text-mute">{fileName ? 'Tap to choose another file' : 'From Excel, Google Sheets, Daraz or Shopify'}</span>
        <input
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) readFile(f);
            e.target.value = '';
          }}
        />
      </label>

      {rows.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Category for products that have none</label>
              <input
                className={inputCls}
                value={defaultCategory}
                onChange={(e) => setDefaultCategory(e.target.value)}
                list="seller-bulk-categories"
                placeholder="Choose or type"
              />
              <datalist id="seller-bulk-categories">
                {categoryNames.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <label className="flex items-center gap-2 font-semibold text-ink sm:pt-6">
              <input type="checkbox" checked={asDraft} onChange={(e) => setAsDraft(e.target.checked)} className="w-4 h-4 accent-brand" />
              Save all as Draft (I will review them and make them live later)
            </label>
            {rowsWithoutSource > 0 && (
              <div className={`sm:col-span-2 p-3.5 rounded-xl border-2 ${defaultSource ? 'border-violet-300 bg-violet-50/60' : 'border-amber-400 bg-amber-50'}`}>
                <label className={labelCls}>
                  Where do these products come from? ({rowsWithoutSource} of {rows.length} products have no source in the file) *
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[DIRECT_SOURCE, ...SOURCE_APPS].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setOtherSource(false);
                        setDefaultSource(s);
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        !otherSource && defaultSource === s ? 'border-violet-700 bg-violet-700 text-white' : 'border-line-2 bg-white hover:border-violet-400'
                      }`}
                    >
                      {s === DIRECT_SOURCE ? 'Direct seller (own stock)' : s}
                    </button>
                  ))}
                  {/* Any other supplier / app: the seller types its name */}
                  <button
                    type="button"
                    onClick={() => {
                      setOtherSource(true);
                      setDefaultSource('');
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      otherSource ? 'border-violet-700 bg-violet-700 text-white' : 'border-line-2 bg-white hover:border-violet-400'
                    }`}
                  >
                    Other…
                  </button>
                </div>
                {otherSource && (
                  <input
                    autoFocus
                    className={`${inputCls} mt-2`}
                    value={defaultSource}
                    maxLength={80}
                    onChange={(e) => setDefaultSource(e.target.value.replace(/^\s+/, ''))}
                    placeholder="Type the source name, e.g. BA Elegant"
                  />
                )}
                <p className="mt-1.5 text-2xs text-soft">
                  Used for the new products listed from this file. Lines with their own source keep it, and products already in your shop keep
                  theirs. Only you and the store team see the source.
                </p>
              </div>
            )}
          </div>

          <div className={`p-3.5 rounded-xl border-2 ${photos.length ? 'border-emerald-300 bg-emerald-50/50' : 'border-dashed border-line-2 bg-page'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-[13px] text-ink">Product photos (optional)</p>
                <p className="text-2xs text-soft">
                  Name each photo like its product's <strong>sku</strong> (BKH-01.jpg), or <strong>1.jpg, 2.jpg</strong> in the file's order. More
                  photos of one product: BKH-01-2.jpg, BKH-01-3.jpg.
                </p>
              </div>
              <label className={`${ui.secondary} cursor-pointer`}>
                <Camera className="w-3.5 h-3.5" /> {photos.length ? 'Add more photos' : 'Choose photos'}
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    addPhotos(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {(photos.length > 0 || manual.size > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className={`${ui.chip} ${chipTone.green}`}>
                  {symbol('📷', 'w-3 h-3')} {rowsWithPhotos} of {ready.length} products have a photo
                </span>
                {photoMatch.unmatched.length > 0 && (
                  <>
                    <span className={`${ui.chip} ${chipTone.red}`} title={photoMatch.unmatched.map((p) => p.name).join(', ')}>
                      {photoMatch.unmatched.length} photos not matched: {photoMatch.unmatched.slice(0, 3).map((p) => p.name).join(', ')}
                      {photoMatch.unmatched.length > 3 ? '…' : ''}
                    </span>
                    {rowsWithPhotos < ready.length && (
                      <button type="button" onClick={placeInOrder} className={`${ui.primary} !py-1 !px-2.5 !text-2xs`}>
                        Put them in order (1st photo → 1st product)
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPhotos([]);
                    setManual(new Map());
                  }}
                  className="text-2xs font-semibold text-soft underline cursor-pointer"
                >
                  Remove photos
                </button>
              </div>
            )}
            <p className="mt-2 text-2xs text-soft">
              Names don't match? Tap the <strong>camera</strong> box of a product in the table below and choose its photos there.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className={`${ui.chip} ${chipTone.green} !text-xs !px-3 !py-1`}>✓ {ready.length} product{ready.length === 1 ? '' : 's'} ready</span>
            {checkingPictures && <span className={`${ui.chip} ${chipTone.grey} !text-xs !px-3 !py-1`}>Checking the pictures...</span>}
            {!checkingPictures && draftForPicture > 0 && (
              <span className={`${ui.chip} ${chipTone.amber} !text-xs !px-3 !py-1`} title="Live products need the main picture on a pure white background">
                {draftForPicture} will be saved as Draft: main picture not on a white background
              </span>
            )}
            {skipped > 0 && <span className={`${ui.chip} ${chipTone.red} !text-xs !px-3 !py-1`}>{skipped} will be skipped (reason in the table)</span>}
          </div>

          <div className="max-h-80 overflow-auto rounded-xl border border-line">
            <table className="w-full text-left">
              <thead className="bg-mist sticky top-0 text-2xs text-mute">
                <tr>
                  <th className="p-2 font-bold">Line</th>
                  <th className="p-2 font-bold">Image</th>
                  <th className="p-2 font-bold">Name</th>
                  <th className="p-2 font-bold">Price</th>
                  <th className="p-2 font-bold">Stock</th>
                  <th className="p-2 font-bold">Category</th>
                  <th className="p-2 font-bold">Check</th>
                </tr>
              </thead>
              <tbody>
                {prepared.slice(0, 300).map((r) => (
                  <tr key={r.row} className={`border-t border-line ${r.problem ? 'bg-rose-50' : ''}`}>
                    <td className="p-2 font-mono">{r.row}</td>
                    <td className="p-2">
                      {/* Tap to choose this product's photos (replaces the ones matched by name) */}
                      <label className="relative inline-block cursor-pointer" title="Choose this product's photos">
                        {thumbs.get(r.row) || r.primaryImage ? (
                          <img src={thumbs.get(r.row) || r.primaryImage} alt="" className="w-9 h-9 rounded-md object-cover" loading="lazy" decoding="async" />
                        ) : (
                          <span className="w-9 h-9 rounded-md border-2 border-dashed border-amber-400 bg-amber-50 flex items-center justify-center text-amber-800">{symbol('📷', 'w-4 h-4')}</span>
                        )}
                        {(photoMatch.byRow.get(r.row)?.length || r.images?.length || 0) > 1 && (
                          <span className="absolute -top-1 -right-1 px-1 rounded bg-ink text-white text-3xs font-bold">
                            {photoMatch.byRow.get(r.row)?.length || r.images!.length}
                          </span>
                        )}
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            pickForRow(r.row, e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </td>
                    <td className="p-2 max-w-[220px]">
                      <span className="block truncate">{r.name || '—'}</span>
                      {r.variants?.length ? (
                        <span className="block truncate text-3xs text-soft" title={r.variants.map((v) => v.name).join(', ')}>
                          {r.variants.length} choices: {r.variants.slice(0, 4).map((v) => v.name).join(', ')}
                          {r.variants.length > 4 ? '…' : ''}
                        </span>
                      ) : null}
                    </td>
                    <td className="p-2 font-mono">{r.price ? formatPKR(r.price) : '—'}</td>
                    <td className="p-2 font-mono">{r.stock}</td>
                    <td className="p-2">{r.category || '—'}</td>
                    <td className={`p-2 font-semibold ${r.problem ? 'text-rose-800' : draftWhy(r) ? 'text-amber-900' : 'text-emerald-800'}`}>{r.problem || draftWhy(r) || 'OK'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {prepared.length > 300 && <p className="p-2 text-soft">…and {prepared.length - 300} more products (all will be uploaded)</p>}
          </div>

          <button
            type="button"
            disabled={!ready.length || checkingPictures || !!progress || !!photoProgress}
            onClick={upload}
            className={`${ui.primary} w-full !py-2.5 !text-[13px]`}
          >
            {photoProgress
              ? `Uploading photos... ${photoProgress.done} / ${photoProgress.total}`
              : progress
              ? `Uploading... ${progress.done} / ${progress.total}`
              : checkingPictures
              ? 'Checking the pictures...'
              : `Upload ${ready.length} product${ready.length === 1 ? '' : 's'}${
                  noPhotoCount ? ` (${noPhotoCount} without a photo)` : rowsWithPhotos ? ' with photos' : ''
                }`}
          </button>
        </>
      )}

      {sameFile && (
        <Callout tone="warning" icon="⚠️">
          <strong>{sameFile}</strong>
        </Callout>
      )}

      {result && (
        <Callout
          tone="success"
          icon="✓"
          action={
            <button type="button" onClick={onDone} className={ui.primary}>
              View products
            </button>
          }
        >
          <p>
            <strong>{result.created}</strong> new products listed · <strong>{result.updated}</strong> price updated · <strong>{result.unchanged}</strong> already
            in your shop (not listed again)
          </p>
          {result.errors.length > 0 && (
            <p className="text-rose-800 mt-1">
              {result.errors.length} lines were not saved: {result.errors.slice(0, 5).map((e) => `line ${e.row} (${e.error})`).join(', ')}
            </p>
          )}
        </Callout>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ messages & notices

const THREAD_CATEGORY_LABELS: Record<string, string> = {
  ORDER: 'Order problem',
  PAYOUT: 'Payout / payment',
  PRODUCT: 'Product / listing',
  ACCOUNT: 'Account',
  OTHER: 'Other',
};
const threadStatusLabel: Record<string, string> = { OPEN: 'Waiting for store', ANSWERED: 'Store replied', CLOSED: 'Closed' };
// Coloured bar on the left of a notice: blue info, amber warning, red urgent
const noticeTone: Record<string, string> = {
  INFO: 'border-l-sky-400!',
  WARNING: 'border-l-amber-400!',
  URGENT: 'border-l-rose-500! bg-rose-50/40',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// Who sent a notice: customers, the store team (admin + the store's automatic rules) or the AI coach
const NOTICE_FROM: Record<NoticeSource, string> = {
  CUSTOMER: 'From a customer',
  ADMIN: 'From the store team',
  STORE: 'Store rules (automatic)',
  COACH: 'AI Shop Coach (advice)',
};
type InboxBox = 'CUSTOMER' | 'STORE' | 'COACH';
const boxOf = (n: StoreNotice): InboxBox => (n.source === 'CUSTOMER' ? 'CUSTOMER' : n.source === 'COACH' ? 'COACH' : 'STORE');

const MessagesTab: React.FC<{
  inbox: SellerInbox | null;
  reload: () => Promise<void>;
  onTab: (tab: string) => void;
  // From Help: open the store box (and a new message to the store team)
  openStore?: { key: number; compose: boolean } | null;
}> = ({ inbox, reload, onTab, openStore }) => {
  const { showToast } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [box, setBox] = useState<InboxBox | null>(null);
  useEffect(() => {
    if (!openStore) return;
    setBox('STORE');
    setOpenId(null);
    setComposing(openStore.compose);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [openStore?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // "New" marks stay for this visit even after the notices are marked read
  const [seenBefore, setSeenBefore] = useState<string | null>(null);

  useEffect(() => {
    if (inbox && seenBefore === null) setSeenBefore(inbox.noticesReadAt || '');
  }, [inbox, seenBefore]);

  // Opening this tab counts as reading the notices
  useEffect(() => {
    if (!inbox || inbox.unread.notices + (inbox.unread.coach || 0) === 0) return;
    api('/api/seller/notices/read', { method: 'POST' })
      .then(() => reload())
      .catch(() => {});
  }, [inbox?.unread.notices, inbox?.unread.coach]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!inbox) return <Loading text="Loading messages..." />;

  const readAt = seenBefore ?? inbox.noticesReadAt;
  const isNew = (n: StoreNotice) => String(n.createdAt) > readAt;
  const inBox = (b: InboxBox) => inbox.notices.filter((n) => boxOf(n) === b);
  const newIn = (b: InboxBox) => inBox(b).filter(isNew).length + (b === 'STORE' ? inbox.unread.threads : 0);
  // Open the box that has something new: customers first, then the store, then the coach
  const shown: InboxBox = box || (['CUSTOMER', 'STORE', 'COACH'] as InboxBox[]).find((b) => newIn(b) > 0) || 'CUSTOMER';
  const boxes: { id: InboxBox; label: string; icon: string; hint: string }[] = [
    { id: 'CUSTOMER', label: 'Customers', icon: '🛍️', hint: 'Returns and complaints from your buyers. Act on these first.' },
    { id: 'STORE', label: 'Store / Admin', icon: '🏪', hint: 'Notices from the store team, store rules, and your conversations with the store.' },
    { id: 'COACH', label: 'AI Coach', icon: '🤖', hint: 'Tips from the AI Shop Coach. They are advice, not orders: use them to sell more.' },
  ];

  const noticeList = (list: StoreNotice[], icon: string, empty: string) =>
    list.length === 0 ? (
      <Panel>
        <Empty icon={icon} title={empty} />
      </Panel>
    ) : (
      list.slice(0, 20).map((n) => (
        <article key={n.id} className={`${ui.card} border-l-4 ${noticeTone[n.level] || noticeTone.INFO} p-4`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={ui.label}>{NOTICE_FROM[n.source || 'STORE']}</span>
            {n.level === 'URGENT' && <span className={`${ui.chip} ${chipTone.red}`}>Urgent</span>}
            {isNew(n) && <span className={`${ui.chip} ${chipTone.green}`}>New</span>}
            <span className="ml-auto text-2xs text-mute">{when(n.createdAt)}</span>
          </div>
          <h3 className="mt-1 text-[13.5px] font-bold text-ink">{n.title}</h3>
          <p className="mt-1 text-xs text-ink-2 whitespace-pre-line leading-relaxed">{n.body}</p>
        </article>
      ))
    );
  const linkCard = (icon: string, title: string, text: string, go: () => void) => (
    <button type="button" onClick={go} className={`${ui.card} w-full p-4 text-left flex items-center gap-3 cursor-pointer transition-shadow hover:shadow-md`}>
      <span className="w-10 h-10 rounded-xl bg-mist text-mute flex items-center justify-center text-lg shrink-0">{symbol(icon)}</span>
      <span className="flex-1 min-w-0">
        <strong className="block text-[13px]">{title}</strong>
        <span className="block text-xs text-mute">{text}</span>
      </span>
      <span className="text-mute text-lg">›</span>
    </button>
  );

  if (composing) {
    return (
      <NewThreadForm
        onCancel={() => setComposing(false)}
        onSent={async (id) => {
          setComposing(false);
          await reload();
          setOpenId(id);
          showToast('Message sent to the store.');
        }}
      />
    );
  }
  if (openId) {
    return <ThreadView id={openId} onBack={() => setOpenId(null)} onChanged={reload} />;
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="space-y-1.5">
        <SegTabs
          value={shown}
          onChange={setBox}
          items={boxes.map((b) => ({ id: b.id, label: b.label, icon: b.icon, count: newIn(b.id) || undefined }))}
        />
        <p className="text-xs text-mute">{boxes.find((b) => b.id === shown)!.hint}</p>
      </div>

      {shown === 'CUSTOMER' && (
        <section className="space-y-3">
          {noticeList(inBox('CUSTOMER'), '🛍️', 'No returns or complaints from customers')}
          {linkCard('❓', 'Customer questions about your products', 'They are in the Questions tab. Tap to open and reply.', () => onTab('QUESTIONS'))}
        </section>
      )}

      {shown === 'COACH' && (
        <section className="space-y-3">
          {noticeList(inBox('COACH'), '🤖', 'No tips from the AI coach yet')}
          {linkCard('📊', 'See the full Shop Coach report', 'On the Dashboard, with a fix button next to each problem.', () => onTab('DASHBOARD'))}
        </section>
      )}

      {shown === 'STORE' && (
        <>
          <Panel
            title="Messages from the store team"
            subtitle="The store team writes to you here; you can answer in the same conversation"
            flush
            actions={
              <>
                <button type="button" onClick={reload} className={ui.secondary} aria-label="Refresh">
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </>
            }
          >
            {inbox.threads.length === 0 ? (
              <Empty icon="💬" title="No messages from the store team yet" text="Need help? Tap the green Help button at the top: AI Assistant or WhatsApp seller support." />
            ) : (
              <ul className="divide-y divide-line">
                {inbox.threads.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(t.id)}
                      className={`w-full px-4 sm:px-5 py-3 text-left flex items-center gap-3 cursor-pointer hover:bg-page ${t.unreadForSeller ? 'bg-emerald-50/50' : ''}`}
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${t.unreadForSeller ? 'bg-emerald-600' : 'bg-transparent'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <strong className="text-[13px] truncate">{t.subject}</strong>
                          <span
                            className={`${ui.chip} shrink-0 ${
                              t.status === 'ANSWERED' ? chipTone.green : t.status === 'CLOSED' ? chipTone.grey : chipTone.amber
                            }`}
                          >
                            {threadStatusLabel[t.status] || t.status}
                          </span>
                        </span>
                        <span className="block text-xs text-mute truncate">
                          {t.lastFrom === 'ADMIN' ? 'Store: ' : 'You: '}
                          {t.lastMessagePreview}
                        </span>
                      </span>
                      <span className="text-right text-2xs text-mute shrink-0 hidden sm:block">
                        {THREAD_CATEGORY_LABELS[t.category] || t.category}
                        <br />
                        {when(t.lastMessageAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <section className="space-y-3">
            <h2 className={ui.label}>Notices from the store</h2>
            {noticeList(inBox('STORE'), '📋', 'No notices from the store yet')}
          </section>
        </>
      )}
    </div>
  );
};

const NewThreadForm: React.FC<{ onCancel: () => void; onSent: (id: string) => void }> = ({ onCancel, onSent }) => {
  const { showToast } = useStore();
  const [form, setForm] = useState({ category: 'ORDER', orderNumber: '', subject: '', text: '' });
  const [sending, setSending] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSending(true);
        try {
          const { thread } = await api('/api/seller/threads', { method: 'POST', body: JSON.stringify(form) });
          onSent(thread.id);
        } catch (err: any) {
          showToast(err.message);
        } finally {
          setSending(false);
        }
      }}
    >
     <Panel
       title="New message to the store"
       help={<HelpDot id="seller.messages.new" />}
       subtitle="The store team usually replies within a day"
       actions={
         <button type="button" onClick={onCancel} className={ui.secondary}>
           ← Back
         </button>
       }
     >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label className={labelCls}>What is it about?</label>
        <select className={inputCls} value={form.category} onChange={set('category')}>
          {Object.entries(THREAD_CATEGORY_LABELS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls}>Order number (if it is about an order)</label>
        <input className={inputCls} value={form.orderNumber} onChange={set('orderNumber')} placeholder="e.g. ORD-123456" />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>Subject *</label>
        <input className={inputCls} value={form.subject} onChange={set('subject')} placeholder="e.g. Payout not received" required />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>Your message *</label>
        <textarea className={inputCls} rows={6} value={form.text} onChange={set('text')} placeholder="Explain the problem in detail." required />
      </div>
      <div className="sm:col-span-2 flex gap-2">
        <button type="submit" disabled={sending} className={ui.primary}>
          {sending ? 'Sending...' : 'Send to store'}
        </button>
        <button type="button" onClick={onCancel} className={ui.secondary}>
          Cancel
        </button>
      </div>
      </div>
     </Panel>
    </form>
  );
};

const ThreadView: React.FC<{ id: string; onBack: () => void; onChanged: () => Promise<void> }> = ({ id, onBack, onChanged }) => {
  const { showToast } = useStore();
  const [thread, setThread] = useState<SellerThread | null>(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api(`/api/seller/threads/${encodeURIComponent(id)}`)
      .then((d) => {
        setThread(d.thread);
        onChanged();
      })
      .catch((err) => showToast(err.message));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    if (!reply.trim()) return;
    setSending(true);
    try {
      const d = await api(`/api/seller/threads/${encodeURIComponent(id)}/reply`, {
        method: 'POST',
        body: JSON.stringify({ text: reply.trim() }),
      });
      setThread(d.thread);
      setReply('');
      onChanged();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Panel
      title={thread?.subject || 'Loading...'}
      subtitle={
        thread
          ? `${THREAD_CATEGORY_LABELS[thread.category] || thread.category}${thread.orderNumber ? ` · Order ${thread.orderNumber}` : ''} · ${threadStatusLabel[thread.status] || thread.status}`
          : undefined
      }
      actions={
        <button type="button" onClick={onBack} className={ui.secondary}>
          ← Back
        </button>
      }
      flush
    >
      <div className="p-4 space-y-2.5 max-h-[55vh] overflow-y-auto bg-mist text-xs">
        {!thread && <Loading rows={2} />}
        {(thread?.messages || []).map((m) => (
          <div key={m.id} className={`flex ${m.from === 'SELLER' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl whitespace-pre-line ${
                m.from === 'SELLER' ? 'bg-brand text-white rounded-br-sm' : 'bg-white border border-line rounded-bl-sm'
              }`}
            >
              <div className={`text-3xs font-bold mb-0.5 ${m.from === 'SELLER' ? 'text-white/75' : 'text-emerald-800'}`}>
                {m.from === 'SELLER' ? 'You' : 'Store team'} · {when(m.at)}
              </div>
              {m.text}
            </div>
          </div>
        ))}
      </div>
      {thread && (
        <div className="p-4 space-y-2 border-t border-line">
          {thread.status === 'CLOSED' && <Callout tone="neutral">The store closed this conversation. Writing again will reopen it.</Callout>}
          <textarea className={inputCls} rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply..." />
          <div className="flex justify-end">
            <button type="button" disabled={sending || !reply.trim()} onClick={send} className={ui.primary}>
              {sending ? 'Sending...' : 'Send reply'}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
};

// ------------------------------------------------------------------ earnings

const EarningsTab: React.FC = () => {
  const { showToast } = useStore();
  const [data, setData] = useState(memo.earnings || null);
  useEffect(() => {
    api('/api/seller/earnings')
      .then((d) => {
        memo.earnings = d;
        setData(d);
      })
      .catch((err) => showToast(err.message));
  }, [showToast]);
  if (!data) return <Loading text="Loading your earnings..." />;
  const s = data.summary;
  const escrow = data.escrowDays ?? 7;
  // The money flow, left to right: not delivered → return period → ready → paid
  const flow = [
    { label: 'Upcoming', value: s.pending, hint: 'Orders not delivered yet', icon: Truck, tone: 'bg-sky-100 text-sky-800' },
    { label: 'On hold', value: s.onHold ?? 0, hint: `${escrow}-day return period`, icon: RotateCcw, tone: 'bg-amber-100 text-amber-800' },
    { label: 'Ready for payout', value: s.available, hint: 'The store sends this to your bank', icon: Wallet, tone: 'bg-emerald-100 text-emerald-800', strong: true },
    { label: 'Paid out', value: s.paid, hint: 'Already in your account', icon: Store, tone: 'bg-violet-100 text-violet-800' },
  ];
  const extra: [string, number, string, string?][] = [
    [`Store commission (${data.commissionPercent}%)`, -Number(s.commission), 'On every sale'],
    ...(Number(s.returnCharges) > 0 ? ([['Return charges', -Number(s.returnCharges), 'Taken off your next payout', 'text-rose-700']] as [string, number, string, string][]) : []),
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {flow.map((f) => (
          <Stat
            key={f.label}
            label={f.label}
            value={formatPKR(Number(f.value))}
            hint={f.hint}
            icon={f.icon}
            tone={f.tone}
            valueClass={f.strong ? 'text-emerald-700' : ''}
          />
        ))}
      </div>

      <SellerProfitPanel api={api} showToast={showToast} />

      <Panel title="Taken off so far" subtitle="All your orders, also those on the way" flush>
        <ul className="divide-y divide-line text-xs">
          {extra.map(([label, value, hint, cls]) => (
            <li key={label} className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold">{label}</div>
                <div className="text-2xs text-mute">{hint}</div>
              </div>
              <span className={`font-bold tabular-nums ${cls || ''}`}>
                {value < 0 ? '− ' : ''}
                {formatPKR(Math.abs(value))}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <SellerWalletPanel api={api} showToast={showToast} />

      <HowItWorks title="How payouts work">
        <p>With “Book &amp; ship” the store's courier collects the customer's Cash on Delivery payment.</p>
        <p>
          Once an order is delivered, your earning (amount − commission; the delivery charge is the store's when its courier carries the parcel) is held for the customer's{' '}
          {escrow}-day return period ({escrow * 2} days for prepaid orders sent with your own courier), then moves to
          “Ready for payout” and the store transfers it to your bank account.
        </p>
        <p>Return shipping for returns that were your fault is taken off the payout.</p>
      </HowItWorks>

      {Array.isArray(data.charges) && data.charges.length > 0 && (
        <Panel title="Return charges (unpaid)" subtitle="Taken off your next payout" flush>
          <ul className="divide-y divide-line text-xs">
            {data.charges.map((c: any) => (
              <li key={c.id} className="px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold">{c.orderNumber}</span>
                <span className="flex-1 text-mute truncate">{c.reason}</span>
                <span className="font-bold tabular-nums text-rose-700">− {formatPKR(c.amount)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Payout history" help={<HelpDot id="seller.earnings.payouts" />} flush>
        {data.payouts.length === 0 ? (
          <Empty icon="💸" title="No payouts yet" text="Your first payout comes after your first delivered order clears the return period." />
        ) : (
          <ul className="divide-y divide-line text-xs">
            {data.payouts.map((p) => (
              <li key={p.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">{new Date(p.paidAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                  <div className="text-2xs text-mute">
                    {p.orderIds.length} order{p.orderIds.length === 1 ? '' : 's'} · Ref {p.reference}
                  </div>
                </div>
                <span className="text-[14px] font-bold tabular-nums text-emerald-700">{formatPKR(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};

// ------------------------------------------------------------------ profile

// Shop photo: shrinkToSquareJpeg (src/services/imageShrink.ts, shared with the customer's profile photo)

// Crops a chosen photo to a 3:1 banner (1500 x 500) and shrinks it to a JPEG for the shop's cover
async function shrinkToCoverJpeg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('This picture could not be opened. Please choose a JPG or PNG.'));
      el.src = url;
    });
    const W = 1500;
    const H = 500;
    const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const sw = W / scale;
    const sh = H / scale;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, W, H);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not prepare the picture.'))), 'image/jpeg', 0.82)
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Change the shop name (own save button: it is checked more strictly and renames every product)
const ShopNameEditor: React.FC<{ seller: SellerShop; onSaved: () => void }> = ({ seller, onSaved }) => {
  const { showToast } = useStore();
  const [name, setName] = useState(seller.shopName || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => setName(seller.shopName || ''), [seller.shopName]);
  const last = Date.parse((seller as any).shopNameChangedAt || '');
  const nextAllowed = !isNaN(last) ? last + 30 * 86400_000 : 0;
  const locked = nextAllowed > Date.now();
  const changed = name.replace(/\s+/g, ' ').trim() !== (seller.shopName || '');
  const submit = async () => {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!window.confirm(`Change your shop name to "${clean}"?\n\nAll your products will show the new name. You can change it again after 30 days.`)) return;
    setBusy(true);
    try {
      const r = await api('/api/seller/profile', { method: 'PUT', body: JSON.stringify({ shopName: clean }) });
      showToast(`Shop name changed to "${r.shopName || clean}"${r.productsRenamed ? ` on ${r.productsRenamed} product${r.productsRenamed === 1 ? '' : 's'}` : ''}.`);
      onSaved();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <label className={labelCls}>
        Shop name <HelpDot id="seller.shopName" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${inputCls} flex-1 min-w-[200px]`}
          value={name}
          maxLength={50}
          disabled={locked || busy}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Ali Electronics"
        />
        <button type="button" disabled={locked || busy || !changed || name.trim().length < 3} onClick={submit} className={ui.primary}>
          {busy ? 'Changing...' : 'Change name'}
        </button>
      </div>
      <p className="text-2xs text-mute">
        {locked
          ? `You changed the name recently. You can change it again on ${new Date(nextAllowed).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`
          : '3–50 characters, your own name (no brand names like Samsung), not used by another shop. Can be changed once in 30 days; all your products show the new name.'}
      </p>
    </div>
  );
};

const ProfileTab: React.FC<{ seller: SellerShop; privateData: SellerPrivate; onSaved: () => void; commissionPercent: number; followers: number }> = ({
  seller,
  privateData,
  onSaved,
  commissionPercent,
  followers,
}) => {
  const { showToast, firebaseUser } = useStore();
  const [photoBusy, setPhotoBusy] = useState(false);
  const photo = seller.logoUrl || firebaseUser?.photoURL || '';
  const [form, setForm] = useState({
    phone: seller.phone || '',
    city: seller.city || '',
    address: privateData.address || '',
    // Return address: the pickup address unless the seller gives another one
    returnSameAsPickup: privateData.returnSameAsPickup !== false,
    returnName: privateData.returnName || '',
    returnPhone: privateData.returnPhone || '',
    returnCity: privateData.returnCity || '',
    returnAddress: privateData.returnAddress || '',
    bankName: privateData.bankName || '',
    accountTitle: privateData.accountTitle || '',
    accountNumber: privateData.accountNumber || '',
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const [cover, setCover] = useState<string>((seller as any).coverUrl || '');
  const [coverBusy, setCoverBusy] = useState(false);
  const saveCover = async (coverUrl: string) => {
    setCoverBusy(true);
    try {
      await api('/api/seller/profile', { method: 'PUT', body: JSON.stringify({ coverUrl }) });
      setCover(coverUrl);
      showToast(coverUrl ? 'Cover photo saved. It shows on top of your shop page.' : 'Cover photo removed.');
      onSaved();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setCoverBusy(false);
    }
  };

  const savePhoto = async (logoUrl: string) => {
    setPhotoBusy(true);
    try {
      await api('/api/seller/profile', { method: 'PUT', body: JSON.stringify({ logoUrl }) });
      showToast(logoUrl ? 'Picture saved.' : 'Picture removed.');
      onSaved();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
          await api('/api/seller/profile', { method: 'PUT', body: JSON.stringify(form) });
          showToast('Profile saved.');
          onSaved();
        } catch (err: any) {
          showToast(err.message);
        } finally {
          setSaving(false);
        }
      }}
    >
      <Panel title="Shop" subtitle="How customers see your shop" flush>
       {/* Cover picture: the wide banner on top of the shop page */}
       <div className="relative aspect-[3/1] max-h-56 w-full bg-gradient-to-r from-brand-tint via-mist to-gold-tint overflow-hidden">
         {cover ? (
           <img src={cover} alt="Shop cover" className="w-full h-full object-cover" />
         ) : (
           <div className="w-full h-full flex flex-col items-center justify-center text-mute text-xs gap-1">
             <Camera className="w-6 h-6" />
             Add a cover photo: your shop, products or a sale banner
           </div>
         )}
         <div className="absolute top-2 right-2 flex gap-1.5">
           <label className={`${ui.secondary} !bg-white/95 shadow-sm ${coverBusy ? 'opacity-50 pointer-events-none' : ''}`}>
             <Camera className="w-3.5 h-3.5" /> {coverBusy ? 'Saving...' : cover ? 'Change cover' : 'Add cover'}
             <input
               type="file"
               accept="image/*"
               className="hidden"
               onChange={async (e) => {
                 const f = e.target.files?.[0];
                 e.target.value = '';
                 if (!f) return;
                 setCoverBusy(true);
                 try {
                   const url = await uploadMedia(await shrinkToCoverJpeg(f));
                   await saveCover(url);
                 } catch (err: any) {
                   showToast(err.message);
                 } finally {
                   setCoverBusy(false);
                 }
               }}
             />
           </label>
           {cover && (
             <button type="button" disabled={coverBusy} onClick={() => saveCover('')} className={`${ui.secondary} !bg-white/95 shadow-sm`}>
               Remove
             </button>
           )}
         </div>
       </div>
       <div className="p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-start gap-4">
        {/* The profile picture sits half over the cover, like on social media */}
        <SellerAvatar src={photo} name={seller.shopName} size={88} className="border-4 border-white shadow-md relative -mt-12 sm:-mt-14 shrink-0" />
        <div className="space-y-2 text-xs text-mute">
          <div>
            <div className="text-[15px] font-bold text-ink">{seller.shopName}</div>
            {seller.ownerEmail}
          </div>
          {/* Commission, city and followers (shown here instead of on every page) */}
          <div className="flex flex-wrap gap-1.5">
            <span className={`${ui.chip} ${chipTone.green}`}>Commission {commissionPercent}%</span>
            {seller.city && <span className={`${ui.chip} ${chipTone.grey}`}>{symbol('📍', 'w-3 h-3')} {seller.city}</span>}
            <span className={`${ui.chip} ${chipTone.blue}`}>
              {followers.toLocaleString('en-PK')} {followers === 1 ? 'follower' : 'followers'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className={`${ui.dark} ${photoBusy ? 'opacity-50 pointer-events-none' : ''}`}>
              <Camera className="w-3.5 h-3.5" /> {photoBusy ? 'Saving...' : seller.logoUrl ? 'Change picture' : 'Add picture'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  try {
                    await savePhoto(await shrinkToSquareJpeg(f));
                  } catch (err: any) {
                    showToast(err.message);
                  }
                }}
              />
            </label>
            {seller.logoUrl && (
              <button type="button" disabled={photoBusy} onClick={() => savePhoto('')} className={ui.secondary}>
                Remove
              </button>
            )}
          </div>
        </div>
      </div>
      <ShopNameEditor seller={seller} onSaved={onSaved} />
       </div>
      </Panel>

      <SellerSocialLinks
        initial={Array.isArray((seller as any).socialLinks) ? (seller as any).socialLinks : []}
        shopName={seller.shopName}
        shopUrl={shopShareUrl(seller.id || firebaseUser?.uid || '')}
        showToast={showToast}
        onSave={async (socialLinks) => {
          await api('/api/seller/profile', { method: 'PUT', body: JSON.stringify({ socialLinks }) });
          onSaved();
        }}
      />

      <Panel title="Pickup / shipping address" subtitle="The courier collects your parcels from here (orders ship from this address)">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Mobile</label>
            <input className={inputCls} value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="03xx xxxxxxx" />
          </div>
          <div>
            <label className={labelCls}>City</label>
            <input className={inputCls} value={form.city} onChange={set('city')} autoComplete="address-level2" />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Pickup address</label>
            <textarea className={inputCls} rows={2} value={form.address} onChange={set('address')} autoComplete="street-address" placeholder="House / shop no., street, area" />
          </div>
        </div>
      </Panel>

      <Panel title="Return address" subtitle="Approved customer returns are sent back here">
        <div className="space-y-4">
          <label className="flex items-start gap-2 text-[13px] cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 w-4 h-4 accent-brand"
              checked={form.returnSameAsPickup}
              onChange={(e) => setForm((f) => ({ ...f, returnSameAsPickup: e.target.checked }))}
            />
            <span>
              <strong>Same as my pickup address</strong>
              <span className="block text-xs text-mute">Untick to receive returns at another address (another shop, a warehouse or home).</span>
            </span>
          </label>
          {!form.returnSameAsPickup && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Name (who receives the parcel)</label>
                <input className={inputCls} value={form.returnName} onChange={set('returnName')} placeholder={seller.shopName} maxLength={80} />
              </div>
              <div>
                <label className={labelCls}>Phone</label>
                <input className={inputCls} value={form.returnPhone} onChange={set('returnPhone')} inputMode="tel" placeholder="03xx xxxxxxx" maxLength={20} />
              </div>
              <div>
                <label className={labelCls}>City</label>
                <input className={inputCls} value={form.returnCity} onChange={set('returnCity')} maxLength={60} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Return address</label>
                <textarea className={inputCls} rows={2} value={form.returnAddress} onChange={set('returnAddress')} placeholder="House / shop no., street, area" maxLength={300} />
              </div>
            </div>
          )}
        </div>
      </Panel>

      <Panel title="Payout account" help={<HelpDot id="seller.tab.PROFILE" />} subtitle="Your earnings are sent here">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Bank / wallet</label>
            <input className={inputCls} value={form.bankName} onChange={set('bankName')} placeholder="e.g. Meezan Bank, JazzCash" />
          </div>
          <div>
            <label className={labelCls}>Account title</label>
            <input className={inputCls} value={form.accountTitle} onChange={set('accountTitle')} />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Account number / IBAN</label>
            <input className={inputCls} value={form.accountNumber} onChange={set('accountNumber')} />
          </div>
        </div>
      </Panel>

      <div className="sticky bottom-20 lg:bottom-4 z-10 flex justify-end">
        <button type="submit" disabled={saving} className={`${ui.primary} !px-6 !py-2.5 shadow-lg`}>
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </div>
    </form>
  );
};

// Parts the store can switch off (Admin → Control)
const AutoFixBox = controlled('seller.aiTexts', AutoFixBoxOpen);
const BrandFixActions = controlled('seller.aiTexts', BrandFixActionsOpen);
const RewriteAllButton = controlled('seller.aiTexts', RewriteAllButtonOpen);
const FlashDealBox = controlled('seller.deals', FlashDealBoxOpen);
const ChatAiSwitch = controlled('seller.chatAi', ChatAiSwitchOpen);
const CustomerRecordCheck = controlled('seller.customerRecord', CustomerRecordCheckOpen);
