// People who help a seller with the shop (Seller Center → Helpers). The owner gives a helper one or more of these
// areas. Money, payouts, the profile, discount codes, AI keys and messages with the store stay with the owner.
// Used by the page and by the server (server/shopHelpers.ts), which refuses everything that is not listed there.

export type HelperArea = 'ORDERS' | 'PRODUCTS' | 'CUSTOMERS';

export const HELPER_AREAS: { id: HelperArea; label: string; what: string; tabs: string[] }[] = [
  { id: 'ORDERS', label: 'Orders and returns', what: 'Accept, pack, send and cancel orders, chat with the customer, answer returns.', tabs: ['ORDERS', 'RETURNS'] },
  { id: 'PRODUCTS', label: 'Products', what: 'Add and change products, prices and stock. Not what a product costs you.', tabs: ['PRODUCTS'] },
  { id: 'CUSTOMERS', label: 'Questions and reviews', what: 'Answer questions and reviews. Everyone can read the answers.', tabs: ['QUESTIONS', 'REVIEWS'] },
];

export const MAX_HELPERS = 5;
/** Days an invitation waits for an answer */
export const HELPER_INVITE_DAYS = 14;

/** Only known areas, each once, in the order of the list */
export const cleanAreas = (v: unknown): HelperArea[] => HELPER_AREAS.map((a) => a.id).filter((id) => Array.isArray(v) && v.includes(id));

/** The pages of Seller Center a helper with these areas sees */
export const helperTabs = (areas: HelperArea[]): string[] => HELPER_AREAS.filter((a) => areas.includes(a.id)).flatMap((a) => a.tabs);

export interface ShopHelper {
  id: string;
  email: string;
  name?: string;
  areas: HelperArea[];
  state: 'INVITED' | 'ACTIVE' | 'ENDED';
  invitedAt: string;
  expiresAt: string;
  acceptedAt?: string;
}
export interface HelperStep {
  at: string;
  who: string;
  /** The invited address: a name can be changed by the helper, this cannot */
  email?: string;
  what: string;
}
export interface HelperInvite {
  id: string;
  shopName: string;
  areas: HelperArea[];
}
