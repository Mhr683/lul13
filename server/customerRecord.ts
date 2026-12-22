import { isTestOrder } from './policyRules';

// What became of a customer's earlier orders, for the seller who is about to send a cash-on-delivery parcel. Three
// numbers over the whole store and nothing else: no phone, no e-mail, no shop, no product, no date.
export type CustomerRecord = { delivered: number; cancelled: number; cameBack: number };

/** The same, told to customers in the store's Privacy Policy. Whoever changes what sellers see changes this line too */
export const COD_HISTORY_LINE =
  '- **Cash on delivery:** before sending a cash-on-delivery order, the seller can see how many of your earlier orders in our store were delivered, cancelled by you or came back. Only these numbers are shown.';

/** The policy with the line under "How We Use Your Data" (or at its end, if an admin has written another text) */
export function withCodHistoryLine(policy: string): string {
  if (!policy.trim() || policy.includes(COD_HISTORY_LINE)) return policy;
  const lines = policy.trimEnd().split('\n');
  const head = lines.findIndex((l) => /^#+ .*how we use your data/i.test(l.trim()));
  if (head < 0) return [...lines, '', COD_HISTORY_LINE].join('\n');
  let last = head;
  for (let i = head + 1; i < lines.length && !lines[i].trim().startsWith('#'); i++) if (lines[i].trim()) last = i;
  lines.splice(last + 1, 0, COD_HISTORY_LINE);
  return lines.join('\n');
}

/** Only cancellations by the customer count: not those of a seller, the store or an unpaid card payment (server.ts, marketplace.ts) */
const BY_CUSTOMER = /^Cancelled (by customer|at the customer's request)/;

/** Really handed to the customer. (deliveredAtOf in policyRules.ts also gives a date to parcels that came back from the door) */
const wasDelivered = (o: any) =>
  o.status === 'DELIVERED' || (Array.isArray(o.trackingEvents) && o.trackingEvents.some((e: any) => e?.status === 'DELIVERED'));

export function customerRecord(orders: any[], current: { id: string; createdAt?: string }): CustomerRecord {
  const out: CustomerRecord = { delivered: 0, cancelled: 0, cameBack: 0 };
  const seen = new Set<string>();
  for (const o of orders) {
    const id = String(o?.id || '');
    // Earlier orders only; the other parcels of the same checkout are not a past experience
    if (!id || id === current.id || seen.has(id) || isTestOrder(o) || !(String(o.createdAt || '') < String(current.createdAt || ''))) continue;
    seen.add(id);
    // A parcel the customer took and sent back later under the return policy was delivered
    if (wasDelivered(o)) out.delivered++;
    else if (o.status === 'RETURNED' || o.delivery?.returnStartedAt) out.cameBack++;
    else if (o.status === 'CANCELLED' && BY_CUSTOMER.test(String(o.cancellationReason || ''))) out.cancelled++;
  }
  return out;
}
