// Which parts of the admin console each team role may use. Shared by the admin menu (what is shown)
// and the server's requireAdmin (what is allowed), so a hidden section cannot be reached through
// its API either.

export type AdminTab =
  | 'DASHBOARD'
  | 'CATALOG'
  | 'ORDERS'
  | 'COUPONS'
  | 'REVIEWS'
  | 'AI_COMMAND_CENTER'
  | 'AI_TASKS'
  | 'AUDIT_LOGS'
  | 'NOTIFICATIONS'
  | 'SETTINGS'
  | 'SELLERS'
  | 'SELLER_INBOX'
  | 'RETURNS'
  | 'GROWTH'
  | 'TRAFFIC'
  | 'SEO'
  | 'INTEGRATIONS'
  | 'QUESTIONS'
  | 'CONTROL';

// Social media marketing is a separate app now (ai-marketing/, marketing.<domain>)
// INTEGRATIONS (/api/admin/integrations) belongs to no team role: owner and admins only
// CONTROL (/api/admin/control): the owner only; there sections can also be closed for a role (server/functionSwitches.ts)
export const ADMIN_TABS: AdminTab[] = [
  'DASHBOARD', 'CATALOG', 'ORDERS', 'RETURNS', 'GROWTH', 'TRAFFIC', 'SEO', 'INTEGRATIONS', 'COUPONS', 'REVIEWS', 'QUESTIONS',
  'AI_COMMAND_CENTER', 'AI_TASKS', 'AUDIT_LOGS', 'NOTIFICATIONS', 'SETTINGS', 'SELLERS', 'SELLER_INBOX', 'CONTROL',
];

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  PRODUCT_MANAGER: 'Product Manager',
  ORDER_MANAGER: 'Order Manager',
};

/** Sections per role; the owner sees everything, admins everything but Control */
const ROLE_TABS: Record<string, AdminTab[] | 'ALL'> = {
  SUPER_ADMIN: 'ALL',
  ADMIN: 'ALL',
  MANAGER: ['DASHBOARD', 'CATALOG', 'ORDERS', 'RETURNS', 'QUESTIONS', 'REVIEWS', 'NOTIFICATIONS', 'COUPONS', 'GROWTH', 'SEO', 'AI_COMMAND_CENTER'],
  PRODUCT_MANAGER: ['DASHBOARD', 'CATALOG', 'SEO', 'QUESTIONS', 'REVIEWS', 'AI_COMMAND_CENTER'],
  ORDER_MANAGER: ['DASHBOARD', 'ORDERS', 'RETURNS', 'NOTIFICATIONS', 'AI_COMMAND_CENTER'],
};

export function tabsForRole(role?: string | null): AdminTab[] {
  const t = ROLE_TABS[String(role || '').toUpperCase()];
  if (t !== 'ALL') return t || [];
  return String(role).toUpperCase() === 'SUPER_ADMIN' ? ADMIN_TABS : ADMIN_TABS.filter((x) => x !== 'CONTROL');
}

export const roleCanUseTab = (role: string | null | undefined, tab: AdminTab) => tabsForRole(role).includes(tab);

/**
 * The admin section an API path belongs to (null = not limited to one section). Order matters:
 * the first matching prefix wins.
 */
const API_AREAS: Array<[RegExp, AdminTab]> = [
  [/^\/api\/admin\/control(\/|$)/, 'CONTROL'],
  [/^\/api\/admin\/payment-secrets/, 'SETTINGS'],
  [/^\/api\/admin\/(sellers|payouts|seller-list|wallet|shop-designs)(\/|$)/, 'SELLERS'],
  [/^\/api\/admin\/(order-queue|order-chat)(\/|$)/, 'ORDERS'],
  [/^\/api\/orders\/(shipments|tracking-event)(\/|$)/, 'ORDERS'],
  [/^\/api\/admin\/(seller-threads|seller-notices)(\/|$)/, 'SELLER_INBOX'],
  [/^\/api\/admin\/(seller-codes|seller-bundles)(\/|$)/, 'COUPONS'],
  [/^\/api\/admin\/(ads|analytics)(\/|$)/, 'TRAFFIC'],
  [/^\/api\/admin\/seo(\/|$)/, 'SEO'],
  [/^\/api\/admin\/(carts|flash-deal)(\/|$)/, 'GROWTH'],
  [/^\/api\/admin\/daily-video(\/|$)/, 'GROWTH'],
  [/^\/api\/admin\/returns(\/|$)/, 'RETURNS'],
  [/^\/api\/admin\/questions(\/|$)/, 'QUESTIONS'],
  [/^\/api\/admin\/feedback(\/|$)/, 'REVIEWS'],
  [/^\/api\/admin\/products(\/|$)/, 'CATALOG'],
  [/^\/api\/admin\/verify-payment/, 'ORDERS'],
  [/^\/api\/orders\/(update-status|confirm|cancel-fake)/, 'ORDERS'],
  [/^\/api\/email\/(send-payment-receipt|receipt|resend-receipt)/, 'ORDERS'],
  // Courier accounts, bookings and labels (customer names, phones and addresses) live under Orders
  [/^\/api\/couriers(\/|$)/, 'ORDERS'],
  // Adding, changing and deleting products and categories (the public catalog reads are not admin routes)
  [/^\/api\/catalog\/(products|categories)\/(save|batch)(\/|$)/, 'CATALOG'],
  [/^\/api\/catalog\/products\/[^/]+$/, 'CATALOG'],
  // Customers' support messages (name, phone, e-mail) are read and answered under Notifications
  [/^\/api\/helpline\/tickets(\/|$)/, 'NOTIFICATIONS'],
  [/^\/api\/admin\/ai-keys(\/|$)/, 'SETTINGS'],
  // AI helpers: product texts / pictures / CSV rows are catalog work; the assistant is its own section
  [/^\/api\/ai\/(enrich-csv-rows|generate-product-content|generate-product-images)(\/|$)/, 'CATALOG'],
  [/^\/api\/ai\/command(\/|$)/, 'AI_COMMAND_CENTER'],
  // Picture import for products; the store logo / payment QR upload is in Settings
  [/^\/api\/media\/(batch-download|download-and-store)(\/|$)/, 'CATALOG'],
  [/^\/api\/media\/upload(\/|$)/, 'SETTINGS'],
];

/** Owner and admins: every section, including admin routes that belong to no section */
export const hasFullAdminAccess = (role: string | null | undefined) => ROLE_TABS[String(role || '').toUpperCase()] === 'ALL';

export function adminAreaOfPath(path: string): AdminTab | null {
  for (const [re, tab] of API_AREAS) if (re.test(path)) return tab;
  return null;
}
