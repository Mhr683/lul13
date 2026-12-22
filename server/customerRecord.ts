import { isTestOrder } from './policyRules';

// What became of a customer's earlier orders, for the seller who is about to send a cash-on-delivery parcel. Three
// numbers over the whole store and nothing else: no phone, no e-mail, no shop, no product, no date.
export type CustomerRecord = { delivered: number; cancelled: number; cameBack: number };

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
