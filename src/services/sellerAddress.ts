// A seller's two addresses (both kept in seller_private/{uid}, seen only by the seller and the store's admins):
//   - pickup / shipping address: where the courier collects the seller's parcels (`address`, city and
//     phone on the shop); couriers.ts books from it
//   - return address: where an approved customer return is sent back. By default the same as the pickup
//     address; a seller can give a different one (another shop, a warehouse, home)
// Used by the Seller Center profile, the seller's Returns tab and Admin → Returns / seller details.

export interface ReturnAddressFields {
  /** true or absent = returns go to the pickup address */
  returnSameAsPickup?: boolean;
  returnName?: string;
  returnPhone?: string;
  returnCity?: string;
  returnAddress?: string;
}

export interface SellerAddressView {
  name: string;
  phone: string;
  city: string;
  address: string;
  /** true when the seller has not given a separate return address */
  sameAsPickup: boolean;
  /** false when the address, city or phone is missing */
  complete: boolean;
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Where an approved return for this seller should be sent */
export function returnAddressOf(shop: { shopName?: string; businessName?: string; phone?: string; city?: string; warehouseCity?: string } | null | undefined, priv: ({ address?: string } & ReturnAddressFields) | null | undefined): SellerAddressView {
  const s = shop || {};
  const p = priv || {};
  const same = p.returnSameAsPickup !== false || !clean(p.returnAddress, 300);
  const v = same
    ? { name: clean(s.shopName || s.businessName, 80), phone: clean(s.phone, 20), city: clean(s.warehouseCity || s.city, 60), address: clean(p.address, 300) }
    : {
        name: clean(p.returnName || s.shopName || s.businessName, 80),
        phone: clean(p.returnPhone || s.phone, 20),
        city: clean(p.returnCity, 60),
        address: clean(p.returnAddress, 300),
      };
  return { ...v, sameAsPickup: same, complete: !!(v.address && v.city && v.phone) };
}

/** One line: "Name, address, city · phone" */
export const addressLine = (a: SellerAddressView) => [a.name, a.address, a.city].filter(Boolean).join(', ') + (a.phone ? ` · ${a.phone}` : '');

/**
 * Checks the return-address part of a profile save. Returns the fields to store, or an error for the seller.
 * A separate return address needs the address, city and a phone number.
 */
export function cleanReturnAddress(body: any): { fields?: ReturnAddressFields; error?: string } {
  if (body?.returnSameAsPickup === undefined && body?.returnAddress === undefined) return {};
  const same = body?.returnSameAsPickup !== false;
  if (same) return { fields: { returnSameAsPickup: true } };
  const fields: ReturnAddressFields = {
    returnSameAsPickup: false,
    returnName: clean(body?.returnName, 80),
    returnPhone: clean(body?.returnPhone, 20),
    returnCity: clean(body?.returnCity, 60),
    returnAddress: clean(body?.returnAddress, 300),
  };
  if (fields.returnAddress!.length < 8) return { error: 'Write the full return address (house / shop, street, area).' };
  if (fields.returnCity!.length < 2) return { error: 'Write the city of the return address.' };
  if (!/^\+?[0-9][0-9 -]{6,18}$/.test(fields.returnPhone!)) return { error: 'Write a phone number for the return address (e.g. 03xx xxxxxxx).' };
  return { fields };
}
