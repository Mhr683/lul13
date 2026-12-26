import React, { createContext, useCallback, useContext, useEffect, useState, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  browserPopupRedirectResolver,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import { portalFromLocation } from '../portalBranding';
import { findVariant, hasVariants, variantPrice } from '../services/productVariants';
import { noteAnswer, ORDER_INTERRUPTED, STORE_OPENED } from '../services/storeOpen';
import { cleanLineOptions, linePrice, optionsKey, productTypeOf, typeInfo, type LineOptions } from '../services/productTypes';
import { codForProduct } from '../services/codLimit';
import { setPagesOff, useOff } from '../services/functionSwitches';

// Set just before this tab goes to Google's sign-in page, so the sign-in is finished on return
const GOOGLE_REDIRECT_KEY = 'anokha-google-redirect';

export interface AuthResult {
  ok: boolean;
  message?: string;
}

// Turns Firebase Auth error codes into short messages a customer can act on
function friendlyAuthError(error: any): string {
  switch (error?.code) {
    case 'auth/invalid-email':
      return 'This email address is not valid.';
    case 'auth/missing-password':
      return 'Please enter your password.';
    case 'auth/weak-password':
      return 'The password must be at least 6 characters.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Sign in, or use "Forgot password".';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      // Accounts made with "Sign in with Google" have no password, so email + password always fails
      return 'Incorrect email or password. If you made this account with Google, press "Sign in with Google" instead.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'The sign-in window was closed.';
    case 'auth/network-request-failed':
      return 'Please check your internet connection and try again.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'This sign-in method is not enabled for the store yet. The store owner needs to enable it in Firebase Authentication.';
    case 'auth/unauthorized-domain':
      return 'This website domain is not authorized in Firebase. The store owner needs to add it to Authorized domains.';
    default:
      return error?.message || 'Could not sign in. Please try again.';
  }
}

// The Seller Center app (/seller) is a separate app and loads none of the store / admin data
const SELLER_PORTAL = portalFromLocation() === 'SELLER';
// The admin works with whole product records, never with the shop's short list
const ADMIN_PORTAL = portalFromLocation() === 'ADMIN';
// When the catalog was last fetched from the server (skips a second download right after startup)
let lastCatalogLoad = 0;
// The admin's list (whole records, drafts too) is on screen: the shop's list must not replace it
let adminListShown = false;

// Profile confirmed on the previous visit (UI hint only, see the userProfile state below)
const PROFILE_CACHE_KEY = 'store_profile_cache_v1';
const STEP_UP_HINT_KEY = 'store_step_up_hint_v1';
function readCachedProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed.uid === 'string' && typeof parsed.role === 'string' ? (parsed as UserProfile) : null;
  } catch {
    return null;
  }
}
function writeCachedProfile(profile: UserProfile | null) {
  try {
    if (profile) localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
    else {
      localStorage.removeItem(PROFILE_CACHE_KEY);
      localStorage.removeItem(PROFILE_SYNCED_KEY);
    }
  } catch {}
}
// When the server last confirmed this user's profile / role
const PROFILE_SYNCED_KEY = 'store_profile_synced_v1';
const PROFILE_SYNC_EVERY_MS = 6 * 60 * 60 * 1000;
function readProfileSyncedAt(uid: string): number {
  try {
    const v = JSON.parse(localStorage.getItem(PROFILE_SYNCED_KEY) || 'null');
    return v && v.uid === uid ? Number(v.at) || 0 : 0;
  } catch {
    return 0;
  }
}
function writeProfileSyncedAt(uid: string) {
  try {
    localStorage.setItem(PROFILE_SYNCED_KEY, JSON.stringify({ uid, at: Date.now() }));
  } catch {}
}
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  orderBy,
  limit,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  UserProfile,
  Product,
  Category,
  CartItem,
  Order,
  Coupon,
  Review,
  AuditLog,
  AITask,
  StoreNotification,
  StoreSettings,
  OrderStatus,
  PaymentStatus,
  PaymentMethod,
  OrderShipment,
  ProductPrivate,
  OrderPrivate,
} from '../types/store';
import { generateCourierTrackingUrl } from '../services/shippingService';
import { isShortCopy, loadDescriptions as fetchDescriptions, withDescriptions } from '../services/catalogTexts';
import { INITIAL_SETTINGS } from '../data/seedData';
import { isBuiltInOwnerEmail } from '../config/owners';
import {
  splitProductPrivate,
  mergeProductPrivate,
  mergeOrderPrivate,
  splitOrderItemsPrivate,
} from '../services/privateData';
import {
  PaymentGatewayService,
  sanitizeDocId,
  sanitizeSku,
  sanitizeSlug,
} from '../services/abstractions';
import { ShippingCalculationService } from '../services/shippingService';
import { welcomeOf } from '../services/promotions';
import { cleanCode, codeDiscount, codeProblem } from '../services/discountCodes';
import { bundleSavings, type Bundle, type BundleUse } from '../services/bundles';
import { stripPaymentSecrets } from '../services/paymentSecrets';
import { getReferralCode } from '../services/referral';
import { track, getAttribution } from '../services/analytics';
import { metaPixel, startMetaPixel } from '../services/metaPixel';
import { tiktokPixel, startTikTokPixel } from '../services/tiktokPixel';
import { startClarity } from '../services/clarity';
import { turnPushOff } from '../services/pushAlerts';
import { ga4, startGa4, ga4Disabled, type GaItem } from '../services/ga4';
import { dayText } from '../services/shopBreak';

// A cart line as a GA4 item (product id, name, category, price, quantity; no customer data)
const gaItem = (i: CartItem): GaItem => ({ id: i.productId, name: i.name, category: i.category, price: i.price, quantity: i.quantity, variant: i.variantLabel });

interface StoreContextValue {
  // Auth
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  emailVerified: boolean;
  signInWithGoogle: () => Promise<AuthResult>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<AuthResult>;
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  /** Customers can sign in with a 6-digit e-mail code (server/emailSignIn.ts) */
  codeSignIn: boolean;
  requestSignInCode: (email: string) => Promise<AuthResult & { ticket?: string; retryAfter?: number }>;
  signInWithCode: (email: string, code: string, ticket: string) => Promise<AuthResult>;
  resetPassword: (email: string) => Promise<AuthResult>;
  resendVerificationEmail: () => Promise<AuthResult>;
  refreshAccount: () => Promise<void>;
  /** This sign-in passed the extra login checks (super admin / seller) */
  stepUpOk: boolean;
  refreshStepUp: () => Promise<void>;
  signOut: () => Promise<void>;

  // Store Data
  products: Product[];
  /** The shop's list comes without the long descriptions: gets them all (the search uses them) */
  loadDescriptions: () => Promise<void>;
  categories: Category[];
  coupons: Coupon[];
  reviews: Review[];
  orders: Order[];
  auditLogs: AuditLog[];
  /** The audit log is read only while the page that shows it is open */
  showAuditLog: (open: boolean) => void;
  aiTasks: AITask[];
  notifications: StoreNotification[];
  settings: StoreSettings;

  // Cart & Wishlist
  cart: CartItem[];
  wishlist: string[];
  appliedCoupon: Coupon | null;
  /** options: the customer's choices for the kind of product (rental days, text to print, ...) */
  /** true when the product went into the bag (false: out of stock, option missing, not ready ...) */
  addToCart: (product: Product, quantity?: number, variantLabel?: string, options?: LineOptions) => boolean;
  removeFromCart: (productId: string, variantLabel?: string, options?: LineOptions) => void;
  updateCartQuantity: (productId: string, quantity: number, variantLabel?: string, options?: LineOptions) => void;
  clearCart: () => void;
  /** Products of one shop at one price together (src/services/bundles.ts): all of them, and those in the cart now */
  bundles: Bundle[];
  loadBundles: () => void;
  bundleUses: BundleUse[];
  bundleAmount: number;
  /** What the applied code takes off the cart as it is now, and why it takes nothing ('' = it counts) */
  couponAmount: number;
  couponProblem: string;
  applyCouponCode: (code: string) => Promise<{ success: boolean; message: string }>;
  removeCoupon: () => void;
  toggleWishlist: (productId: string) => void;

  // Storefront & Admin Operations
  placeOrder: (payload: {
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    destCountryIso?: string;
    shippingAddressSummary: string;
    shippingMethodId: string;
    shippingFee: number;
    paymentMethod: PaymentMethod;
    paymentSubMethod?: string;
    paymentReference?: string;
    paymentProofDetails?: string;
    district?: string;
    tehsil?: string;
    stateProvince?: string;
    postalCode?: string;
    countryName?: string;
    /** International address: second line (apartment, floor, area) and the city typed by the customer */
    addressLine2?: string;
    city?: string;
    notes?: string;
    isQuoteRequest?: boolean;
    directAutoDebit?: boolean;
    authCredentials?: {
      accountNumber?: string;
      pinOrPassword?: string;
      authType?: 'MPIN' | 'PASSWORD' | 'OTP' | '3DS';
      verified?: boolean;
    };
    // splitOrders: every order of this checkout (one per seller); the first is also returned itself
  }) => Promise<Order & { splitOrders: Order[]; orderAccessToken?: string; /** Card: the gateway's payment page */ paymentUrl?: string }>;
  verifyManualPayment: (orderId: string, action: 'APPROVE' | 'REJECT', note?: string) => Promise<void>;
  updateShippingQuote: (orderId: string, payload: {
    quoteAmount: number;
    quoteCourier: string;
    quoteEstimatedDays: string;
    quoteCustomsMode: 'DAP' | 'DDP' | 'NOT_APPLICABLE';
    quoteAdminNotes?: string;
  }) => Promise<void>;
  acceptOrRejectShippingQuote: (orderId: string, accept: boolean) => Promise<void>;
  submitReview: (payload: {
    productId: string;
    productName: string;
    rating: number;
    title: string;
    comment: string;
  }) => Promise<void>;

  // Admin & AI Mutators (Persisted to Firestore + Audit Log)
  saveProduct: (product: Partial<Product> & { name: string; price: number; category: string }, actionLabel?: string) => Promise<Product>;
  importProductsBatch: (items: Product[]) => Promise<{ count: number }>;
  removeProduct: (productId: string) => Promise<void>;
  saveCategory: (cat: Partial<Category> & { name: string }) => Promise<Category>;
  adjustInventory: (productId: string, newStock: number, reason?: string) => Promise<void>;
  updateOrderState: (orderId: string, status: OrderStatus, trackingNumber?: string, courierName?: string) => Promise<void>;
  confirmOrder: (orderId: string) => Promise<void>;
  cancelFakeOrder: (orderId: string, reason?: string) => Promise<void>;
  addOrderTrackingEvent: (orderId: string, location: string, note?: string) => Promise<boolean>;
  addOrUpdateOrderShipment: (
    orderId: string,
    shipment: Partial<OrderShipment> & { courierName: string; trackingNumber: string }
  ) => Promise<void>;
  saveCoupon: (coupon: Partial<Coupon> & { code: string; type: Coupon['type']; value: number }) => Promise<Coupon>;
  deleteCouponById: (couponId: string) => Promise<void>;
  moderateReview: (reviewId: string, status: Review['status']) => Promise<void>;
  updateStoreSettings: (updated: Partial<StoreSettings>) => Promise<void>;
  recordAuditLog: (action: string, resource: string, details?: string) => Promise<void>;
  createOrUpdateAITask: (task: Partial<AITask> & { id: string; name: string; toolName: string }) => Promise<AITask>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotifications: (ids?: string[]) => Promise<void>;
  removeProductsBatch: (productIds: string[]) => Promise<{ count: number }>;

  // Active Context for AI Memory
  selectedAdminProduct: Product | null;
  setSelectedAdminProduct: (p: Product | null) => void;
  selectedAdminOrder: Order | null;
  setSelectedAdminOrder: (o: Order | null) => void;
  cancelAITask: (taskId: string) => Promise<void>;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

const CART_STORAGE_KEY = 'store_cart_v1';
const WISHLIST_STORAGE_KEY = 'store_wishlist_v1';
const PRODUCTS_STORAGE_KEY = 'store_products_v2';
const CATEGORIES_STORAGE_KEY = 'store_categories_v2';
const SETTINGS_STORAGE_KEY = 'store_settings_config';

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  // Firebase can take many seconds to restore a saved sign-in on some networks. The profile from the
  // last visit is shown meanwhile so the app opens at once; it only affects what the UI shows; data
  // access and every write are still checked by Firestore rules and the server.
  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => readCachedProfile());
  const [authReady, setAuthReady] = useState(() => readCachedProfile() !== null);
  const [emailVerified, setEmailVerified] = useState(false);
  // This sign-in passed the extra login checks (server/stepUp.ts). Remembered per account as a UI
  // hint for the next open; the server and Firestore rules check the real token.
  const [stepUpOk, setStepUpOkState] = useState(() => {
    try {
      const hint = localStorage.getItem(STEP_UP_HINT_KEY);
      return Boolean(hint && hint === readCachedProfile()?.uid);
    } catch {
      return false;
    }
  });
  const setStepUpOk = (uid: string | null, ok: boolean) => {
    setStepUpOkState(ok);
    try {
      if (ok && uid) localStorage.setItem(STEP_UP_HINT_KEY, uid);
      else localStorage.removeItem(STEP_UP_HINT_KEY);
    } catch {}
  };
  const readStepUp = async (user: User, forceRefresh = false) => {
    try {
      const { claims } = await user.getIdTokenResult(forceRefresh);
      const list = (claims as any).stepUp;
      setStepUpOk(user.uid, Array.isArray(list) && list.includes(Number(claims.auth_time)));
    } catch {}
  };
  // After the login checks are passed: fetch a token that carries the new claim
  const refreshStepUp = async () => {
    if (auth.currentUser) await readStepUp(auth.currentUser, true);
  };

  const [products, setProducts] = useState<Product[]>(() => {
    if (SELLER_PORTAL) return [];
    try {
      const saved = localStorage.getItem(PRODUCTS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && !(ADMIN_PORTAL && parsed.some(isShortCopy))) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const loadDescriptions = async () => {
    if (await fetchDescriptions(products)) setProducts((prev) => withDescriptions(prev));
  };

  const [categories, setCategories] = useState<Category[]>(() => {
    try {
      const saved = localStorage.getItem(CATEGORIES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  // Admin-only supplier/cost data, merged into products and orders for admins only
  const [productPrivate, setProductPrivate] = useState<Record<string, ProductPrivate>>({});
  const [orderPrivate, setOrderPrivate] = useState<Record<string, OrderPrivate>>({});
  const [orders, setOrders] = useState<Order[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLogOpen, showAuditLog] = useState(false);
  const [aiTasks, setAiTasks] = useState<AITask[]>([]);
  const [notifications, setNotifications] = useState<StoreNotification[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      return saved ? (stripPaymentSecrets({ ...INITIAL_SETTINGS, ...JSON.parse(saved) }) as StoreSettings) : INITIAL_SETTINGS;
    } catch {
      return INITIAL_SETTINGS;
    }
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(WISHLIST_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [typedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const codesOff = useOff('store.codes'); // Admin → Control
  const appliedCoupon = codesOff ? null : typedCoupon;
  const [selectedAdminProduct, setSelectedAdminProduct] = useState<Product | null>(null);
  const [selectedAdminOrder, setSelectedAdminOrder] = useState<Order | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Stable across renders: screens use it inside effects and data loaders, and a new function on
  // every render made those loaders run again after each toast (a request loop when a load failed)
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
    } catch {
      // ignore
    }
  }, [wishlist]);

  // Continuously sync products to local storage so catalog never disappears on refresh
  useEffect(() => {
    try {
      if (products && products.length > 0) {
        // descriptions fetched for a search are not kept on the phone: the next visit starts without them
        localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(products.map((p) => (isShortCopy(p) ? { ...p, description: undefined } : p))));
      }
    } catch {
      // ignore
    }
  }, [products]);

  // Continuously sync categories to local storage
  useEffect(() => {
    try {
      if (categories && categories.length > 0) {
        localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
      }
    } catch {
      // ignore
    }
  }, [categories]);

  // 0. Persistent Server Catalog Hydration (categories and settings follow in effect 2)
  useEffect(() => {
    const hydrateServerCatalog = async () => {
      // Seller Center loads only the seller's own products through its own API
      if (!SELLER_PORTAL) try {
        // Marked as loading at once: the store-data effect below (started in the same moment) then does
        // not download the same catalog a second time
        lastCatalogLoad = Date.now();
        const prodRes = await fetch(ADMIN_PORTAL ? '/api/catalog/products' : '/api/catalog/list');
        noteAnswer(prodRes);
        if (prodRes.ok) {
          const prodData = await prodRes.json();
          if (Array.isArray(prodData.products) && !adminListShown) {
            lastCatalogLoad = Date.now();
            setProducts(withDescriptions(prodData.products));
          }
        }
      } catch (e) {
        console.warn('Server catalog hydration fallback:', e);
      }
    };

    hydrateServerCatalog();
  }, []);

  // The super admin counts as admin only once this sign-in passed the extra login checks
  const isAdmin = Boolean(
    userProfile &&
      ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'PRODUCT_MANAGER', 'ORDER_MANAGER'].includes(
        userProfile.role
      ) &&
      (userProfile.role !== 'SUPER_ADMIN' || stepUpOk)
  );

  // 1. Auth Listener & Profile Synchronization
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setEmailVerified(Boolean(user?.emailVerified));
      if (user) await readStepUp(user);
      else setStepUpOk(null, false);
      if (user) {
        // Hold the UI (e.g. the admin gate) until this user's role is known, unless the cached
        // profile from the last visit already belongs to this user
        const cached = readCachedProfile();
        if (cached?.uid !== user.uid) setAuthReady(false);
        // The profile confirmed by the server is reused for up to 6 hours, so opening the app does not
        // read the account every time ("Check again" / refreshAccount always asks the server)
        if (cached?.uid === user.uid && Date.now() - readProfileSyncedAt(user.uid) < PROFILE_SYNC_EVERY_MS) {
          setUserProfile(cached);
          setAuthReady(true);
          return;
        }
        // The server decides the role (owner / invited admin / customer) and keeps users/{uid} in sync
        try {
          const token = await user.getIdToken();
          const syncRes = await fetch('/api/auth/sync', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (syncRes.ok) {
            const data = await syncRes.json();
            if (data?.profile) {
              setUserProfile(data.profile as UserProfile);
              writeProfileSyncedAt(user.uid);
              setAuthReady(true);
              return;
            }
          }
        } catch (syncErr) {
          console.warn('Account sync with server failed, using direct profile read:', syncErr);
        }

        // Server unavailable: read the profile directly. A verified built-in owner email may
        // promote itself to SUPER_ADMIN here (Firestore rules allow exactly that, nothing more).
        const userRef = doc(db, 'users', user.uid);
        const verifiedOwner = Boolean(user.emailVerified && isBuiltInOwnerEmail(user.email));
        try {
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            const existingProfile = snap.data() as UserProfile;
            if (verifiedOwner && existingProfile.role !== 'SUPER_ADMIN') {
              await updateDoc(userRef, { role: 'SUPER_ADMIN', updatedAt: new Date().toISOString() }).catch(() => {});
              existingProfile.role = 'SUPER_ADMIN';
            }
            setUserProfile(existingProfile);
          } else {
            const newProfile: UserProfile = {
              uid: user.uid,
              email: (user.email || '').slice(0, 250),
              name: (user.displayName || user.email?.split('@')[0] || 'Customer').slice(0, 110),
              role: verifiedOwner ? 'SUPER_ADMIN' : 'CUSTOMER',
              createdAt: new Date().toISOString(),
            };
            await setDoc(userRef, newProfile);
            setUserProfile(newProfile);
          }
        } catch (err) {
          console.error('Error syncing user profile:', err);
        }
      } else {
        setUserProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Remember the confirmed profile for the next visit; forget it on sign-out
  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser && userProfile && userProfile.uid === firebaseUser.uid) writeCachedProfile(userProfile);
    else if (!firebaseUser && !userProfile) writeCachedProfile(null);
  }, [authReady, firebaseUser, userProfile]);

  // 2. Catalog, categories, coupons, approved reviews and store settings
  //
  // Everything customers and Seller Center see comes from the server's in-memory copy, so a visit
  // costs no Firestore reads. Only admins, who edit categories, coupons, reviews and settings, keep
  // live Firestore listeners for those (small collections). When the server cannot answer, the data
  // already on screen / saved on this device stays; there is no fallback that reads every product
  // from Firestore per visitor.
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    const timers: ReturnType<typeof setInterval>[] = [];
    const unsubs: (() => void)[] = [];

    const applyCategories = (list: Category[]) => {
      setCategories(list);
      try {
        localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(list));
      } catch {}
    };
    const applySettings = (raw: StoreSettings) => {
      const data = stripPaymentSecrets(raw) as StoreSettings;
      setSettings(data);
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data));
      } catch {}
    };

    const loadBootstrap = async () => {
      try {
        const res = await fetch('/api/catalog/bootstrap');
        noteAnswer(res);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        if (data.settings) applySettings(data.settings as StoreSettings);
        if (Array.isArray(data.categories)) applyCategories(data.categories as Category[]);
        // Meta Pixel (customer store only; the module ignores Seller Center and the admin panel)
        if (data.metaPixelId) startMetaPixel(data.metaPixelId);
        // Google Analytics 4 (customer store only; consent mode, src/services/ga4.ts)
        if (data.ga4Id) startGa4(data.ga4Id);
        else ga4Disabled();
        // TikTok Pixel (marketing consent) and Microsoft Clarity (analytics consent); off without their ids
        if (data.tiktokPixelId) startTikTokPixel(data.tiktokPixelId);
        if (data.clarityId) startClarity(data.clarityId);
        setCodeSignIn(data.codeSignIn === true);
        // Functions the owner switched off (Admin → Control). A saved copy of the page has no say in it
        if (Array.isArray(data.off)) setPagesOff(data.off);
        // a published buying guide → the footer shows a "Buying guides" link (/blog)
        if (data.hasBlog) {
          (window as any).__hasBlog = true;
          window.dispatchEvent(new Event('has-blog'));
        }
        if (!isAdmin) {
          if (Array.isArray(data.coupons)) setCoupons(data.coupons as Coupon[]);
          if (Array.isArray(data.reviews)) setReviews(data.reviews as Review[]);
        }
      } catch (err) {
        console.warn('Store data unavailable, keeping what is on screen:', err);
      }
    };

    const loadProducts = async () => {
      try {
        const headers: Record<string, string> = {};
        if (isAdmin) {
          await auth.authStateReady();
          if (auth.currentUser) headers.Authorization = `Bearer ${await auth.currentUser.getIdToken()}`;
        }
        // customers: "no-cache" asks the server whether the list changed, and downloads it only then
        const res = await (isAdmin ? fetch('/api/catalog/products', { headers, cache: 'no-store' }) : fetch('/api/catalog/list', { cache: 'no-cache' }));
        noteAnswer(res);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled && Array.isArray(data.products)) {
          lastCatalogLoad = Date.now();
          adminListShown = isAdmin;
          setProducts(withDescriptions(data.products as Product[]));
        }
      } catch (err) {
        console.warn('Catalog unavailable, keeping the products on screen:', err);
      }
    };

    // Seller Center needs only the settings and category names (its products come from /api/seller)
    if (!SELLER_PORTAL) {
      // The catalog was usually just loaded at startup; admins need theirs (with drafts) right away
      if (isAdmin || Date.now() - lastCatalogLoad > 60_000) loadProducts();
      // customers: every 10 minutes (a download only when something changed; the server checks prices and
      // stock again at checkout)
      timers.push(setInterval(loadProducts, isAdmin ? 60_000 : 600_000));
    }
    loadBootstrap();
    timers.push(setInterval(loadBootstrap, 5 * 60_000));

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!SELLER_PORTAL && Date.now() - lastCatalogLoad > 60_000) loadProducts();
    };
    document.addEventListener('visibilitychange', onVisible);
    // The server was off and is back (src/services/storeOpen.ts): the saved prices and stock are replaced at once
    const onOpened = () => {
      if (!SELLER_PORTAL) loadProducts();
      loadBootstrap();
    };
    window.addEventListener(STORE_OPENED, onOpened);

    if (isAdmin && !SELLER_PORTAL) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'categories'), where('slug', '>=', '')),
          (snap) => applyCategories(snap.docs.map((d) => d.data() as Category)),
          () => {}
        ),
        onSnapshot(
          collection(db, 'coupons'),
          (snap) => setCoupons(snap.docs.map((d) => d.data() as Coupon)),
          () => {}
        ),
        onSnapshot(
          collection(db, 'reviews'),
          (snap) => setReviews(snap.docs.map((d) => d.data() as Review)),
          () => {}
        ),
        onSnapshot(
          doc(db, 'settings', 'store_config'),
          (snap) => {
            if (snap.exists()) applySettings(snap.data() as StoreSettings);
          },
          () => {}
        )
      );
    }

    return () => {
      cancelled = true;
      timers.forEach(clearInterval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(STORE_OPENED, onOpened);
      unsubs.forEach((u) => u());
    };
  }, [authReady, isAdmin]);

  // 4. Authenticated Listeners (Orders, Audit Logs, AI Tasks, Notifications)
  useEffect(() => {
    if (!authReady || !firebaseUser || SELLER_PORTAL) {
      setOrders([]);
      setAuditLogs([]);
      setAiTasks([]);
      setNotifications([]);
      return;
    }

    const ordersQ = isAdmin
      ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(300))
      : query(collection(db, 'orders'), where('userId', '==', firebaseUser.uid));

    const unsubOrders = onSnapshot(
      ordersQ,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Order);
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const notifQ = isAdmin
      ? query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(100))
      : query(collection(db, 'notifications'), where('userId', '==', firebaseUser.uid));

    const unsubNotifs = onSnapshot(
      notifQ,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StoreNotification);
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    let unsubTasks = () => {};
    let unsubProductPrivate = () => {};
    let unsubOrderPrivate = () => {};

    if (!isAdmin) {
      setProductPrivate({});
      setOrderPrivate({});
    }

    if (isAdmin) {
      // Supplier data of products comes merged into the admin catalog from the server (no reads here)
      setProductPrivate({});

      unsubOrderPrivate = onSnapshot(
        query(collection(db, 'order_private'), limit(300)),
        (snap) => {
          const map: Record<string, OrderPrivate> = {};
          snap.docs.forEach((d) => {
            map[d.id] = d.data() as OrderPrivate;
          });
          setOrderPrivate(map);
        },
        (err) => console.warn('order_private listener error:', err.message)
      );

      unsubTasks = onSnapshot(
        query(collection(db, 'ai_tasks'), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as AITask);
          list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setAiTasks(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'ai_tasks')
      );
    }

    return () => {
      unsubOrders();
      unsubNotifs();
      unsubTasks();
      unsubProductPrivate();
      unsubOrderPrivate();
    };
  }, [authReady, firebaseUser, isAdmin]);

  // Order documents are customer-readable, so supplier fields must never be written into them.
  const toPublicOrder = (o: Order): Order =>
    Array.isArray(o.items) ? { ...o, items: splitOrderItemsPrivate(o.items).publicItems } : o;

  // Admins see products/orders with their supplier data merged in; customers never receive it.
  const productsView = React.useMemo(
    () => (isAdmin ? products.map((p) => mergeProductPrivate(p, productPrivate[p.id])) : products),
    [isAdmin, products, productPrivate]
  );
  const ordersView = React.useMemo(
    () => (isAdmin ? orders.map((o) => mergeOrderPrivate(o, orderPrivate[o.id])) : orders),
    [isAdmin, orders, orderPrivate]
  );

  // Coming back from Google's sign-in page (the redirect fallback below): finish that sign-in. The
  // Google helper is no longer loaded on every page open (lib/firebase.ts), so it is asked for here,
  // and only when this tab really went to Google.
  useEffect(() => {
    try {
      if (!sessionStorage.getItem(GOOGLE_REDIRECT_KEY)) return;
      sessionStorage.removeItem(GOOGLE_REDIRECT_KEY);
    } catch {
      return;
    }
    getRedirectResult(auth, browserPopupRedirectResolver).catch((error) => {
      console.error('Sign-in failed:', error);
      showToast(friendlyAuthError(error));
    });
  }, []);

  // Auth Actions
  const [codeSignIn, setCodeSignIn] = useState(false);
  const postCode = async (path: string, body: unknown) => {
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      return res.ok ? { ok: true, ...data } : { ok: false, message: data?.error || 'Something went wrong. Please try again.', retryAfter: data?.retryAfter };
    } catch {
      return { ok: false, message: 'Please check your internet connection and try again.' };
    }
  };
  const requestSignInCode = (email: string) => postCode('/api/auth/email-code', { email: email.trim() });
  const signInWithCode = async (email: string, code: string, ticket: string): Promise<AuthResult> => {
    const d: any = await postCode('/api/auth/email-code/verify', { email: email.trim(), code, ticket });
    if (!d.ok) return { ok: false, message: d.message };
    try {
      await signInWithCustomToken(auth, d.token);
    } catch (error: any) {
      return { ok: false, message: friendlyAuthError(error) };
    }
    if (d.isNew) ga4.signUp('email_code');
    else ga4.login('email_code');
    track.signedInWithCode();
    showToast(d.oldPasswordRemoved ? 'Signed in. Your old password was removed because this e-mail was never confirmed; use "Forgot password" to set a new one.' : 'Signed in successfully.');
    return { ok: true };
  };

  const signInWithGoogle = async (): Promise<AuthResult> => {
    try {
      await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
      ga4.login('google');
      showToast('Signed in successfully.');
      return { ok: true };
    } catch (error: any) {
      if (error?.code === 'auth/popup-blocked' || error?.code === 'auth/operation-not-supported-in-this-environment') {
        // Popups are blocked inside some embedded previews / in-app browsers
        try {
          sessionStorage.setItem(GOOGLE_REDIRECT_KEY, '1');
        } catch {}
        await signInWithRedirect(auth, googleProvider, browserPopupRedirectResolver);
        return { ok: true };
      }
      console.error('Sign-in failed:', error);
      const message = friendlyAuthError(error);
      showToast(message);
      return { ok: false, message };
    }
  };

  const signUpWithEmail = async (name: string, email: string, password: string): Promise<AuthResult> => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim().slice(0, 110) });
      }
      await sendEmailVerification(cred.user).catch(() => {});
      ga4.signUp('email');
      showToast('Account created. Please check your email to verify it.');
      return { ok: true, message: 'Account created. Please open the link we emailed you to verify your email.' };
    } catch (error: any) {
      return { ok: false, message: friendlyAuthError(error) };
    }
  };

  const signInWithEmail = async (email: string, password: string): Promise<AuthResult> => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      ga4.login('email');
      showToast('Signed in successfully.');
      return { ok: true };
    } catch (error: any) {
      return { ok: false, message: friendlyAuthError(error) };
    }
  };

  const resetPassword = async (email: string): Promise<AuthResult> => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { ok: true, message: 'A password reset link has been sent to your email.' };
    } catch (error: any) {
      return { ok: false, message: friendlyAuthError(error) };
    }
  };

  const resendVerificationEmail = async (): Promise<AuthResult> => {
    if (!auth.currentUser) return { ok: false, message: 'Please sign in first.' };
    try {
      await sendEmailVerification(auth.currentUser);
      return { ok: true, message: 'The verification email has been sent again.' };
    } catch (error: any) {
      return { ok: false, message: friendlyAuthError(error) };
    }
  };

  // Re-checks the account after the user clicks the verification link (refreshes token + role)
  const refreshAccount = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const syncRes = await fetch('/api/auth/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (syncRes.ok) {
        const data = await syncRes.json();
        if (data?.profile) {
          setUserProfile(data.profile as UserProfile);
          writeProfileSyncedAt(auth.currentUser.uid);
        }
      }
    } catch {}
    setEmailVerified(Boolean(auth.currentUser?.emailVerified));
  };

  const signOut = async () => {
    // First, while the account can still say so: this device gets no more notifications for it
    await turnPushOff();
    // This device's checked sign-in stops counting (the next login asks for the checks again)
    try {
      const token = await auth.currentUser?.getIdToken();
      if (token) await fetch('/api/auth/step-up/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    } catch {}
    setStepUpOk(null, false);
    writeCachedProfile(null);
    await firebaseSignOut(auth);
    setUserProfile(null);
    showToast('Signed out.');
  };

  // Cart & Wishlist Actions
  // A cart line is one product + variant + the customer's choices for its kind (rental days, text to print)
  const sameLine = (item: CartItem, productId: string, variantLabel: string, options?: LineOptions) =>
    item.productId === productId && item.variantLabel === variantLabel && optionsKey(item.options) === optionsKey(options);

  const addToCart = (product: Product, quantity = 1, variantLabel = 'Standard Edition', rawOptions?: LineOptions): boolean => {
    // A product with variants (colour, size, ...) is bought as one of them: its own price and stock
    const variant = hasVariants(product) ? findVariant(product, variantLabel) : undefined;
    if (hasVariants(product) && !variant) {
      showToast(`Open the product and choose ${product.variantTitle ? `the ${product.variantTitle.toLowerCase()}` : 'an option'} first.`);
      return false;
    }
    if (product.downloadPending) {
      showToast(`${product.name} is coming soon: the seller is still adding the download file.`);
      return false;
    }
    if (product.shopBackOn) {
      showToast(`${product.sellerName || 'This shop'} is on a break and opens again on ${dayText(product.shopBackOn)}.`);
      return false;
    }
    const available = variant ? variant.stock : product.stock;
    if (available <= 0) {
      showToast(`${product.name}${variant ? ` (${variant.name})` : ''} is currently out of stock.`);
      return false;
    }
    // The kind of product (src/services/productTypes.ts): wholesale starts at its minimum quantity,
    // services and custom prints need the customer's details (asked on the product page)
    const ptype = productTypeOf(product);
    const options = cleanLineOptions(ptype, rawOptions, product.typeDetails);
    if (ptype === 'WHOLESALE') quantity = Math.max(quantity, product.typeDetails?.minOrderQty || 1);
    const priced = linePrice(product, variantPrice(product.price, variant), quantity, options);
    if ('error' in priced) {
      showToast((ptype === 'SERVICE' || ptype === 'CUSTOM') && !rawOptions ? `Open "${product.name}" and fill in the details first.` : priced.error);
      return false;
    }
    const hasOptions = Object.keys(options).length > 0;
    setCart((prev) => {
      const idx = prev.findIndex((item) => sameLine(item, product.id, variantLabel, hasOptions ? options : undefined));
      if (idx > -1) {
        const updated = [...prev];
        const nextQty = Math.min(available, updated[idx].quantity + quantity);
        const again = linePrice(product, variantPrice(product.price, variant), nextQty, options);
        updated[idx] = { ...updated[idx], quantity: nextQty, ...('price' in again ? { price: again.price } : {}) };
        return updated;
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: variant?.sku || product.sku,
          name: product.name,
          price: priced.price,
          quantity: Math.min(available, quantity),
          variantLabel,
          primaryImage: product.primaryImage,
          category: product.category,
          ...(ptype !== 'PHYSICAL' ? { productType: ptype } : {}),
          ...(hasOptions ? { options } : {}),
        },
      ];
    });
    track.addToCart({ id: product.id, name: product.name, category: product.category, price: priced.price, quantity, variant: variantLabel });
    showToast(
      codForProduct({ productType: ptype }, priced.price, settings)
        ? `Added ${product.name} to shopping bag.`
        : `Added ${product.name}. It is paid in advance (no Cash on Delivery).`
    );
    return true;
  };

  const removeFromCart = (productId: string, variantLabel = 'Standard Edition', options?: LineOptions) => {
    const line = cart.find((item) => sameLine(item, productId, variantLabel, options));
    if (line) track.removeFromCart(gaItem(line));
    setCart((prev) => prev.filter((item) => !sameLine(item, productId, variantLabel, options)));
  };

  const updateCartQuantity = (
    productId: string,
    quantity: number,
    variantLabel = 'Standard Edition',
    options?: LineOptions
  ) => {
    if (quantity <= 0) {
      removeFromCart(productId, variantLabel, options);
      return;
    }
    const product = products.find((p) => p.id === productId);
    const maxStock = product ? product.stock : 99;
    // Wholesale never goes below its minimum; its price per piece follows the quantity
    const min = product && productTypeOf(product) === 'WHOLESALE' ? product.typeDetails?.minOrderQty || 1 : 1;
    const qty = Math.max(min, Math.min(maxStock, quantity));
    setCart((prev) =>
      prev.map((item) => {
        if (!sameLine(item, productId, variantLabel, options)) return item;
        if (!product) return { ...item, quantity: qty };
        const v = hasVariants(product) ? findVariant(product, variantLabel) : undefined;
        const priced = linePrice(product, variantPrice(product.price, v), qty, item.options);
        return { ...item, quantity: qty, ...('price' in priced ? { price: priced.price } : {}) };
      })
    );
  };

  const clearCart = () => {
    setCart([]);
    setAppliedCoupon(null);
  };

  // Bundles: asked for when a product page or the cart needs them, at most once a minute
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const bundlesAskedAt = useRef(0);
  const loadBundles = useCallback(() => {
    if (Date.now() - bundlesAskedAt.current < 60_000) return;
    bundlesAskedAt.current = Date.now();
    fetch('/api/bundles')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('not loaded'))))
      .then((d) => setBundles(Array.isArray(d?.bundles) ? d.bundles : []))
      .catch(() => {
        bundlesAskedAt.current = 0;
      });
  }, []);
  const cartFilled = cart.length > 1 || cart.some((i) => i.quantity > 1);
  useEffect(() => {
    if (cartFilled) loadBundles();
  }, [cartFilled, loadBundles]);
  const cartSellers = cart.map((i) => products.find((p) => p.id === i.productId)?.sellerId || 'house');
  const inBundles = bundleSavings(
    cart.map((i, n) => ({ productId: i.productId, sellerId: cartSellers[n], variant: i.variantLabel, quantity: i.quantity, price: i.price, productType: i.productType })),
    bundles
  );

  const codeLines = cart.map((i, n) => ({ sellerId: cartSellers[n], amount: i.price * i.quantity - inBundles.offs[n] }));
  const couponProblem = appliedCoupon ? codeProblem(appliedCoupon, codeLines) : '';
  const couponAmount = appliedCoupon ? codeDiscount(appliedCoupon, codeLines) : 0;

  const applyCouponCode: StoreContextValue['applyCouponCode'] = async (rawCode) => {
    const clean = cleanCode(rawCode);
    if (!clean) return { success: false, message: 'Please type your code first.' };
    if (codesOff) return { success: false, message: 'Discount codes are switched off for now.' };
    // The welcome offer (first order only; the server checks that) works like a percentage coupon
    const welcome = welcomeOf(settings);
    const welcomeCoupon: Coupon | null =
      welcome.enabled && clean === String(welcome.code).toUpperCase()
        ? {
            id: 'welcome-offer',
            code: clean,
            type: 'PERCENTAGE',
            value: welcome.percent,
            maxDiscount: welcome.maxDiscount,
            active: true,
            createdAt: '',
          }
        : null;
    let found = welcomeCoupon || coupons.find((c) => c.code.toUpperCase() === clean && c.active) || null;
    if (!found) {
      // Not a store code: perhaps a seller's own code
      try {
        const res = await fetch('/api/codes/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: clean }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.code) return { success: false, message: data.error || 'Invalid or expired promotional code.' };
        found = { ...data.code, id: `seller-${data.code.code}`, createdAt: '' } as Coupon;
      } catch {
        return { success: false, message: 'No internet connection. Please try the code again.' };
      }
    }
    const problem = codeProblem(found, codeLines);
    if (problem) return { success: false, message: problem };
    setAppliedCoupon(found);
    return { success: true, message: `Code ${found.code} applied${found.sellerId && found.shopName ? ` to products from "${found.shopName}"` : ''}.` };
  };

  const removeCoupon = () => setAppliedCoupon(null);

  const toggleWishlist = (productId: string) => {
    setWishlist((prev) => {
      if (prev.includes(productId)) {
        showToast('Removed from saved pieces.');
        return prev.filter((id) => id !== productId);
      }
      showToast('Saved to wishlist.');
      return [...prev, productId];
    });
  };

  // Audit Log Helper
  // Only the latest entries, and only while they are on the screen: finding them reads the whole log, which grows with every product save
  useEffect(() => {
    if (!auditLogOpen || !authReady || !firebaseUser || !isAdmin || SELLER_PORTAL) return;
    return onSnapshot(
      query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as AuditLog);
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setAuditLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
    );
  }, [auditLogOpen, authReady, firebaseUser?.uid, isAdmin]);

  const recordAuditLog = async (action: string, resource: string, details?: string) => {
    if (!auth.currentUser || !isAdmin) return;
    const logId = sanitizeDocId(`log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    const entry: AuditLog = {
      id: logId,
      actorUid: auth.currentUser.uid,
      actorName: (userProfile?.name || auth.currentUser.email || 'Admin').slice(0, 110),
      action: action.slice(0, 115),
      resource: resource.slice(0, 115),
      ...(details ? { details: details.slice(0, 1950) } : {}),
      createdAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'audit_logs', logId), entry);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `audit_logs/${logId}`);
    }
  };

  // Notification Helper
  const pushNotification = async (
    type: StoreNotification['type'],
    title: string,
    message: string
  ) => {
    if (!auth.currentUser) return;
    const notifId = sanitizeDocId(`notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    const notif: StoreNotification = {
      id: notifId,
      userId: auth.currentUser.uid,
      type,
      title: title.slice(0, 150),
      message: message.slice(0, 580),
      read: false,
      createdAt: new Date().toISOString(),
    };
    try {
      // At most 2 seconds: Firebase answers only when it has a connection, and the order page (or a sent
      // message) must not wait for this notice. Without a connection it is written later.
      const saved = setDoc(doc(db, 'notifications', notifId), notif);
      saved.catch(() => {});
      await Promise.race([saved, new Promise((r) => setTimeout(r, 2000))]);
    } catch (err) {
      console.warn('Could not persist notification:', err);
    }
  };

  // Place Order Flow (Revalidating prices & stock against trusted catalog records)
  // Place Order Flow (Server-Side Atomic Order Placement & Stock Revalidation)
  // The same order sent again (no answer, a second tap) keeps its key for half an hour: the server then returns the order
  // that was already saved instead of making a second one (server/checkoutOnce.ts)
  const checkoutKeyRef = useRef<{ what: string; key: string; at: number } | null>(null);
  const checkoutKeyFor = (what: string) => {
    let k = checkoutKeyRef.current;
    try {
      k = k || JSON.parse(sessionStorage.getItem('checkout_key') || 'null');
    } catch {}
    if (!k || k.what !== what || Date.now() - k.at > 30 * 60_000) {
      k = { what, key: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''), at: Date.now() };
      try {
        sessionStorage.setItem('checkout_key', JSON.stringify(k));
      } catch {}
    }
    checkoutKeyRef.current = k;
    return k.key;
  };
  const forgetCheckoutKey = () => {
    checkoutKeyRef.current = null;
    try {
      sessionStorage.removeItem('checkout_key');
    } catch {}
  };
  /** The server went off while the order was on its way: a try hours later must still carry the same key,
   *  because the order's number comes from it (server/checkoutOnce.ts), so one order can never become two */
  const holdCheckoutKey = () => {
    const k = checkoutKeyRef.current;
    if (!k) return;
    k.at = Date.now() + 24 * 3600_000;
    try {
      sessionStorage.setItem('checkout_key', JSON.stringify(k));
    } catch {}
  };
  const placeOrder: StoreContextValue['placeOrder'] = async (payload) => {
    const destCountryIso = (payload.destCountryIso || 'PK').toUpperCase();
    const isDomestic = destCountryIso === 'PK';

    // Strict validation: Reject COD outside Pakistan
    if (payload.paymentMethod === 'COD' && !isDomestic) {
      throw new Error('Cash on Delivery (COD) is strictly restricted to Pakistan domestic destinations.');
    }

    // Call server-side /api/orders/create endpoint with optional auth token
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    const items = cart.map((i) => ({ productId: i.productId, quantity: i.quantity, variant: i.variantLabel, ...(i.options ? { options: i.options } : {}) }));
    const what = JSON.stringify([auth.currentUser?.uid || '', items, payload.customerPhone, payload.shippingAddressSummary, payload.city, payload.paymentMethod, payload.paymentReference || '']);
    const send = () => fetch('/api/orders/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        items,
        checkoutKey: checkoutKeyFor(what),
        // The total on the page: the server never makes the order for more without asking
        agreedTotal: (payload as any).agreedTotal,
        // Only a code whose discount is in the total the customer sees
        couponCode: appliedCoupon && !couponProblem ? appliedCoupon.code : undefined,
        referralCode: getReferralCode() || undefined,
        // which ad / channel brought this customer (Traffic & Conversion → ads and ROAS)
        attribution: getAttribution(),
        useReferralCredit: (payload as any).useReferralCredit === true,
        customerName: payload.customerName,
        customerPhone: payload.customerPhone,
        customerEmail: payload.customerEmail,
        // The server checks it again by the delivery country's rules (src/services/intlAddress.ts)
        shippingAddress: {
          line1: payload.shippingAddressSummary,
          line2: payload.addressLine2 || '',
          city: payload.city || payload.district || '',
          district: payload.district,
          tehsil: payload.tehsil,
          state: payload.stateProvince || '',
          postalCode: payload.postalCode || '',
          country: payload.countryName || (isDomestic ? 'Pakistan' : destCountryIso),
          countryIso: destCountryIso,
        },
        paymentMethod: payload.paymentMethod,
        // Online payment: which gateway (Tazapay / Verifone / Payoneer) the customer picked
        cardGateway: (payload as any).cardGateway || undefined,
        // Courier the customer chose; the server prices its delivery charge again
        deliveryCourier: (payload as any).deliveryCourier || undefined,
        tid: payload.paymentReference,
        notes: payload.notes,
        destCountryIso,
      }),
    });

    let orderRes = await send();
    // The server is off (the answer may not even be JSON). The order may have reached it in its last second.
    if (noteAnswer(orderRes, true)) {
      holdCheckoutKey();
      throw new Error(ORDER_INTERRUPTED);
    }
    let resData = await orderRes.json();
    if (resData.code === 'ORDER_KEY_USED') {
      // This key belongs to an order that was cancelled meanwhile: this is a new order
      forgetCheckoutKey();
      orderRes = await send();
      resData = await orderRes.json();
    }
    if (!orderRes.ok) {
      if (resData.code === 'PRICE_HIGHER') throw Object.assign(new Error(resData.error), { newTotal: Number(resData.total) || 0 });
      if (resData.codeRefused) {
        // The code stopped working meanwhile: it is taken off, so the page shows the real total before the next try
        setAppliedCoupon(null);
        throw Object.assign(new Error(`${resData.codeRefused} It was taken off and no order was placed. Please look at the new total and order again.`), { codeRefused: true });
      }
      // The amount is above what Cash on Delivery takes: the reason is shown as it is (src/services/codLimit.ts)
      if (resData.code === 'COD_LIMIT') throw Object.assign(new Error(resData.error), { codLimit: true });
      throw new Error(resData.error || 'Failed to place order.');
    }

    forgetCheckoutKey();
    // The store database was busy: the order is saved on the store's server and confirmed shortly
    if (resData.queued && resData.message) showToast(resData.message);
    const createdOrder: Order = resData.order;
    // A cart with items from several sellers becomes one order per seller
    const splitOrders: Order[] = Array.isArray(resData.orders) && resData.orders.length > 0 ? resData.orders : [createdOrder];

    // Persist guest tracking credentials in localStorage so guests can track anytime
    if (resData.orderAccessToken) {
      try {
        localStorage.setItem(
          'atelier_latest_order',
          JSON.stringify({
            orderNumber: createdOrder.orderNumber,
            orderAccessToken: resData.orderAccessToken,
          })
        );
      } catch {}
    }

    // Update local state with the authoritative server-created orders
    setOrders((prev) => {
      const fresh = splitOrders.filter((n) => !prev.some((o) => o.id === n.id || o.orderNumber === n.orderNumber));
      return fresh.length ? [...fresh, ...prev] : prev;
    });

    // Notify user of order submission
    const grandTotal = splitOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    // Meta Pixel purchase (an unpaid card order is not a purchase yet)
    const gaItems = cart.map(gaItem);
    ga4.addShippingInfo(gaItems, String((payload as any).deliveryCourier || payload.shippingMethodId || 'standard'));
    ga4.addPaymentInfo(gaItems, String(payload.paymentMethod || ''));
    if (String((createdOrder as any)?.paymentMethod || '').toUpperCase() !== 'CARD') {
      metaPixel.purchase(String(createdOrder?.orderNumber || ''), grandTotal, cart.map((i) => i.productId));
      tiktokPixel.purchase(String(createdOrder?.orderNumber || ''), grandTotal, cart.map((i) => i.productId));
      // GA4: one purchase per order number (several sellers' orders are one checkout)
      ga4.purchase(String(createdOrder?.orderNumber || ''), grandTotal, Number(payload.shippingFee) || 0, gaItems);
    }
    await pushNotification(
      'NEW_ORDER',
      `Order ${splitOrders.map((o) => o.orderNumber).join(', ')} Recorded`,
      `${payload.customerName} submitted an order for ${settings.currency} ${grandTotal.toLocaleString()}.`
    );

    clearCart();
    return { ...createdOrder, splitOrders, orderAccessToken: resData.orderAccessToken, paymentUrl: resData.paymentUrl || undefined };
  };

  // Verify Manual Payment Workflow (Admin Only, Server and Local State Synchronized)
  const verifyManualPayment = async (orderId: string, action: 'APPROVE' | 'REJECT', note?: string) => {
    const target = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!target) return;

    if (!isAdmin) {
      showToast('Unauthorized: Only authorized administrators may verify manual payments.');
      return;
    }

    const actor = userProfile?.name || firebaseUser?.email || 'Administrator';

    // Synchronize with server verification endpoint
    let serverVerification: any = null;
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const srvRes = await fetch('/api/admin/verify-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orderId: target.id,
          orderNumber: target.orderNumber,
          action,
          customerEmail: target.customerEmail,
          note,
          currentPaymentStatus: target.paymentStatus,
          currentOrderStatus: target.status,
        }),
      });

      const resJson = await srvRes.json();
      if (!srvRes.ok) {
        showToast(resJson.error || 'Payment verification rejected by server.');
        return;
      }
      serverVerification = resJson.verification;
    } catch (err: any) {
      showToast(err?.message || 'Failed to reach payment verification server.');
      return;
    }

    const now = serverVerification?.verifiedAt || new Date().toISOString();
    const nextPaymentStatus: PaymentStatus = serverVerification?.newPaymentStatus || (action === 'APPROVE' ? 'PAID' : 'FAILED');
    const nextOrderStatus: OrderStatus = serverVerification?.newOrderStatus || (action === 'APPROVE' ? 'CONFIRMED' : 'CANCELLED');

    let approvedReceiptHtml = target.paymentReceiptEmailHtml || '';
    let approvedSubject = target.paymentReceiptEmailSubject || `Payment Received: Order #${target.orderNumber} | ${settings.storeName || 'Store'}`;

    if (action === 'APPROVE') {
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
        const mailRes = await fetch('/api/email/send-payment-receipt', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            toEmail: target.customerEmail,
            customerName: target.customerName,
            orderNumber: target.orderNumber,
            storeName: settings.storeName || 'Store',
            paymentMethod: target.paymentMethod,
            paymentSubMethod: target.paymentSubMethod,
            paymentReference: target.paymentReference || 'Bank / Wallet Reconciled',
            totalAmount: target.total,
            currency: target.currency || settings.currency,
            items: [],
            shippingAddress: target.shippingAddressSummary,
            district: target.district,
            tehsil: target.tehsil,
          }),
        });
        if (mailRes.ok) {
          const mailData = await mailRes.json();
          approvedReceiptHtml = mailData.htmlPreview || '';
          if (mailData.subject) approvedSubject = mailData.subject;
        }
      } catch (e) {
        console.warn('Failed to send verified receipt email:', e);
      }
    }

    const updatedOrder: Order = {
      ...target,
      paymentStatus: nextPaymentStatus,
      status: nextOrderStatus,
      paymentVerifiedBy: serverVerification?.verifiedBy || actor,
      paymentVerifiedAt: now,
      paymentVerificationNote: serverVerification?.note || note || (action === 'APPROVE' ? 'Payment verified in bank ledger.' : 'Transaction ID not recognized or funds unreceived.'),
      paymentReceiptEmailSent: action === 'APPROVE' ? true : target.paymentReceiptEmailSent,
      paymentReceiptEmailSentAt: action === 'APPROVE' ? now : target.paymentReceiptEmailSentAt,
      paymentReceiptEmailSubject: action === 'APPROVE' ? approvedSubject : target.paymentReceiptEmailSubject,
      paymentReceiptEmailRecipient: target.customerEmail,
      paymentReceiptEmailHtml: approvedReceiptHtml || target.paymentReceiptEmailHtml,
      updatedAt: now,
    };

    if (firebaseUser && isAdmin) {
      try {
        // The server already saved status, payment and stock; only the receipt details are added here
        if (action === 'APPROVE') {
          await updateDoc(doc(db, 'orders', target.id), {
            paymentReceiptEmailSent: true,
            paymentReceiptEmailSentAt: now,
            paymentReceiptEmailSubject: approvedSubject,
            paymentReceiptEmailRecipient: target.customerEmail,
            paymentReceiptEmailHtml: approvedReceiptHtml || target.paymentReceiptEmailHtml || '',
            updatedAt: now,
          });
        }
        await recordAuditLog(
          action === 'APPROVE' ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED',
          `Order:${target.orderNumber}`,
          `Payment verified as ${nextPaymentStatus} by ${actor}. Ref: ${target.paymentReference || 'N/A'}`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${target.id}`);
      }
    } else {
      setOrders((prev) => prev.map((o) => (o.id === target.id ? updatedOrder : o)));
    }

    showToast(
      action === 'APPROVE'
        ? `Payment for Order ${target.orderNumber} VERIFIED and confirmed.`
        : `Payment for Order ${target.orderNumber} REJECTED.`
    );
  };

  // Admin Update Shipping Quote Workflow for International Orders
  const updateShippingQuote = async (
    orderId: string,
    payload: {
      quoteAmount: number;
      quoteCourier: string;
      quoteEstimatedDays: string;
      quoteCustomsMode: 'DAP' | 'DDP' | 'NOT_APPLICABLE';
      quoteAdminNotes?: string;
    }
  ) => {
    const target = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!target) return;

    const updatedTotal = Number(((target.subtotal || 0) - (target.discount || 0) + payload.quoteAmount).toFixed(2));
    const nowIso = new Date().toISOString();
    const expiryIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const updatedOrder: Order = {
      ...target,
      status: 'QUOTE_READY',
      shippingFee: payload.quoteAmount,
      total: updatedTotal,
      quoteAmount: payload.quoteAmount,
      quoteCourier: payload.quoteCourier,
      quoteEstimatedDays: payload.quoteEstimatedDays,
      quoteCustomsMode: payload.quoteCustomsMode,
      quoteAdminNotes: payload.quoteAdminNotes,
      quoteExpiresAt: expiryIso,
      shippingCalculationSnapshot: {
        destCountryIso: target.destCountryIso || 'US',
        destZoneName: 'Manual Freight Quotation',
        carrier: payload.quoteCourier,
        actualWeightKg: target.shippingCalculationSnapshot?.actualWeightKg || 1.0,
        volumetricWeightKg: target.shippingCalculationSnapshot?.volumetricWeightKg || 1.0,
        billableWeightKg: target.shippingCalculationSnapshot?.billableWeightKg || 1.0,
        baseFee: payload.quoteAmount,
        additionalWeightFee: 0,
        freeShippingApplied: false,
        finalShippingFee: payload.quoteAmount,
        currency: target.currency || 'PKR',
        customsMode: payload.quoteCustomsMode,
        customsNotice: `International Freight: ${payload.quoteCustomsMode}. Valid for 7 days until ${expiryIso.slice(0, 10)}.`,
        estimatedDelivery: payload.quoteEstimatedDays,
        requiresManualQuote: true,
        calculatedAt: nowIso,
      },
      updatedAt: nowIso,
    };

    if (firebaseUser && isAdmin) {
      try {
        await setDoc(doc(db, 'orders', target.id), toPublicOrder(updatedOrder));
        await recordAuditLog(
          'SHIPPING_QUOTE_ISSUED',
          `Order:${target.orderNumber}`,
          `Issued freight quote: PKR ${payload.quoteAmount} via ${payload.quoteCourier} (${payload.quoteCustomsMode})`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${target.id}`);
      }
    } else {
      setOrders((prev) => prev.map((o) => (o.id === target.id ? updatedOrder : o)));
    }

    showToast(`Shipping quote issued for Order ${target.orderNumber}. Client can now accept and pay.`);
  };

  // Client Accept or Reject Shipping Quote Workflow (Trusted Server Validation & Expiry Enforcement)
  const acceptOrRejectShippingQuote = async (orderId: string, accept: boolean) => {
    const target = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!target) return;

    try {
      const resp = await fetch('/api/orders/respond-quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: target.id,
          orderNumber: target.orderNumber,
          currentStatus: target.status,
          quoteExpiresAt: target.quoteExpiresAt,
          action: accept ? 'ACCEPT' : 'REJECT',
          actorUid: firebaseUser?.uid || 'guest-user',
          actorEmail: firebaseUser?.email || target.customerEmail,
        }),
      });

      const resData = await resp.json();

      if (!resp.ok) {
        if (resData.isExpired || resData.rejectedCode === 'QUOTE_EXPIRED') {
          // The server has already saved QUOTE_EXPIRED (and returned the items to stock)
          const expiredOrder: Order = {
            ...target,
            status: 'QUOTE_EXPIRED',
            updatedAt: resData.serverTimestamp || new Date().toISOString(),
          };
          if (firebaseUser && isAdmin) {
            recordAuditLog(
              'QUOTE_EXPIRED',
              `Order:${target.orderNumber}`,
              `Quote expired past deadline ${target.quoteExpiresAt}. Server confirmed expiration.`
            ).catch(() => {});
          }
          setOrders((prev) => prev.map((o) => (o.id === target.id ? expiredOrder : o)));
          showToast(resData.error || 'This freight quote has expired. Please contact concierge for a refreshed quotation.');
          return;
        }
        showToast(resData.error || 'Failed to update quote status.');
        return;
      }

      const updatedOrder: Order = {
        ...target,
        status: resData.newStatus,
        paymentStatus: resData.newPaymentStatus,
        updatedAt: resData.serverTimestamp || new Date().toISOString(),
      };

      // The server has saved the new status (and stock); only update the screen and the log here
      if (!(firebaseUser && isAdmin)) setOrders((prev) => prev.map((o) => (o.id === target.id ? updatedOrder : o)));
      if (firebaseUser && isAdmin) {
        recordAuditLog(
          resData.auditLog?.action || (accept ? 'QUOTE_ACCEPTED' : 'QUOTE_REJECTED'),
          `Order:${target.orderNumber}`,
          resData.auditLog?.details || `Quote ${accept ? 'accepted' : 'declined'} by client.`
        ).catch(() => {});
      }

      showToast(accept ? 'Shipping quote accepted. Please submit advance payment.' : 'Shipping quote declined.');
    } catch (err: any) {
      showToast(err?.message || 'Error processing quote response.');
    }
  };

  // Submit Customer Review
  const submitReview: StoreContextValue['submitReview'] = async (payload) => {
    if (!firebaseUser) {
      showToast('Please sign in with Google to publish a verified review.');
      return;
    }
    const revId = sanitizeDocId(`rev-${Date.now()}`);
    const newReview: Review = {
      id: revId,
      productId: payload.productId,
      productName: payload.productName.slice(0, 190),
      userId: firebaseUser.uid,
      authorName: (userProfile?.name || firebaseUser.displayName || 'Verified Client').slice(0, 110),
      rating: Math.min(5, Math.max(1, Math.round(payload.rating))),
      title: payload.title.slice(0, 150),
      comment: payload.comment.slice(0, 1900),
      // Shown after an admin approves it; only reviews from delivered orders are "verified"
      // (firestore.rules enforces both)
      verifiedPurchase: false,
      status: 'PENDING',
      helpfulCount: 0,
      createdAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'reviews', revId), newReview);
      showToast('Thank you. Your review will appear once the store has checked it.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `reviews/${revId}`);
    }
  };

  // Admin & AI: Save or Create Product
  const saveProduct: StoreContextValue['saveProduct'] = async (input, actionLabel) => {
    const existingProd = input.id ? products.find((p) => p.id === input.id) : undefined;
    const prodId = existingProd?.id || sanitizeDocId(input.id || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`);
    const now = new Date().toISOString();

    const cleanProduct: Product = {
      id: prodId,
      sku: sanitizeSku(input.sku || existingProd?.sku || `SKU-${Date.now().toString().slice(-5)}`),
      name: (input.name || existingProd?.name || 'Untitled Product').slice(0, 195),
      slug: sanitizeSlug(input.slug || input.name || existingProd?.slug || prodId),
      shortDescription: (
        input.shortDescription ??
        existingProd?.shortDescription ??
        ''
      ).slice(0, 490),
      description: (
        input.description ??
        existingProd?.description ??
        ''
      ).slice(0, 4900),
      price: Math.max(0, Number(input.price ?? existingProd?.price ?? 0)),
      // No invented "was" price: only show a crossed-out price when the admin sets one
      compareAtPrice: Math.max(
        0,
        Number(('compareAtPrice' in input ? input.compareAtPrice : existingProd?.compareAtPrice) ?? 0) || 0
      ),
      stock: Math.max(0, Math.round(Number(input.stock ?? existingProd?.stock ?? 15))),
      reservedStock: Math.max(0, Math.round(Number(input.reservedStock ?? existingProd?.reservedStock ?? 0))),
      lowStockThreshold: Math.max(
        1,
        Math.round(Number(input.lowStockThreshold ?? existingProd?.lowStockThreshold ?? 5))
      ),
      category: (input.category || existingProd?.category || 'General').slice(0, 75),
      subcategory: (input.subcategory || existingProd?.subcategory || 'Standard').slice(0, 75),
      brand: (input.brand || existingProd?.brand || settings.storeName || 'Store Brand').slice(0, 75),
      status: input.status || existingProd?.status || 'ACTIVE',
      featured: Boolean(input.featured ?? existingProd?.featured ?? false),
      bestSeller: Boolean(input.bestSeller ?? existingProd?.bestSeller ?? false),
      newArrival: Boolean(input.newArrival ?? existingProd?.newArrival ?? true),
      seoTitle: (input.seoTitle ?? existingProd?.seoTitle ?? `${input.name} | ${settings.storeName || 'Store'}`).slice(0, 155),
      seoDescription: (
        input.seoDescription ??
        existingProd?.seoDescription ??
        (input.shortDescription || `Discover ${input.name} from ${settings.storeName || 'our store'}.`)
      ).slice(0, 310),
      seoKeywords: (
        input.seoKeywords ??
        existingProd?.seoKeywords ??
        `${input.category?.toLowerCase() || 'product'}, ${settings.storeName?.toLowerCase() || 'store'}`
      ).slice(0, 390),
      primaryImage: (input.primaryImage || existingProd?.primaryImage || '').slice(0, 980),
      rating: Number(input.rating ?? existingProd?.rating ?? 5.0),
      reviewCount: Math.round(Number(input.reviewCount ?? existingProd?.reviewCount ?? 0)),
      weightKg: Number(input.weightKg ?? existingProd?.weightKg ?? 0.8),
      dimensions: (input.dimensions || existingProd?.dimensions || '30cm x 20cm x 10cm').slice(0, 95),
      // A marketplace seller's product stays theirs when the store edits it
      ...((input.sellerId ?? existingProd?.sellerId)
        ? {
            sellerId: (input.sellerId ?? existingProd?.sellerId) as string,
            sellerName: ((input.sellerName ?? existingProd?.sellerName) || '') as string,
          }
        : {}),
      createdAt: existingProd?.createdAt || now,
      updatedAt: now,
    };

    // An existing product: only what this save changes is written. Everything else (more pictures, sizes,
    // specifications, country, shipping, sale price, locks, stock sold in the meantime) stays as it is saved.
    const changes: Partial<Product> = existingProd ? { id: prodId, updatedAt: now } : cleanProduct;
    if (existingProd) {
      for (const k of Object.keys(cleanProduct) as (keyof Product)[]) {
        // the shop's short list does not have this text: not known here is not the same as empty
        if (existingProd[k] === undefined && input[k] === undefined && isShortCopy(existingProd)) continue;
        if (JSON.stringify(cleanProduct[k]) !== JSON.stringify(existingProd[k])) Object.assign(changes, { [k]: cleanProduct[k] });
      }
    }

    // Admin-only supplier/cost data lives in product_private/{id}, never on the public product
    const existingPrivate = productPrivate[prodId];
    const pickNumber = (v: unknown) =>
      v === undefined || v === null || v === '' || isNaN(Number(v)) ? undefined : Math.max(0, Number(v));
    const privateFields: ProductPrivate = { productId: prodId, updatedAt: now };
    const supplierText = (k: 'supplierName' | 'supplierProductUrl' | 'supplierSku', fallback: string, max: number) => {
      const v = input[k] ?? existingPrivate?.[k] ?? (existingProd ? undefined : fallback);
      if (v !== undefined) privateFields[k] = String(v).slice(0, max);
    };
    supplierText('supplierName', 'Own Stock', 200);
    supplierText('supplierProductUrl', '', 1000);
    supplierText('supplierSku', '', 100);
    const supplierCost = pickNumber(input.supplierCostPrice ?? existingPrivate?.supplierCostPrice);
    if (supplierCost !== undefined) privateFields.supplierCostPrice = supplierCost;
    const costPrice = pickNumber(input.costPrice ?? existingPrivate?.costPrice);
    if (costPrice !== undefined) privateFields.costPrice = costPrice;

    const fullProduct: Product = mergeProductPrivate({ ...existingProd, ...cleanProduct }, privateFields);

    // Always update local reactive state and localStorage immediately
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === prodId || p.sku.toLowerCase() === cleanProduct.sku.toLowerCase());
      return exists
        ? prev.map((p) => (p.id === prodId ? { ...p, ...changes } : p.sku.toLowerCase() === cleanProduct.sku.toLowerCase() ? { ...p, ...cleanProduct } : p))
        : [cleanProduct, ...prev];
    });
    setProductPrivate((prev) => ({ ...prev, [prodId]: { ...prev[prodId], ...privateFields } }));

    // Persist through the server (it splits public and private data)
    (async () => {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      fetch('/api/catalog/products/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ...changes, ...privateFields }),
      }).catch(() => {});
    })();

    if (firebaseUser && isAdmin) {
      try {
        // "merge": a plain setDoc replaces the whole record, and every field not named here would be gone
        await setDoc(doc(db, 'products', prodId), changes, { merge: true });
        await setDoc(doc(db, 'product_private', prodId), privateFields, { merge: true });
      } catch (error) {
        // e.g. a download product, whose record only the server may write: the save above has done it
        console.warn(`Firestore saveProduct sync error for ${prodId}:`, error);
      }
      try {
        await recordAuditLog(
          actionLabel || (existingProd ? 'PRODUCT_UPDATED' : 'PRODUCT_CREATED'),
          `Product:${cleanProduct.sku}`,
          `${cleanProduct.name} (PKR ${cleanProduct.price}, Stock: ${cleanProduct.stock})`
        );
        // Alert only when stock newly drops to the threshold, not on every save of an already-low product
        const lowAt = cleanProduct.lowStockThreshold || 5;
        const wasAlreadyLow = existingProd ? existingProd.stock <= lowAt : false;
        if (cleanProduct.status === 'ACTIVE' && cleanProduct.stock <= lowAt && !wasAlreadyLow) {
          await pushNotification(
            'LOW_STOCK',
            `Low Stock Alert: ${cleanProduct.name}`,
            `SKU ${cleanProduct.sku} has ${cleanProduct.stock} units remaining.`
          );
        }
      } catch (error) {
        console.warn(`Audit log for ${prodId} failed:`, error);
      }
    }

    return fullProduct;
  };

  // Bulk import products atomically (Persists to React state, localStorage, server disk, & Firestore)
  const importProductsBatch: StoreContextValue['importProductsBatch'] = async (items) => {
    if (!items || items.length === 0) return { count: 0 };

    // Supplier/cost columns from the CSV stay admin-only (product_private)
    const splitItems = items
      .filter((p) => p && p.id)
      .map((p) => ({ id: p.id, ...splitProductPrivate(p) }));

    // 1. Update React state immediately with deduplication
    setProducts((prev) => {
      const map = new Map<string, Product>();
      prev.forEach((p) => {
        if (p && p.id) map.set(p.id, p);
      });
      splitItems.forEach((s) => {
        map.set(s.id, { ...map.get(s.id), ...(s.publicData as Product) });
      });
      return Array.from(map.values());
    });

    // 2. Persist through the server in chunks: a Firestore batch holds at most 500 writes and
    // each product needs up to 3 (public doc, cleanup, private doc)
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const CHUNK = 100;
      for (let i = 0; i < items.length; i += CHUNK) {
        await fetch('/api/catalog/products/batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ products: items.slice(i, i + CHUNK) }),
        });
      }
    } catch (err) {
      console.warn('Server catalog batch error:', err);
    }

    // 3. Extract and register any new categories from imported products
    const uniqueCategories = Array.from(new Set(items.map((i) => i.category).filter(Boolean)));
    const newCategoryObjects: Category[] = [];
    uniqueCategories.forEach((catName) => {
      const existing = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
      if (!existing) {
        const slug = sanitizeSlug(catName);
        const newCat: Category = {
          id: sanitizeDocId(`cat-${slug}`),
          name: catName,
          slug,
          description: `Curated collections for ${catName}.`,
          productCount: items.filter((i) => i.category.toLowerCase() === catName.toLowerCase()).length,
        };
        newCategoryObjects.push(newCat);
      }
    });

    if (newCategoryObjects.length > 0) {
      setCategories((prev) => [...prev, ...newCategoryObjects]);
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
        await fetch('/api/catalog/categories/save', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ categories: newCategoryObjects }),
        });
      } catch {}
    }

    // 4. If logged in with admin privileges, sync to Firestore
    // Written with the admin's own sign-in, so the catalog saves even when the server has no
    // Firebase admin credentials. Each product takes up to 2 writes; a batch allows 500.
    let failed = 0;
    let lastError: unknown = null;
    if (firebaseUser && isAdmin) {
      const now = new Date().toISOString();
      const BATCH = 200;
      for (let i = 0; i < splitItems.length; i += BATCH) {
        const chunk = splitItems.slice(i, i + BATCH);
        try {
          const batch = writeBatch(db);
          for (const s of chunk) {
            // "merge": what the file does not mention (more pictures, sizes, specifications) stays
            batch.set(doc(db, 'products', s.id), s.publicData, { merge: true });
            if (s.privateData) batch.set(doc(db, 'product_private', s.id), { ...s.privateData, updatedAt: now }, { merge: true });
          }
          await batch.commit();
        } catch (err) {
          // One invalid product fails the whole batch: retry this chunk one by one
          for (const s of chunk) {
            try {
              await setDoc(doc(db, 'products', s.id), s.publicData, { merge: true });
              if (s.privateData) await setDoc(doc(db, 'product_private', s.id), { ...s.privateData, updatedAt: now }, { merge: true });
            } catch (itemErr) {
              failed++;
              lastError = itemErr;
              console.warn(`Product ${s.id} could not be saved:`, itemErr);
            }
          }
        }
      }
      if (failed === splitItems.length && splitItems.length > 0) {
        throw new Error(`No products were saved (${(lastError as any)?.message || 'permission error'}).`);
      }
    }

    return { count: items.length - failed };
  };

  // Delete Product
  const removeProduct = async (productId: string) => {
    const target = products.find((p) => p.id === productId);
    setProducts((prev) => {
      const next = prev.filter((p) => p.id !== productId);
      try {
        localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

    // Remove from server disk storage
    (async () => {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      fetch(`/api/catalog/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      }).catch(() => {});
    })();

    if (firebaseUser && isAdmin) {
      try {
        await deleteDoc(doc(db, 'products', productId));
        await deleteDoc(doc(db, 'product_private', productId)).catch(() => {});
        await recordAuditLog(
          'PRODUCT_DELETED',
          `Product:${target?.sku || productId}`,
          `Deleted product ${target?.name || productId}`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
      }
    }
  };

  // Delete many products at once: Firestore batches of 200 products (public + private doc each)
  const removeProductsBatch = async (productIds: string[]) => {
    const ids = Array.from(new Set(productIds.filter(Boolean)));
    if (ids.length === 0) return { count: 0 };
    if (!firebaseUser || !isAdmin) throw new Error('Deleting products requires an admin sign-in.');
    let deleted = 0;
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, 'products', id));
        batch.delete(doc(db, 'product_private', id));
      }
      await batch.commit();
      deleted += chunk.length;
      // The shop's own copy does not see a deletion by itself until its next full read
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
        await fetch('/api/catalog/products/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ ids: chunk }),
        });
      } catch {}
      const removed = new Set(chunk);
      setProducts((prev) => {
        const next = prev.filter((p) => !removed.has(p.id));
        try {
          localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    }
    recordAuditLog('PRODUCTS_BULK_DELETED', 'Catalog', `Deleted ${deleted} products`).catch(() => {});
    return { count: deleted };
  };

  // Save or Create Category
  const saveCategory: StoreContextValue['saveCategory'] = async (input) => {
    const slug = sanitizeSlug(input.slug || input.name);
    const catId = input.id || sanitizeDocId(`cat-${slug}`);
    const newCat: Category = {
      id: catId,
      name: input.name.slice(0, 95),
      slug,
      description: (input.description || `${input.name} collection.`).slice(0, 580),
      seoTitle: (input.seoTitle || `${input.name} — ${settings.storeName}`).slice(0, 150),
      seoDescription: (input.seoDescription || `Shop ${input.name} online at ${settings.storeName}.`).slice(0, 310),
      productCount: input.productCount ?? products.filter((p) => p.category === input.name).length,
    };

    (async () => {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      fetch('/api/catalog/categories/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ category: newCat }),
      }).catch(() => {});
    })();

    if (firebaseUser && isAdmin) {
      try {
        await setDoc(doc(db, 'categories', catId), newCat);
        await recordAuditLog('CATEGORY_SAVED', `Category:${newCat.slug}`, newCat.name);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `categories/${catId}`);
      }
    } else {
      setCategories((prev) => [newCat, ...prev.filter((c) => c.id !== catId)]);
    }
    return newCat;
  };

  // Inventory Adjustment
  const adjustInventory = async (productId: string, newStock: number, reason = 'Manual Adjustment') => {
    const target = products.find((p) => p.id === productId);
    if (!target) return;
    const clamped = Math.max(0, Math.round(newStock));
    await saveProduct(
      { ...target, stock: clamped },
      `INVENTORY_ADJUSTED (${reason}: ${target.stock} -> ${clamped})`
    );
  };

  // Order Status Update / Cancel (with Stock Restoration) / Refund
  const updateOrderState = async (
    orderId: string,
    status: OrderStatus,
    trackingNumber?: string,
    courierName?: string
  ) => {
    const target = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!target) return;
    const wasAlreadyCancelledOrRefunded =
      target.status === 'CANCELLED' || target.status === 'REFUNDED';

    const paymentStatus =
      status === 'REFUNDED'
        ? 'REFUNDED'
        : status === 'CANCELLED' && target.paymentStatus === 'PAID'
        ? 'REFUND_PENDING'
        : status === 'DELIVERED'
        ? 'PAID'
        : target.paymentStatus;

    const updatedOrder: Order = {
      ...target,
      status,
      paymentStatus,
      ...(trackingNumber !== undefined ? { trackingNumber: trackingNumber.slice(0, 110) } : {}),
      ...(courierName !== undefined ? { courierName: courierName.slice(0, 100) } : {}),
      updatedAt: new Date().toISOString(),
    };

    // The server is the only place that changes an order's status, so status, payment status and
    // stock always change together (cancel/return puts items back, reactivating takes them again).
    // The live order listener then shows the saved result.
    let statusRes: Response;
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      statusRes = await fetch('/api/orders/update-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orderId: target.id,
          orderNumber: target.orderNumber,
          status,
          trackingNumber: trackingNumber !== undefined ? trackingNumber : target.trackingNumber,
          courierName: courierName !== undefined ? courierName : target.courierName,
          reason: status === 'CANCELLED' && !wasAlreadyCancelledOrRefunded ? 'Cancelled by store' : undefined,
        }),
      });
    } catch (err) {
      console.warn('Server order update status error:', err);
      showToast('Could not reach the server. The status was not changed, please try again.');
      return;
    }
    if (!statusRes.ok) {
      const data = await statusRes.json().catch(() => ({}));
      showToast(data?.error || 'The status was not changed. Please try again.');
      return;
    }
    showToast(
      trackingNumber && trackingNumber !== target.trackingNumber
        ? `${target.orderNumber}: ${courierName || ''} tracking ${trackingNumber} save, status ${status}.`
        : `${target.orderNumber}: status ${status} saved.`
    );

    // Admins see the saved order through the live listener; a local copy here could overwrite it
    if (!(firebaseUser && isAdmin)) setOrders((prev) => prev.map((o) => (o.id === target.id ? updatedOrder : o)));
    if (firebaseUser && isAdmin) {
      recordAuditLog(
        `ORDER_${status}`,
        `Order:${target.orderNumber}`,
        `Updated status from ${target.status} to ${status} (Payment: ${paymentStatus})`
      ).catch(() => {});
      if (status === 'REFUNDED') {
        pushNotification(
          'REFUND',
          `Refund Recorded: ${target.orderNumber}`,
          `Order ${target.orderNumber} (PKR ${Math.round(target.total).toLocaleString('en-PK')}) marked as REFUNDED for ${target.customerEmail}.`
        ).catch(() => {});
      }
    }
  };

  // Confirm Order by Customer
  const confirmOrder = async (orderId: string) => {
    const target = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!target) return;
    const now = new Date().toISOString();
    const updatedOrder: Order = {
      ...target,
      status: 'CONFIRMED',
      confirmedByCustomer: true,
      confirmedAt: now,
      confirmedBy: userProfile?.name || userProfile?.email || 'Admin',
      updatedAt: now,
    };

    // Saved by the server only (it takes stock again if the order had been cancelled)
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const confirmRes = await fetch('/api/orders/confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ orderId: target.id, orderNumber: target.orderNumber }),
      });
      if (!confirmRes.ok) {
        const data = await confirmRes.json().catch(() => ({}));
        showToast(data?.error || 'The order was not confirmed. Please try again.');
        return;
      }
    } catch (e) {
      console.warn('Confirm order server request error:', e);
      showToast('Could not reach the server. The order was not confirmed.');
      return;
    }

    // Admins see the saved order through the live listener; a local copy here could overwrite it
    if (!(firebaseUser && isAdmin)) setOrders((prev) => prev.map((o) => (o.id === target.id ? updatedOrder : o)));
    if (firebaseUser && isAdmin) {
      recordAuditLog('ORDER_CONFIRMED', `Order:${target.orderNumber}`, 'Order confirmed - ready to forward to supplier').catch(() => {});
    }
    showToast(`Order #${target.orderNumber} confirmed! Ready for supplier.`);
  };

  // Adds a parcel location / progress line to the customer's tracking history
  const addOrderTrackingEvent = async (orderId: string, location: string, note?: string) => {
    const target = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!target) return false;
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch('/api/orders/tracking-event', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ orderId: target.id, orderNumber: target.orderNumber, location, note }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data?.error || 'The tracking update was not saved.');
        return false;
      }
      showToast(`Order #${target.orderNumber}: the customer can now see this update.`);
      return true;
    } catch {
      showToast('Could not reach the server. The tracking update was not saved.');
      return false;
    }
  };

  // Cancel Fake / Not Responding Order
  const cancelFakeOrder = async (orderId: string, reason?: string) => {
    const target = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!target) return;
    const now = new Date().toISOString();
    const cancelReason = reason || 'Fake / Customer not responding';
    const updatedOrder: Order = {
      ...target,
      status: 'CANCELLED',
      cancellationReason: cancelReason,
      cancelledAt: now,
      updatedAt: now,
    };

    // Saved by the server only (it puts the items back in stock, once)
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const cancelRes = await fetch('/api/orders/cancel-fake', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ orderId: target.id, orderNumber: target.orderNumber, reason: cancelReason }),
      });
      if (!cancelRes.ok) {
        const data = await cancelRes.json().catch(() => ({}));
        showToast(data?.error || 'The order was not cancelled. Please try again.');
        return;
      }
    } catch (e) {
      console.warn('Cancel fake order server request error:', e);
      showToast('Could not reach the server. The order was not cancelled.');
      return;
    }

    // Admins see the saved order through the live listener; a local copy here could overwrite it
    if (!(firebaseUser && isAdmin)) setOrders((prev) => prev.map((o) => (o.id === target.id ? updatedOrder : o)));
    if (firebaseUser && isAdmin) {
      recordAuditLog('ORDER_CANCELLED_FAKE', `Order:${target.orderNumber}`, `Cancelled: ${cancelReason}`).catch(() => {});
    }
    showToast(`Order #${target.orderNumber} cancelled (${cancelReason}).`);
  };

  // Add or Update Order Shipment (Multi-Shipment Dropshipping)
  const addOrUpdateOrderShipment = async (
    orderId: string,
    shipment: Partial<OrderShipment> & { courierName: string; trackingNumber: string }
  ) => {
    const target = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!target) return;
    const now = new Date().toISOString();
    const shpId = shipment.id || `shp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const autoUrl = generateCourierTrackingUrl(shipment.courierName, shipment.trackingNumber);
    const trackingUrl = shipment.trackingUrl && shipment.trackingUrl.trim() ? shipment.trackingUrl.trim() : autoUrl;

    const formattedShipment: OrderShipment = {
      id: shpId,
      supplierName: shipment.supplierName || 'Own Stock',
      itemIds: Array.isArray(shipment.itemIds) ? shipment.itemIds : [],
      courierName: shipment.courierName,
      trackingNumber: shipment.trackingNumber.trim(),
      trackingUrl,
      status: shipment.status || 'SHIPPED',
      updatedAt: now,
    };

    const existingShipments: OrderShipment[] = Array.isArray(target.shipments) ? [...target.shipments] : [];
    const idx = existingShipments.findIndex((s) => s.id === shpId);
    if (idx >= 0) {
      existingShipments[idx] = formattedShipment;
    } else {
      existingShipments.push(formattedShipment);
    }

    // Auto-update order status: SHIPPED when all shipments are shipped/beyond, DELIVERED when all delivered
    let nextStatus: OrderStatus = target.status;
    if (existingShipments.length > 0) {
      const allDelivered = existingShipments.every((s) => s.status === 'DELIVERED');
      const allShippedOrBeyond = existingShipments.every((s) =>
        ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(s.status)
      );
      if (allDelivered) {
        nextStatus = 'DELIVERED';
      } else if (allShippedOrBeyond) {
        nextStatus = 'SHIPPED';
      }
    }

    const updatedOrder: Order = {
      ...target,
      shipments: existingShipments,
      status: nextStatus,
      courierName: existingShipments[0]?.courierName || target.courierName,
      trackingNumber: existingShipments[0]?.trackingNumber || target.trackingNumber,
      ...(nextStatus === 'DELIVERED' ? { paymentStatus: 'PAID' } : {}),
      updatedAt: now,
    };

    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      await fetch('/api/orders/shipments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orderId: target.id,
          orderNumber: target.orderNumber,
          shipment: formattedShipment,
        }),
      });
    } catch (e) {
      console.warn('Server shipment update error:', e);
    }

    if (firebaseUser && isAdmin) {
      try {
        await setDoc(doc(db, 'orders', target.id), toPublicOrder(updatedOrder));
        await recordAuditLog(
          'ORDER_SHIPMENT_UPDATED',
          `Order:${target.orderNumber}`,
          `Shipment ${formattedShipment.courierName} #${formattedShipment.trackingNumber} (${formattedShipment.status})`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${target.id}`);
      }
    } else {
      setOrders((prev) => prev.map((o) => (o.id === target.id ? updatedOrder : o)));
    }
    showToast(`Shipment for #${target.orderNumber} updated!`);
  };

  // Save Coupon
  const saveCoupon: StoreContextValue['saveCoupon'] = async (input) => {
    const coupId = input.id || sanitizeDocId(`coup-${input.code.toLowerCase()}`);
    const cleanCode = input.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 35) || 'PROMO20';
    const newCoupon: Coupon = {
      id: coupId,
      code: cleanCode,
      type: input.type,
      value: Math.max(0, Number(input.value)),
      minCartAmount: Number(input.minCartAmount ?? 100),
      maxDiscount: Number(input.maxDiscount ?? 500),
      ...(input.categoryFilter ? { categoryFilter: input.categoryFilter.slice(0, 90) } : {}),
      usageLimit: Math.round(Number(input.usageLimit ?? 100)),
      usedCount: Math.round(Number(input.usedCount ?? 0)),
      active: input.active ?? true,
      expiresAt: input.expiresAt || '2027-12-31T00:00:00.000Z',
      createdAt: input.createdAt || new Date().toISOString(),
    };

    if (firebaseUser && isAdmin) {
      try {
        await setDoc(doc(db, 'coupons', coupId), newCoupon);
        await recordAuditLog(
          'COUPON_SAVED',
          `Coupon:${cleanCode}`,
          `Type: ${newCoupon.type}, Value: ${newCoupon.value}`
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `coupons/${coupId}`);
      }
    } else {
      setCoupons((prev) => [newCoupon, ...prev.filter((c) => c.id !== coupId)]);
    }
    return newCoupon;
  };

  const deleteCouponById = async (couponId: string) => {
    if (firebaseUser && isAdmin) {
      try {
        await deleteDoc(doc(db, 'coupons', couponId));
        await recordAuditLog('COUPON_DELETED', `Coupon:${couponId}`, 'Removed promotional code');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `coupons/${couponId}`);
      }
    } else {
      setCoupons((prev) => prev.filter((c) => c.id !== couponId));
    }
  };

  // Moderate Review
  const moderateReview = async (reviewId: string, status: Review['status']) => {
    const target = reviews.find((r) => r.id === reviewId);
    if (!target) return;
    const updated: Review = { ...target, status };
    if (firebaseUser && isAdmin) {
      try {
        await setDoc(doc(db, 'reviews', reviewId), updated);
        await recordAuditLog('REVIEW_MODERATED', `Review:${reviewId}`, `Set status to ${status}`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `reviews/${reviewId}`);
      }
    } else {
      setReviews((prev) => prev.map((r) => (r.id === reviewId ? updated : r)));
    }
  };

  // Update Store Settings
  const updateStoreSettings = async (updated: Partial<StoreSettings>) => {
    // Gateway merchant IDs / secret keys are saved only through /api/admin/payment-secrets; the
    // public settings document must never hold them (firestore.rules rejects a save that does)
    const nextSettings = stripPaymentSecrets({
      ...settings,
      ...updated,
      id: 'store_config',
      updatedAt: new Date().toISOString(),
    }) as StoreSettings;
    // Always update local state immediately
    setSettings(nextSettings);
    try {
      localStorage.setItem('atelier_aurelia_store_settings', JSON.stringify(nextSettings));
    } catch {
      // ignore quota errors
    }
    if (!firebaseUser || !isAdmin) {
      showToast('Settings changed in this browser only. Sign in as admin to save them.');
      return;
    }
    try {
      // Firestore rejects undefined values; required text fields must be strings
      const toSave = JSON.parse(JSON.stringify(nextSettings));
      toSave.storeName = String(toSave.storeName || 'My Store');
      toSave.contactEmail = String(toSave.contactEmail || '');
      toSave.currency = String(toSave.currency || 'PKR');
      toSave.taxRate = Number(toSave.taxRate) || 0;
      await setDoc(doc(db, 'settings', 'store_config'), toSave);
      showToast('Store settings saved.');
      recordAuditLog('SETTINGS_UPDATED', 'StoreSettings', JSON.stringify(updated).slice(0, 1900)).catch(() => {});
    } catch (error: any) {
      console.error('Settings save failed:', error);
      showToast(`Settings were not saved: ${error?.message || error}`);
    }
  };

  // Create or Update Long-Running AI Task
  const createOrUpdateAITask: StoreContextValue['createOrUpdateAITask'] = async (taskInput) => {
    const existingTask = aiTasks.find((t) => t.id === taskInput.id);
    const now = new Date().toISOString();
    const taskRecord: AITask = {
      id: sanitizeDocId(taskInput.id),
      actorUid: firebaseUser?.uid || 'admin',
      name: taskInput.name.slice(0, 190),
      toolName: taskInput.toolName.slice(0, 95),
      status: taskInput.status || existingTask?.status || 'RUNNING',
      totalItems: Math.max(0, Math.round(taskInput.totalItems ?? existingTask?.totalItems ?? 1)),
      completedItems: Math.max(
        0,
        Math.round(taskInput.completedItems ?? existingTask?.completedItems ?? 0)
      ),
      failedItems: Math.max(0, Math.round(taskInput.failedItems ?? existingTask?.failedItems ?? 0)),
      ...(taskInput.summary ? { summary: taskInput.summary.slice(0, 1950) } : {}),
      createdAt: existingTask?.createdAt || now,
      updatedAt: now,
    };

    // Always update local reactive state immediately
    setAiTasks((prev) => {
      const exists = prev.some((t) => t.id === taskRecord.id);
      return exists
        ? prev.map((t) => (t.id === taskRecord.id ? taskRecord : t))
        : [taskRecord, ...prev];
    });

    if (firebaseUser && isAdmin) {
      try {
        await setDoc(doc(db, 'ai_tasks', taskRecord.id), taskRecord);
      } catch (error) {
        console.warn(`Firestore createOrUpdateAITask sync error for ${taskRecord.id}:`, error);
      }
    }
    return taskRecord;
  };

  const cancelAITask = async (taskId: string) => {
    const target = aiTasks.find((t) => t.id === taskId);
    if (!target) return;
    await createOrUpdateAITask({
      id: target.id,
      name: target.name,
      toolName: target.toolName,
      status: 'CANCELLED',
      totalItems: target.totalItems,
      completedItems: target.completedItems,
      failedItems: target.failedItems,
      summary: `${target.summary ? `${target.summary} · ` : ''}Cancelled by administrator.`,
    });
    await recordAuditLog('AI_TASK_CANCELLED', `AITask:${target.id}`, target.name);
    showToast(`AI task "${target.name}" cancelled.`);
  };

  const markNotificationRead = async (notificationId: string) => {
    const target = notifications.find((n) => n.id === notificationId);
    if (!target) return;
    if (firebaseUser) {
      try {
        await updateDoc(doc(db, 'notifications', notificationId), { read: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
      }
    } else {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
      );
    }
  };

  // Deletes the given alerts (all read alerts when no ids are passed) in batches
  const deleteNotifications = async (ids?: string[]) => {
    const targets = ids && ids.length > 0 ? ids : notifications.filter((n) => n.read).map((n) => n.id);
    if (targets.length === 0) return;
    const remove = new Set(targets);
    setNotifications((prev) => prev.filter((n) => !remove.has(n.id)));
    if (!firebaseUser) return;
    try {
      for (let i = 0; i < targets.length; i += 400) {
        const batch = writeBatch(db);
        for (const id of targets.slice(i, i + 400)) batch.delete(doc(db, 'notifications', id));
        await batch.commit();
      }
      showToast(`${targets.length} alert${targets.length === 1 ? '' : 's'} delete ho gaye.`);
    } catch (error: any) {
      showToast(`Alerts were not deleted: ${error?.message || error}`);
    }
  };

  // Marks every unread alert as read in batches (a Firestore batch allows 500 writes)
  const markAllNotificationsRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (!firebaseUser) return;
    try {
      for (let i = 0; i < unread.length; i += 400) {
        const batch = writeBatch(db);
        for (const n of unread.slice(i, i + 400)) batch.update(doc(db, 'notifications', n.id), { read: true });
        await batch.commit();
      }
      showToast(`${unread.length} alerts read mark ho gaye.`);
    } catch (error: any) {
      showToast(`Alerts were not updated: ${error?.message || error}`);
    }
  };

  return (
    <StoreContext.Provider
      value={{
        firebaseUser,
        userProfile,
        authReady,
        isAdmin,
        emailVerified,
        signInWithGoogle,
        signUpWithEmail,
        signInWithEmail,
        codeSignIn,
        requestSignInCode,
        signInWithCode,
        resetPassword,
        resendVerificationEmail,
        refreshAccount,
        stepUpOk,
        refreshStepUp,
        signOut,
        products: productsView,
        loadDescriptions,
        categories,
        coupons,
        reviews,
        orders: ordersView,
        auditLogs,
        showAuditLog,
        aiTasks,
        notifications,
        settings,
        cart,
        wishlist,
        appliedCoupon,
        bundles,
        loadBundles,
        bundleUses: inBundles.uses,
        bundleAmount: inBundles.total,
        couponAmount,
        couponProblem,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        applyCouponCode,
        removeCoupon,
        toggleWishlist,
        placeOrder,
        verifyManualPayment,
        updateShippingQuote,
        acceptOrRejectShippingQuote,
        submitReview,
        saveProduct,
        importProductsBatch,
        removeProduct,
        saveCategory,
        adjustInventory,
        updateOrderState,
        confirmOrder,
        cancelFakeOrder,
        addOrderTrackingEvent,
        addOrUpdateOrderShipment,
        saveCoupon,
        deleteCouponById,
        moderateReview,
        updateStoreSettings,
        recordAuditLog,
        createOrUpdateAITask,
        markNotificationRead,
        markAllNotificationsRead,
        deleteNotifications,
        removeProductsBatch,
        selectedAdminProduct,
        setSelectedAdminProduct,
        selectedAdminOrder,
        setSelectedAdminOrder,
        cancelAITask,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

/** The store settings, or null outside StoreProvider (for small shared parts such as the logo) */
export function useOptionalSettings(): StoreSettings | null {
  return useContext(StoreContext)?.settings ?? null;
}
