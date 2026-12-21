import type express from 'express';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { COURIER_CATALOG, courierInfo, type CourierId } from '../src/services/courierCatalog';
import { isDirectSource, normalizeSource } from '../src/services/productSource';

// Courier accounts connected with an API key: the store owner pastes the key once in Admin →
// Couriers, and from then on the store and every seller can book a parcel with one button. The
// tracking number and the label come back from the courier, and the order moves to "Delivered" or
// "Returned" by itself when the courier reports it.
//
// Multi-vendor: one courier account belongs to the store; each seller's parcels are picked up from
// that seller's own pickup address (registered in the courier's portal and chosen per seller here).
//
//   courier_private/config  { accounts: { POSTEX: { enabled, secrets, options } ... },
//                             allowSellers, sellerPickup: { <sellerId>: { POSTEX: code, TRAX: id } },
//                             lastSyncAt, lastSyncNote }
//   orders/{id}.courierBooking  { courier, trackingNumber, labelUrl?, bookedAt, bookedBy, active,
//                                 lastStatus?, lastCheckedAt? }
//
// Only the server reads the config (the browser gets masked keys), and it is cached in memory, so
// booking and tracking cost almost no Firestore reads.

interface CourierAccount {
  enabled?: boolean;
  secrets?: Record<string, string>;
  options?: Record<string, string>;
}
interface CourierConfig {
  accounts?: Partial<Record<CourierId, CourierAccount>>;
  defaultCourier?: CourierId;
  allowSellers?: boolean;
  sellerPickup?: Record<string, Partial<Record<CourierId, string>>>;
  /** Pickup addresses the store made from the seller's own details: "<code>|<address fingerprint>" */
  sellerPickupAuto?: Record<string, Partial<Record<CourierId, string>>>;
  /** The courier each seller ships with (chosen in Seller Center; one that picks up in the seller's city) */
  sellerCourier?: Record<string, CourierId>;
  /** Added on top of the courier's own rate for the customer's delivery charge (default 15) */
  deliveryMarkupPercent?: number;
  /** false: checkout keeps the fixed delivery charge from Settings */
  liveDeliveryRates?: boolean;
  lastSyncAt?: string;
  lastSyncNote?: string;
}

export interface CourierDeps {
  adminDb: FirebaseFirestore.Firestore;
  requireAdmin: express.RequestHandler;
  requireSeller: express.RequestHandler;
  applyOrderStatusWithStock: (ref: FirebaseFirestore.DocumentReference, updates: Record<string, any> & { status: string }) => Promise<unknown>;
  appendTrackingEvent: (existing: any, event: { at: string; status?: string; location?: string; note: string }) => any[];
  forgetOrders: (sellerId: string) => void;
  /** Charges a seller the courier's extra for a wrong weight (seller wallet); null = already charged */
  chargeCourierWeight?: (sellerId: string, amount: number, orderId: string, orderNumber: string, note: string, by: string) => Promise<{ after: number } | null>;
}

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ACTIVE_STATUSES = ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY'];
const BOOKABLE_STATUSES = ['PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED'];
const SYNC_EVERY_MS = 2 * 3600_000;
/** A booking claim older than this never finished (the server stopped while asking the courier) */
const ATTEMPT_STALE_MS = 3 * 60_000;

class CourierError extends Error {
  /** unclear: the request may have reached the courier but no answer came (a parcel may exist) */
  constructor(message: string, public code?: string, public unclear = false) {
    super(message);
    this.name = 'CourierError';
  }
}

// ---------------------------------------------------------------- small helpers

/** No connection was opened at all, so nothing reached the courier: trying again is safe, also for a booking */
const NO_CONNECTION = new Set(['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH']);
const CONNECT_TRIES = 3;
const CONNECT_RETRY_MS = 2_000;
/** fetch() says only "fetch failed"; the reason is in its cause (or in the first of several, for more addresses) */
const failCode = (err: any) => String(err?.cause?.code || err?.cause?.errors?.[0]?.code || err?.code || '');

export async function call(url: string, init: RequestInit & { timeoutMs?: number } = {}) {
  for (let attempt = 1; ; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), init.timeoutMs || 25_000);
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      const text = await res.text();
      let json: any = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        /* not JSON */
      }
      return { ok: res.ok, status: res.status, json, text };
    } catch (err: any) {
      const code = failCode(err);
      const noConnection = err?.name !== 'AbortError' && NO_CONNECTION.has(code);
      if (noConnection && attempt < CONNECT_TRIES) {
        clearTimeout(t);
        await new Promise((r) => setTimeout(r, CONNECT_RETRY_MS));
        continue;
      }
      // A request that changes something (booking) and got no answer may still have been carried out.
      // One that never got a connection did not reach the courier at all.
      const sent = !noConnection && String(init.method || 'GET').toUpperCase() !== 'GET';
      throw new CourierError(
        err?.name === 'AbortError'
          ? 'The courier did not answer in time.'
          : noConnection
            ? `Could not reach the courier: its server did not open a connection (${attempt} tries, ${code}). Nothing was sent. Try again in a few minutes.`
            : `Could not reach the courier (${err?.message || err}).`,
        undefined,
        sent
      );
    } finally {
      clearTimeout(t);
    }
  }
}

const norm = (s: unknown) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

/** Finds a city in the courier's list by name ("Lahore", "lahore cantt" → Lahore) */
// Short names people type for big cities
const CITY_SHORT: Record<string, string> = {
  bwp: 'bahawalpur', lhr: 'lahore', khi: 'karachi', isb: 'islamabad', isl: 'islamabad', rwp: 'rawalpindi', pindi: 'rawalpindi',
  fsd: 'faisalabad', mul: 'multan', mtn: 'multan', grw: 'gujranwala', skt: 'sialkot', pew: 'peshawar', psh: 'peshawar',
  hyd: 'hyderabad', qta: 'quetta', sgd: 'sargodha', ryk: 'rahimyarkhan', dgk: 'deraghazikhan',
  // Spelled differently in courier lists (else "Khairpur" in Sindh would match first)
  khairpurtamewali: 'khairpurtamiwali', khairpurtamewala: 'khairpurtamiwali',
};

/** Only an exact name (a tehsil town such as Mailsi), never a near match, so a common word cannot pick a wrong town */
function exactCity<T>(list: T[], name: string | undefined, nameOf: (c: T) => string): T | undefined {
  const want = norm(String(name || '').replace(/\b(city|saddar|cantt|rural|tehsil)\b/gi, ''));
  return want.length >= 4 ? list.find((c) => norm(nameOf(c)) === want) : undefined;
}

function matchCity<T>(list: T[], name: string, nameOf: (c: T) => string): T | undefined {
  const typed = norm(name);
  const want = CITY_SHORT[typed] || typed;
  if (!want) return undefined;
  return (
    list.find((c) => norm(nameOf(c)) === want) ||
    list.find((c) => want.startsWith(norm(nameOf(c))) && norm(nameOf(c)).length >= 4) ||
    list.find((c) => norm(nameOf(c)).startsWith(want) && want.length >= 4)
  );
}

/** Pakistani mobile in the 03XXXXXXXXX form couriers expect */
function localPhone(raw: unknown) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('92') && d.length === 12) return `0${d.slice(2)}`;
  if (d.length === 10 && d.startsWith('3')) return `0${d}`;
  return d || String(raw || '');
}

/** Delivery status text from a courier → the order status it means (or null: nothing to change) */
export function orderStatusFromCourier(text: string): 'DELIVERED' | 'RETURNED' | 'OUT_FOR_DELIVERY' | 'SHIPPED' | null {
  const s = String(text || '').toLowerCase();
  if (!s) return null;
  if (/return(ed)? to (shipper|origin|merchant|vendor)|returned|rto delivered|return delivered/.test(s)) return 'RETURNED';
  if (/undeliver|not delivered|attempt|refused|cancel|review|pending|hold|delay|reattempt/.test(s)) return null;
  if (/deliver/.test(s) && !/out for deliver|for delivery|to be delivered/.test(s)) return 'DELIVERED';
  if (/out for deliver|en.?route|with rider|rider/.test(s)) return 'OUT_FOR_DELIVERY';
  if (/picked|in transit|transit|arrived|dispatch|departed|received at|at hub|booked.*picked/.test(s)) return 'SHIPPED';
  return null;
}

/** A courier status that is a failed delivery attempt, or the start of the parcel's way back */
export function deliveryProblemFromCourier(text: string): 'ATTEMPT' | 'RETURN_START' | null {
  const s = String(text || '').toLowerCase();
  if (!s || orderStatusFromCourier(s) === 'RETURNED') return null;
  if (/refused|being return|return(ing)? (in process|in transit|initiated|to (shipper|origin|merchant|vendor))|ready for return|\brto\b|cancel/.test(s)) return 'RETURN_START';
  if (/undeliver|not delivered|attempt|not available|unreachable|not respond|reattempt|re-attempt|address (issue|incomplete|not found)/.test(s)) return 'ATTEMPT';
  return null;
}

// ---------------------------------------------------------------- courier adapters

interface BookInput {
  orderRef: string;
  customerName: string;
  customerPhone: string;
  address: string;
  city: string;
  /** The tehsil / town: used instead of the district when the courier delivers to that exact town */
  altCity?: string;
  codAmount: number;
  pieces: number;
  weightKg: number;
  description: string;
  notes: string;
  pickupCode?: string;
  shipper: { name: string; phone: string; address: string; city: string; email: string };
}
interface BookResult {
  trackingNumber: string;
  labelUrl?: string;
}
interface TrackResult {
  status: string;
  events: Array<{ at: string; note: string; location?: string }>;
}
interface Adapter {
  test(acc: CourierAccount): Promise<{ message: string; pickupAddresses?: Array<{ code: string; label: string }> }>;
  book(acc: CourierAccount, input: BookInput): Promise<BookResult>;
  track(acc: CourierAccount, trackingNumber: string): Promise<TrackResult>;
  label?(acc: CourierAccount, trackingNumber: string): Promise<{ pdf?: Buffer; url?: string }>;
  /** What the courier charges the store for one parcel (all its charges and tax), in PKR */
  quote?(acc: CourierAccount, p: { originCity: string; destCity: string; altCity?: string; weightKg: number; codAmount: number }): Promise<number>;
  /** City of the account's default pickup address (where the store's own parcels leave from) */
  homeCity?(acc: CourierAccount): Promise<string>;
  /** Cancels a booked parcel (only works before the courier picks it up) */
  cancel?(acc: CourierAccount, trackingNumber: string): Promise<void>;
  /** Registers a seller's address as a pickup address in the store's courier account; returns its code */
  addPickup?(acc: CourierAccount, s: { name: string; phone: string; address: string; city: string; email: string }): Promise<string>;
  /** Does the courier pick up parcels in this city (where a seller ships from)? */
  picksUpIn?(acc: CourierAccount, city: string): Promise<boolean>;
  /** quote() is worked out here (a rate card), not asked from the courier: no cache, exact COD */
  localRates?: boolean;
}

// City lists change rarely: kept for a day per courier
const cityCache = new Map<string, { at: number; list: any[] }>();
async function cachedCities(key: string, load: () => Promise<any[]>) {
  const hit = cityCache.get(key);
  if (hit && Date.now() - hit.at < 24 * 3600_000 && hit.list.length) return hit.list;
  const list = await load();
  if (list.length) cityCache.set(key, { at: Date.now(), list });
  return list;
}

const POSTEX_API = 'https://api.postex.pk/services/integration/api/order';
const postex: Adapter = {
  async test(acc) {
    const token = acc.secrets?.token || '';
    const r = await call(`${POSTEX_API}/v1/get-merchant-address`, { headers: { token } });
    if (!r.ok || String(r.json?.statusCode || '200') !== '200') {
      throw new CourierError(r.json?.statusMessage || `PostEx did not accept the token (HTTP ${r.status}).`);
    }
    const list: any[] = Array.isArray(r.json?.dist) ? r.json.dist : [];
    return {
      message: `Connected to PostEx. ${list.length} pickup address(es) found.`,
      pickupAddresses: list.map((a) => ({
        code: String(a.addressCode ?? a.pickupAddressCode ?? a.code ?? ''),
        label: [a.address, a.cityName].filter(Boolean).join(', ') || String(a.addressCode ?? ''),
      })),
    };
  },
  async book(acc, i) {
    const token = acc.secrets?.token || '';
    const cities = await cachedCities('postex', async () => {
      // PostEx now rejects ?operationalCityType=Delivery (HTTP 400); each city carries isDeliveryCity instead
      const r = await call(`${POSTEX_API}/v2/get-operational-city`, { headers: { token } });
      return Array.isArray(r.json?.dist) ? r.json.dist.filter((c: any) => c?.isDeliveryCity !== false) : [];
    }).catch(() => []);
    const city = matchCity(cities, i.city, (c: any) => c.operationalCityName || c.cityName || '');
    const body: Record<string, any> = {
      orderRefNumber: i.orderRef,
      invoicePayment: Math.round(i.codAmount),
      orderDetail: i.description,
      customerName: i.customerName,
      customerPhone: localPhone(i.customerPhone),
      deliveryAddress: i.address,
      cityName: (city as any)?.operationalCityName || (city as any)?.cityName || i.city,
      invoiceDivision: 1,
      items: i.pieces,
      orderType: 'Normal',
      transactionNotes: i.notes,
    };
    const pickup = i.pickupCode || acc.options?.pickupAddressCode;
    if (pickup) body.pickupAddressCode = pickup;
    const r = await call(`${POSTEX_API}/v3/create-order`, {
      method: 'POST',
      headers: { token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const tn = r.json?.dist?.trackingNumber;
    if (!r.ok || !tn) throw new CourierError(r.json?.statusMessage || `PostEx did not book the parcel (HTTP ${r.status}).`);
    return { trackingNumber: String(tn) };
  },
  async track(acc, tn) {
    const r = await call(`${POSTEX_API}/v1/track-order/${encodeURIComponent(tn)}`, { headers: { token: acc.secrets?.token || '' } });
    const d = r.json?.dist;
    if (!r.ok || !d) throw new CourierError(r.json?.statusMessage || `PostEx tracking failed (HTTP ${r.status}).`);
    const hist: any[] = Array.isArray(d.transactionStatusHistory) ? d.transactionStatusHistory : [];
    return {
      status: String(d.transactionStatus || hist[hist.length - 1]?.transactionStatusMessage || ''),
      events: hist.map((h) => ({ at: String(h.modifiedDatetime || h.updatedAt || ''), note: String(h.transactionStatusMessage || '') })),
    };
  },
  async label(acc, tn) {
    const r = await fetch(`${POSTEX_API}/v1/get-invoice?trackingNumbers=${encodeURIComponent(tn)}`, {
      headers: { token: acc.secrets?.token || '' },
    });
    if (!r.ok) throw new CourierError(`PostEx did not return the label (HTTP ${r.status}).`);
    return { pdf: Buffer.from(await r.arrayBuffer()) };
  },
  // PostEx has no rate API: the rate card of the store's PostEx agreement (Admin → Couriers → PostEx)
  localRates: true,
  async quote(acc, p) {
    const o = acc.options || {};
    const n = (k: string) => {
      const v = Number(String(o[k] || '').replace(/[^0-9.]/g, ''));
      return Number.isFinite(v) && v > 0 ? v : 0;
    };
    const cities = await postexCities(acc).catch(() => []);
    const to = exactCity(cities, p.altCity, postexCityName) || matchCity(cities, p.destCity, postexCityName);
    if (cities.length && (!to || !yes(to.isDeliveryCity))) throw new CourierError(`PostEx does not deliver to "${p.destCity}".`);
    const from = cities.length ? matchCity(cities, p.originCity, postexCityName) : undefined;
    const same = cities.length ? Boolean(from && to && from === to) : norm(p.originCity) === norm(p.destCity);
    const [half, one, extra] = same
      ? [n('rateCityHalf'), n('rateCity1'), n('rateCityExtra')]
      : [n('rateOtherHalf'), n('rateOther1'), n('rateOtherExtra')];
    const first = one || half;
    if (!first) throw new CourierError('The PostEx rate card is empty (Admin → Couriers → PostEx).');
    let fee = p.weightKg <= 0.5 && half ? half : first;
    if (p.weightKg > 1) {
      if (!extra) throw new CourierError('The PostEx rate card has no "each extra kg" rate.');
      fee = first + Math.ceil(p.weightKg - 1 - 1e-9) * extra;
    }
    fee += (n('rateCodPercent') / 100) * Math.max(0, p.codAmount);
    return Math.round(fee * 100) / 100;
  },
  async homeCity(acc) {
    const r = await call(`${POSTEX_API}/v1/get-merchant-address`, { headers: { token: acc.secrets?.token || '' } });
    const list: any[] = Array.isArray(r.json?.dist) ? r.json.dist : [];
    const a = list.find((x) => String(x.addressCode) === String(acc.options?.pickupAddressCode || '')) || list[0];
    return String(a?.cityName || '');
  },
  async picksUpIn(acc, city) {
    const cities = await postexCities(acc);
    if (!cities.length) return true;
    const c = matchCity(cities, city, postexCityName);
    return Boolean(c && yes(c.isPickupCity));
  },
  async cancel(acc, tn) {
    const r = await call(`${POSTEX_API}/v1/cancel-order`, {
      method: 'PUT',
      headers: { token: acc.secrets?.token || '', 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackingNumber: tn }),
    });
    if (!r.ok || String(r.json?.statusCode ?? '200') !== '200') {
      throw new CourierError(r.json?.statusMessage || `PostEx did not cancel the parcel (HTTP ${r.status}).`);
    }
  },
  async addPickup(acc, s) {
    const token = acc.secrets?.token || '';
    const cities = await postexCities(acc).catch(() => []);
    const city = matchCity(cities, s.city, postexCityName);
    if (cities.length && (!city || !yes(city.isPickupCity))) {
      throw new CourierError(`PostEx has no pickup in the seller's city "${s.city}", or the city name is spelled differently.`);
    }
    const address = s.address.slice(0, 190);
    const phone = localPhone(s.phone);
    const r = await call(`${POSTEX_API}/v2/create-merchant-address`, {
      method: 'POST',
      headers: { token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        addressTypeId: 2,
        cityName: city ? postexCityName(city) : s.city,
        contactPersonName: s.name.slice(0, 100),
        phone1: phone,
        phone2: phone,
      }),
    });
    if (!r.ok || String(r.json?.statusCode ?? '200') !== '200') {
      throw new CourierError(`PostEx did not add the seller's pickup address: ${r.json?.statusMessage || `HTTP ${r.status}`}`);
    }
    // The answer has no code: find the new address in the list (newest with the same address text)
    const l = await call(`${POSTEX_API}/v1/get-merchant-address`, { headers: { token } });
    const list: any[] = Array.isArray(l.json?.dist) ? l.json.dist : [];
    const same = list
      .filter((a) => norm(a.address) === norm(address) && a.addressCode)
      .sort((a, b) => Number(b.merchantAddressId || 0) - Number(a.merchantAddressId || 0))[0];
    if (!same) throw new CourierError('PostEx added the pickup address but did not list it yet. Choose it in Admin → Couriers → Seller pickup addresses.');
    return String(same.addressCode);
  },
};
const yes = (v: unknown) => v === true || String(v).toLowerCase() === 'true';
const postexCityName = (c: any) => String(c?.operationalCityName || c?.cityName || '');
/** PostEx cities with their pickup / delivery flags */
const postexCities = (acc: CourierAccount) =>
  cachedCities('postex-all', async () => {
    const r = await call(`${POSTEX_API}/v2/get-operational-city`, { headers: { token: acc.secrets?.token || '' } });
    return Array.isArray(r.json?.dist) ? r.json.dist : [];
  });

const LEOPARDS_API = 'https://merchantapi.leopardscourier.com/api';
const leopardsCreds = (acc: CourierAccount) => ({ api_key: acc.secrets?.apiKey || '', api_password: acc.secrets?.apiPassword || '' });
const leopardsCities = (acc: CourierAccount) =>
  cachedCities('leopards', async () => {
    const r = await call(`${LEOPARDS_API}/getAllCities/format/json/?${new URLSearchParams(leopardsCreds(acc))}`);
    if (!r.json?.status) throw new CourierError(r.json?.error || `Leopards did not accept the key (HTTP ${r.status}).`);
    return Array.isArray(r.json.city_list) ? r.json.city_list : [];
  });
const leopards: Adapter = {
  async test(acc) {
    cityCache.delete('leopards');
    const list = await leopardsCities(acc);
    return { message: `Connected to Leopards. ${list.length} cities available.` };
  },
  async picksUpIn(acc, city) {
    const list = await leopardsCities(acc);
    return !list.length || Boolean(matchCity(list, city, (c: any) => c.name || ''));
  },
  async book(acc, i) {
    const cities = await leopardsCities(acc);
    const dest = matchCity(cities, i.city, (c: any) => c.name || '');
    if (!dest) throw new CourierError(`Leopards does not deliver to "${i.city}", or the city name is spelled differently.`);
    const origin = matchCity(cities, i.shipper.city, (c: any) => c.name || '');
    const form = new URLSearchParams({
      ...leopardsCreds(acc),
      booked_packet_weight: String(Math.max(100, Math.round(i.weightKg * 1000))),
      booked_packet_no_piece: String(i.pieces),
      booked_packet_collect_amount: String(Math.round(i.codAmount)),
      booked_packet_order_id: i.orderRef,
      origin_city: origin ? String((origin as any).id) : 'self',
      destination_city: String((dest as any).id),
      shipment_name_eng: i.shipper.name || 'self',
      shipment_email: i.shipper.email || 'self',
      shipment_phone: i.shipper.phone || 'self',
      shipment_address: i.shipper.address || 'self',
      consignment_name_eng: i.customerName,
      consignment_email: '',
      consignment_phone: localPhone(i.customerPhone),
      consignment_address: i.address,
      special_instructions: (i.notes || i.description || 'Handle with care').slice(0, 250),
      shipment_type: '',
    });
    const r = await call(`${LEOPARDS_API}/bookPacket/format/json/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!r.json?.status || !r.json?.track_number) throw new CourierError(r.json?.error || `Leopards did not book the parcel (HTTP ${r.status}).`);
    return { trackingNumber: String(r.json.track_number), labelUrl: r.json.slip_link ? String(r.json.slip_link) : undefined };
  },
  async track(acc, tn) {
    const r = await call(`${LEOPARDS_API}/trackBookedPacket/format/json/?${new URLSearchParams({ ...leopardsCreds(acc), track_numbers: tn })}`);
    const p = Array.isArray(r.json?.packet_list) ? r.json.packet_list[0] : null;
    if (!r.json?.status || !p) throw new CourierError(r.json?.error || `Leopards tracking failed (HTTP ${r.status}).`);
    const hist: any[] = Array.isArray(p['Tracking Detail']) ? p['Tracking Detail'] : Array.isArray(p.tracking_detail) ? p.tracking_detail : [];
    return {
      status: String(p.booked_packet_status || ''),
      events: hist.map((h) => ({
        at: String(h.Activity_datetime || h.activity_datetime || h.Activity_Date || ''),
        note: String(h.Status || h.status || ''),
        location: String(h.Reciever_Name ? '' : h.location || ''),
      })),
    };
  },
};

const TRAX_API = 'https://sonic.pk/api';
const traxHeaders = (acc: CourierAccount) => ({ Authorization: acc.secrets?.apiKey || '', Accept: 'application/json' });
const traxOk = (j: any) => j && (j.status === 0 || j.status === '0' || j.status === true);
const trax: Adapter = {
  async test(acc) {
    const r = await call(`${TRAX_API}/pickup_addresses`, { headers: traxHeaders(acc) });
    if (!r.ok || !traxOk(r.json)) throw new CourierError(r.json?.message || `Trax did not accept the key (HTTP ${r.status}).`);
    const list: any[] = Array.isArray(r.json?.pickup_addresses) ? r.json.pickup_addresses : Array.isArray(r.json?.data) ? r.json.data : [];
    return {
      message: `Connected to Trax. ${list.length} pickup address(es) found.`,
      pickupAddresses: list.map((a) => ({ code: String(a.id ?? ''), label: [a.address, a.city?.name || a.city_name].filter(Boolean).join(', ') || `#${a.id}` })),
    };
  },
  async book(acc, i) {
    const cities = await cachedCities('trax', async () => {
      const r = await call(`${TRAX_API}/cities`, { headers: traxHeaders(acc) });
      return Array.isArray(r.json?.cities) ? r.json.cities : [];
    });
    const dest = exactCity(cities, i.altCity, (c: any) => c.name || '') || matchCity(cities, i.city, (c: any) => c.name || '');
    if (!dest) throw new CourierError(`Trax does not deliver to "${i.city}", or the city name is spelled differently.`);
    const pickup = i.pickupCode || acc.options?.pickupAddressId;
    if (!pickup) throw new CourierError('Choose the Trax pickup address in Admin → Couriers first.');
    const body = {
      service_type_id: Number(acc.options?.serviceTypeId) || 1,
      pickup_address_id: Number(pickup),
      information_display: 1,
      consignee_city_id: Number((dest as any).id),
      consignee_name: i.customerName,
      consignee_address: i.address,
      consignee_phone_number_1: localPhone(i.customerPhone),
      consignee_email_address: 'noreply@anokhashopinghub.shop',
      order_id: i.orderRef,
      item_product_type_id: 1,
      item_description: i.description.slice(0, 250),
      item_quantity: i.pieces,
      item_insurance: 0,
      pickup_date: new Date().toISOString().slice(0, 10),
      special_instructions: i.notes || 'Handle with care',
      estimated_weight: Math.max(0.1, Number(i.weightKg.toFixed(2))),
      shipping_mode_id: 1,
      amount: Math.round(i.codAmount),
      payment_mode_id: 1,
      charges_mode_id: 4,
    };
    const r = await call(`${TRAX_API}/shipment/book`, {
      method: 'POST',
      headers: { ...traxHeaders(acc), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const tn = r.json?.tracking_number;
    if (!traxOk(r.json) || !tn) {
      const errs = r.json?.errors ? Object.values(r.json.errors).flat().join(' ') : '';
      throw new CourierError(errs || r.json?.message || `Trax did not book the parcel (HTTP ${r.status}).`);
    }
    return { trackingNumber: String(tn) };
  },
  async track(acc, tn) {
    const r = await call(`${TRAX_API}/shipment/track?${new URLSearchParams({ tracking_number: tn, type: '0' })}`, { headers: traxHeaders(acc) });
    if (!traxOk(r.json)) throw new CourierError(r.json?.message || `Trax tracking failed (HTTP ${r.status}).`);
    const hist: any[] = r.json?.details?.tracking_history || r.json?.tracking_history || [];
    const last = hist[0] || hist[hist.length - 1];
    return {
      status: String(r.json?.details?.status || r.json?.current_status || last?.status || ''),
      events: hist.map((h: any) => ({ at: String(h.date_time || h.datetime || ''), note: String(h.status || h.message || '') })),
    };
  },
  async label(acc, tn) {
    const r = await fetch(`${TRAX_API}/shipment/air_waybill?${new URLSearchParams({ tracking_number: tn, type: '0' })}`, { headers: traxHeaders(acc) });
    if (!r.ok) throw new CourierError(`Trax did not return the label (HTTP ${r.status}).`);
    return { pdf: Buffer.from(await r.arrayBuffer()) };
  },
  async quote(acc, p) {
    const cities = await cachedCities('trax', async () => {
      const r = await call(`${TRAX_API}/cities`, { headers: traxHeaders(acc) });
      return Array.isArray(r.json?.cities) ? r.json.cities : [];
    });
    const from = matchCity(cities, p.originCity, (c: any) => c.name || '');
    const to = exactCity(cities, p.altCity, (c: any) => c.name || '') || matchCity(cities, p.destCity, (c: any) => c.name || '');
    if (!from) throw new CourierError(`Trax does not pick up from "${p.originCity}".`);
    if (!to) throw new CourierError(`Trax does not deliver to "${p.destCity}".`);
    const r = await call(`${TRAX_API}/charges_calculate`, {
      method: 'POST',
      headers: { ...traxHeaders(acc), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_type_id: Number(acc.options?.serviceTypeId) || 1,
        origin_city_id: Number((from as any).id),
        destination_city_id: Number((to as any).id),
        estimated_weight: Math.max(0.1, Number(p.weightKg.toFixed(2))),
        shipping_mode_id: 1,
        amount: Math.max(0, Math.round(p.codAmount)),
      }),
      timeoutMs: 12_000,
    });
    const c = r.json?.information?.charges;
    if (!traxOk(r.json) || !c) throw new CourierError(r.json?.message || `Trax did not give a rate (HTTP ${r.status}).`);
    // Everything Trax takes for the parcel: weight, cash handling, fuel and FAF surcharges, and GST
    const total = Number(c.total_charges) + (Number(c.gst) || 0);
    if (!(total > 0)) throw new CourierError('Trax gave no rate for this parcel.');
    return total;
  },
  async picksUpIn(acc, city) {
    const cities = await cachedCities('trax', async () => {
      const r = await call(`${TRAX_API}/cities`, { headers: traxHeaders(acc) });
      return Array.isArray(r.json?.cities) ? r.json.cities : [];
    });
    return !cities.length || Boolean(matchCity(cities, city, (c: any) => c.name || ''));
  },
  async homeCity(acc) {
    const r = await call(`${TRAX_API}/pickup_addresses`, { headers: traxHeaders(acc) });
    const list: any[] = Array.isArray(r.json?.pickup_addresses) ? r.json.pickup_addresses : Array.isArray(r.json?.data) ? r.json.data : [];
    const a = list.find((x) => String(x.id) === String(acc.options?.pickupAddressId)) || list[0];
    return String(a?.city?.name || a?.city_name || (typeof a?.city === 'string' ? a.city : '') || '');
  },
  async cancel(acc, tn) {
    const r = await call(`${TRAX_API}/shipment/cancel`, {
      method: 'POST',
      headers: { ...traxHeaders(acc), 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracking_number: tn }),
    });
    if (!traxOk(r.json)) {
      const errs = r.json?.errors ? Object.values(r.json.errors).flat().join(' ') : '';
      throw new CourierError(errs || r.json?.message || `Trax did not cancel the parcel (HTTP ${r.status}).`);
    }
  },
  async addPickup(acc, s) {
    const cities = await cachedCities('trax', async () => {
      const r = await call(`${TRAX_API}/cities`, { headers: traxHeaders(acc) });
      return Array.isArray(r.json?.cities) ? r.json.cities : [];
    });
    const city = matchCity(cities, s.city, (c: any) => c.name || '');
    if (!city) throw new CourierError(`Trax has no pickup in the seller's city "${s.city}", or the city name is spelled differently.`);
    const address = s.address.slice(0, 190);
    const r = await call(`${TRAX_API}/pickup_address/add`, {
      method: 'POST',
      headers: { ...traxHeaders(acc), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_of_contact: s.name.slice(0, 100),
        phone_number: s.phone,
        email_address: s.email || 'noreply@anokhashopinghub.shop',
        address,
        city_id: Number((city as any).id),
      }),
    });
    if (!traxOk(r.json)) {
      const errs = r.json?.errors ? Object.values(r.json.errors).flat().join(' ') : '';
      throw new CourierError(`Trax did not add the seller's pickup address: ${errs || r.json?.message || `HTTP ${r.status}`}`);
    }
    const direct = r.json?.pickup_address_id ?? r.json?.id ?? r.json?.data?.id ?? r.json?.pickup_address?.id;
    if (direct) return String(direct);
    // The answer has no ID: find the new address in the list (newest with the same address text)
    const l = await call(`${TRAX_API}/pickup_addresses`, { headers: traxHeaders(acc) });
    const list: any[] = Array.isArray(l.json?.pickup_addresses) ? l.json.pickup_addresses : Array.isArray(l.json?.data) ? l.json.data : [];
    const same = list.filter((a) => norm(a.address) === norm(address)).sort((a, b) => Number(b.id) - Number(a.id))[0];
    if (!same?.id) throw new CourierError('Trax added the pickup address but did not return its ID. Choose it in Admin → Couriers → Seller pickup addresses.');
    return String(same.id);
  },
};

export const ADAPTERS: Record<CourierId, Adapter> = { POSTEX: postex, LEOPARDS: leopards, TRAX: trax };

// ---------------------------------------------------------------- routes

export function registerCourierRoutes(app: express.Express, d: CourierDeps) {
  const { adminDb } = d;
  const cfgRef = () => adminDb.collection('courier_private').doc('config');
  let cache: { at: number; cfg: CourierConfig } | null = null;

  const loadConfig = async (fresh = false): Promise<CourierConfig> => {
    if (!fresh && cache && Date.now() - cache.at < 10 * 60_000) return cache.cfg;
    const snap = await cfgRef().get();
    const cfg = (snap.exists ? snap.data() : {}) as CourierConfig;
    cache = { at: Date.now(), cfg };
    return cfg;
  };
  const saveConfig = async (patch: Partial<CourierConfig>) => {
    await cfgRef().set(patch, { merge: true });
    cache = null;
  };
  const enabledAccount = (cfg: CourierConfig, id: CourierId) => {
    const acc = cfg.accounts?.[id];
    if (!acc?.enabled) throw new CourierError(`${courierInfo(id)?.label || id} is not connected. Add its API key in Admin → Couriers.`);
    return acc;
  };
  const fail = (res: express.Response, err: unknown, where: string) => {
    if (err instanceof CourierError) return res.status(err.code === 'BOOKING_IN_PROGRESS' ? 409 : 400).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    console.error(`[couriers] ${where} failed:`, err);
    return res.status(503).json({ error: 'Something went wrong. Please try again.' });
  };
  const mask = (v: string) => (v ? `saved ••••${v.slice(-4)}` : '');
  const markupOf = (cfg: CourierConfig) => (Number.isFinite(Number(cfg.deliveryMarkupPercent)) ? Number(cfg.deliveryMarkupPercent) : 15);

  // What the admin screen shows (keys masked)
  const publicConfig = (cfg: CourierConfig) => ({
    couriers: COURIER_CATALOG.map((c) => {
      const acc = cfg.accounts?.[c.id] || {};
      const values: Record<string, string> = {};
      for (const f of c.fields) values[f.key] = f.secret ? mask(acc.secrets?.[f.key] || '') : acc.options?.[f.key] || '';
      return { id: c.id, enabled: Boolean(acc.enabled), values };
    }),
    defaultCourier: cfg.defaultCourier || null,
    allowSellers: cfg.allowSellers !== false,
    sellerPickup: cfg.sellerPickup || {},
    sellerCourier: cfg.sellerCourier || {},
    liveDeliveryRates: cfg.liveDeliveryRates !== false,
    deliveryMarkupPercent: markupOf(cfg),
    lastSyncAt: cfg.lastSyncAt || null,
    lastSyncNote: cfg.lastSyncNote || '',
  });

  app.get('/api/couriers/settings', d.requireAdmin, async (_req, res) => {
    try {
      res.json(publicConfig(await loadConfig(true)));
    } catch (err) {
      fail(res, err, 'settings');
    }
  });

  app.post('/api/couriers/settings', d.requireAdmin, async (req, res) => {
    try {
      const cfg = await loadConfig(true);
      const patch: Partial<CourierConfig> = {};
      const id = str(req.body?.id, 20) as CourierId;
      const info = id ? courierInfo(id) : undefined;
      if (id && !info) return res.status(400).json({ error: 'Unknown courier.' });
      if (info) {
        const acc: CourierAccount = { ...(cfg.accounts?.[id] || {}) };
        const secrets = { ...(acc.secrets || {}) };
        const options = { ...(acc.options || {}) };
        const sent = (req.body?.values || {}) as Record<string, unknown>;
        for (const f of info.fields) {
          if (!(f.key in sent)) continue;
          const v = str(sent[f.key], 500);
          // A masked value coming back means "keep the saved key"
          if (f.secret) {
            if (v && !v.startsWith('saved ')) secrets[f.key] = v;
            if (req.body?.clear === true) delete secrets[f.key];
          } else options[f.key] = v;
        }
        acc.secrets = secrets;
        acc.options = options;
        if (typeof req.body?.enabled === 'boolean') acc.enabled = req.body.enabled;
        if (acc.enabled) {
          const missing = info.fields.filter((f) => f.required && !(f.secret ? secrets[f.key] : options[f.key]));
          if (missing.length) return res.status(400).json({ error: `Enter ${missing.map((f) => f.label).join(' and ')} first.` });
        }
        patch.accounts = { ...(cfg.accounts || {}), [id]: acc };
      }
      if (req.body?.defaultCourier !== undefined) {
        const dc = str(req.body.defaultCourier, 20) as CourierId;
        patch.defaultCourier = courierInfo(dc) ? dc : (null as any);
      }
      if (typeof req.body?.allowSellers === 'boolean') patch.allowSellers = req.body.allowSellers;
      if (typeof req.body?.liveDeliveryRates === 'boolean') patch.liveDeliveryRates = req.body.liveDeliveryRates;
      if (req.body?.deliveryMarkupPercent !== undefined) {
        const m = Number(req.body.deliveryMarkupPercent);
        if (!Number.isFinite(m) || m < 0 || m > 200) return res.status(400).json({ error: 'Delivery margin must be between 0 and 200 %.' });
        patch.deliveryMarkupPercent = Math.round(m * 10) / 10;
      }
      if (req.body?.sellerPickup && typeof req.body.sellerPickup === 'object') {
        const sp: CourierConfig['sellerPickup'] = {};
        for (const [sid, m] of Object.entries(req.body.sellerPickup as Record<string, any>).slice(0, 2000)) {
          const row: Partial<Record<CourierId, string>> = {};
          for (const c of COURIER_CATALOG) if (c.pickupField && str(m?.[c.id], 60)) row[c.id] = str(m[c.id], 60);
          if (Object.keys(row).length) sp[str(sid, 128)] = row;
        }
        patch.sellerPickup = sp;
      }
      await saveConfig(patch);
      res.json(publicConfig(await loadConfig(true)));
    } catch (err) {
      fail(res, err, 'save settings');
    }
  });

  app.post('/api/couriers/test', d.requireAdmin, async (req, res) => {
    try {
      const id = str(req.body?.id, 20) as CourierId;
      const adapter = ADAPTERS[id];
      if (!adapter) return res.status(400).json({ error: 'Unknown courier.' });
      const cfg = await loadConfig(true);
      const acc = cfg.accounts?.[id];
      if (!acc?.secrets || !Object.values(acc.secrets).some(Boolean)) return res.status(400).json({ error: 'Save the API key first.' });
      const result = await adapter.test(acc);
      // No pickup address chosen yet and the courier has exactly one: use it, so booking works at once
      const pf = courierInfo(id)?.pickupField;
      const list = result.pickupAddresses || [];
      if (pf && !acc.options?.[pf] && list.length === 1 && list[0].code) {
        await saveConfig({ accounts: { ...(cfg.accounts || {}), [id]: { ...acc, options: { ...(acc.options || {}), [pf]: list[0].code } } } });
        result.message += ` Pickup address ${list[0].code} chosen.`;
      }
      res.json({ ok: true, ...result });
    } catch (err) {
      fail(res, err, 'test');
    }
  });

  // ---------------------------------------------------------------- booking

  const pickupJobs = new Map<string, Promise<string>>();
  // One booking at a time per order: a double click or two people pressing "Book" together would
  // otherwise both pass the "already booked" check and book (and pay for) two parcels
  const bookingsInFlight = new Set<string>();
  const bookOrder = async (opts: { orderId: string; courier: CourierId; sellerUid?: string; by: string; body: any }) => {
    if (!opts.orderId) throw new CourierError('Order not found.');
    if (bookingsInFlight.has(opts.orderId)) throw new CourierError('This order is being booked right now. Please wait a moment.', 'BOOKING_IN_PROGRESS');
    bookingsInFlight.add(opts.orderId);
    try {
      return await bookOrderOnce(opts);
    } finally {
      bookingsInFlight.delete(opts.orderId);
    }
  };
  const bookOrderOnce = async (opts: { orderId: string; courier: CourierId; sellerUid?: string; by: string; body: any }) => {
    const cfg = await loadConfig();
    const acc = enabledAccount(cfg, opts.courier);
    const info = courierInfo(opts.courier)!;
    const ref = adminDb.collection('orders').doc(opts.orderId);
    const snap = await ref.get();
    const o = snap.exists ? (snap.data() as any) : null;
    if (!o || (opts.sellerUid && o.sellerId !== opts.sellerUid)) throw new CourierError('Order not found.');
    if (!BOOKABLE_STATUSES.includes(o.status)) throw new CourierError('Only confirmed orders that are not shipped yet can be booked.');
    if (o.paymentMethod === 'CARD' && o.paymentStatus !== 'PAID') throw new CourierError('This order is waiting for the card payment.');
    if (o.courierBooking?.active && o.courierBooking?.trackingNumber && opts.body?.rebook !== true) {
      throw new CourierError(`Already booked with ${o.courierBooking.courier}: ${o.courierBooking.trackingNumber}.`);
    }
    if ((o.destCountryIso || o.shippingAddress?.countryCode || 'PK') !== 'PK') throw new CourierError('Courier booking is for orders inside Pakistan.');
    // Dropshipping: items from a supplier app are sent by the supplier, not from the seller's address
    // (a rider would come to the seller for nothing, and the store would pay for it)
    if (opts.sellerUid) {
      const priv = ((await adminDb.collection('order_private').doc(opts.orderId).get()).data() || {}) as any;
      const fromApp = (Array.isArray(priv.items) ? priv.items : []).find((s: any) => s?.supplierName && !isDirectSource(s.supplierName));
      if (fromApp) {
        throw new CourierError(`This order has items from ${normalizeSource(fromApp.supplierName)}. The supplier sends the parcel: enter the supplier's tracking number instead.`);
      }
    }

    // Claim the booking in the database first (one transaction), so two requests — on this or another
    // server, or after a restart — can never both send a parcel for the order. The claim stays while
    // the courier is asked; a booking that got no clear answer stays "unclear" until someone has
    // checked the courier's portal (the courier APIs have no way to look a booking up by our order).
    const attemptId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    await adminDb.runTransaction(async (t) => {
      const cur = ((await t.get(ref)).data() || {}) as any;
      if (!BOOKABLE_STATUSES.includes(cur.status)) throw new CourierError('Only confirmed orders that are not shipped yet can be booked.');
      if (cur.courierBooking?.active && cur.courierBooking?.trackingNumber && opts.body?.rebook !== true) {
        throw new CourierError(`Already booked with ${cur.courierBooking.courier}: ${cur.courierBooking.trackingNumber}.`);
      }
      const a = cur.courierAttempt;
      if (a) {
        const age = Date.now() - Date.parse(a.startedAt || '');
        if (a.state === 'IN_PROGRESS' && age < ATTEMPT_STALE_MS) {
          throw new CourierError('This order is being booked right now. Please wait a moment.', 'BOOKING_IN_PROGRESS');
        }
        // "unclear", or a booking that never finished (the server stopped while asking the courier)
        if (opts.body?.confirmNotBooked !== true) {
          throw new CourierError(
            `A booking sent to ${a.courierName || a.courier} on ${String(a.startedAt).slice(0, 16).replace('T', ' ')} UTC got no clear answer, so a parcel may already exist. ` +
              `Check the ${a.courierName || a.courier} portal for order ${cur.orderNumber || opts.orderId}: if it is booked there, add that tracking number to the order; if it is not, book again and confirm.`,
            'BOOKING_UNCLEAR'
          );
        }
      }
      t.update(ref, { courierAttempt: { id: attemptId, courier: opts.courier, courierName: info.name, state: 'IN_PROGRESS', startedAt, by: opts.by, ...(a ? { previous: { state: a.state, startedAt: a.startedAt }, confirmedNotBooked: true } : {}) } });
    });
    const releaseAttempt = async (unclear: boolean, note: string) => {
      await adminDb
        .runTransaction(async (t) => {
          const cur = ((await t.get(ref)).data() || {}) as any;
          if (cur.courierAttempt?.id !== attemptId) return;
          t.update(ref, unclear ? { 'courierAttempt.state': 'UNCLEAR', 'courierAttempt.note': note.slice(0, 300), 'courierAttempt.endedAt': new Date().toISOString() } : { courierAttempt: FieldValue.delete() });
        })
        .catch((e) => console.error('[couriers] booking claim update failed:', e?.message || e));
    };

    let phase: 'pickup' | 'book' = 'pickup';
    let bookedTn = '';
    let saved = false;
    try {
    // The seller ships from their own address (multi-vendor); house orders from the store's account address
    const sellerId = String(o.sellerId || '');
    let shipper = { name: '', phone: '', address: '', city: '', email: '' };
    if (sellerId && sellerId !== 'house') {
      const [s, p] = await Promise.all([adminDb.collection('sellers').doc(sellerId).get(), adminDb.collection('seller_private').doc(sellerId).get()]);
      const sd = (s.data() || {}) as any;
      const pd = (p.data() || {}) as any;
      shipper = {
        name: String(sd.shopName || sd.businessName || ''),
        phone: localPhone(sd.phone),
        address: String(pd.address || ''),
        city: String(sd.warehouseCity || sd.city || ''),
        email: String(sd.ownerEmail || ''),
      };
    }
    // The rider goes to the seller: if the seller has no pickup address in the store's courier account
    // yet, it is made there from the seller's own details (once; again only when the seller's address changes)
    let pickupCode = sellerId ? cfg.sellerPickup?.[sellerId]?.[opts.courier] : undefined;
    const adapter = ADAPTERS[opts.courier];
    if (sellerId && sellerId !== 'house' && adapter.addPickup) {
      const sig = [shipper.address, shipper.city, shipper.phone].join('|').toLowerCase().replace(/\s+/g, '').slice(0, 300);
      const auto = cfg.sellerPickupAuto?.[sellerId]?.[opts.courier] || '';
      const madeByStore = !!pickupCode && auto.startsWith(`${pickupCode}|`);
      if (!pickupCode || (madeByStore && auto !== `${pickupCode}|${sig}`)) {
        if (!shipper.address || !shipper.city || !shipper.phone) {
          throw new CourierError("The seller's pickup address, city or phone is missing. Add them in the seller's profile, or choose a pickup address in Admin → Couriers.");
        }
        const key = `${opts.courier}:${sellerId}`;
        let job = pickupJobs.get(key);
        if (!job) {
          job = adapter.addPickup(acc, shipper).finally(() => pickupJobs.delete(key));
          pickupJobs.set(key, job);
        }
        pickupCode = await job;
        await saveConfig({
          sellerPickup: { [sellerId]: { [opts.courier]: pickupCode } },
          sellerPickupAuto: { [sellerId]: { [opts.courier]: `${pickupCode}|${sig}` } },
        });
      }
    }
    // A courier that cannot make the seller's pickup address by itself (PostEx) would otherwise fall back
    // to the store's own pickup address: the rider would go to the store, not to the seller
    if (sellerId && sellerId !== 'house' && !pickupCode && info.pickupField && !adapter.addPickup) {
      throw new CourierError(
        `This seller has no ${info.name} pickup address yet. Add the seller's address in the ${info.name} portal, then choose it in Admin → Couriers → Seller pickup addresses.`,
        'NO_SELLER_PICKUP'
      );
    }

    const addr = o.shippingAddress || {};
    const city = String(addr.city || '').trim() || String(o.shippingAddressSummary || '').split(',').map((x: string) => x.trim()).filter(Boolean).slice(-2, -1)[0] || '';
    if (!city) throw new CourierError('The delivery city is missing on this order.');
    const items: any[] = Array.isArray(o.items) ? o.items : [];
    const pieces = Math.max(1, Math.min(99, Number(opts.body?.pieces) || items.reduce((n, it) => n + (Number(it.quantity) || 0), 0) || 1));
    // The real weight the seller declared (the same weight the customer's delivery charge was priced on)
    const weightKg = Math.max(0.1, Math.min(100, Number(opts.body?.weightKg) || Number(o.shippingCalculationSnapshot?.actualWeightKg) || Number(o.shippingCalculationSnapshot?.billableWeightKg) || 0.5));
    const cod = o.paymentMethod === 'COD' && o.paymentStatus !== 'PAID' ? Number(o.total) || 0 : 0;

    phase = 'book';
    const result = await ADAPTERS[opts.courier].book(acc, {
      orderRef: String(o.orderNumber || opts.orderId),
      customerName: String(o.customerName || '').slice(0, 100),
      customerPhone: String(o.customerPhone || addr.phoneNumber || ''),
      address: [addr.line1, addr.line2, addr.area].filter(Boolean).join(', ') || String(o.shippingAddressSummary || ''),
      city,
      altCity: String(addr.area || ''),
      codAmount: cod,
      pieces,
      weightKg,
      description: items.map((it) => `${it.quantity} x ${it.name}${it.variant ? ` (${it.variant})` : ''}`).join(', ').slice(0, 250) || 'Parcel',
      notes: str(opts.body?.notes, 200),
      pickupCode,
      shipper,
    });
    bookedTn = result.trackingNumber;

    const now = new Date().toISOString();
    const booking = {
      courier: info.name,
      courierId: opts.courier,
      trackingNumber: result.trackingNumber,
      ...(result.labelUrl ? { labelUrl: result.labelUrl } : {}),
      bookedAt: now,
      bookedBy: opts.by,
      active: true,
      codAmount: cod,
    };
    await ref.update({
      courierBooking: booking,
      courierName: info.name,
      trackingNumber: result.trackingNumber,
      updatedAt: now,
      trackingEvents: d.appendTrackingEvent(o.trackingEvents, { at: now, note: `Parcel booked with ${info.name} (tracking ${result.trackingNumber}).` }),
      courierAttempt: FieldValue.delete(),
    });
    saved = true;
    // The parcel goes through the store's courier account and the courier takes its charge from the
    // store, so the delivery fee the customer paid is the store's, not the seller's (once per order)
    const shipFee = Number(o.shippingFee) || 0;
    if (sellerId && sellerId !== 'house' && shipFee > 0) {
      const privRef = adminDb.collection('order_private').doc(opts.orderId);
      await adminDb.runTransaction(async (t) => {
        const ps = await t.get(privRef);
        const p = (ps.data() || {}) as any;
        if (!ps.exists || p.shippingToStore || p.payoutId) return;
        t.update(privRef, {
          sellerEarning: Number(Math.max(0, (Number(p.sellerEarning) || 0) - shipFee).toFixed(2)),
          shippingToStore: shipFee,
          updatedAt: now,
        });
      }).catch((err) => console.error('[couriers] shipping fee to store failed:', err?.message || err));
    }
    if (sellerId) d.forgetOrders(sellerId);
    return { courierName: info.name, trackingNumber: result.trackingNumber, labelUrl: result.labelUrl || null, hasLabel: Boolean(result.labelUrl || ADAPTERS[opts.courier].label) };
    } catch (err: any) {
      if (saved) throw err;
      // Booked with the courier but not saved here, or no clear answer to the booking request: keep the
      // claim as "unclear" so nobody books a second parcel before checking the courier's portal
      const unclear = Boolean(bookedTn) || (phase === 'book' && err instanceof CourierError && err.unclear);
      if (!unclear) {
        await releaseAttempt(false, '');
        throw err;
      }
      const note = bookedTn
        ? `${info.name} booked the parcel (tracking ${bookedTn}) but it could not be saved on the order.`
        : `${info.name} gave no answer to the booking request (${err?.message || err}).`;
      await releaseAttempt(true, note);
      throw new CourierError(
        `${note} A parcel may exist: check the ${info.name} portal for order ${o.orderNumber || opts.orderId} before booking again.`,
        'BOOKING_UNCLEAR'
      );
    }
  };

  app.post('/api/couriers/book', d.requireAdmin, async (req, res) => {
    try {
      res.json(await bookOrder({ orderId: str(req.body?.orderId, 128), courier: str(req.body?.courier, 20) as CourierId, by: 'store', body: req.body }));
    } catch (err) {
      fail(res, err, 'book');
    }
  });

  // Sellers book with the store's courier accounts (when the store allows it)
  /** Does this courier pick up in the city? null: could not be checked now */
  const picksUp = async (cfg: CourierConfig, id: CourierId, city: string): Promise<boolean | null> => {
    const adapter = ADAPTERS[id];
    if (!city || !adapter.picksUpIn) return null;
    try {
      return await adapter.picksUpIn(enabledAccount(cfg, id), city);
    } catch {
      return null;
    }
  };

  // Each courier with whether it picks up in the seller's city, and the courier the seller ships with
  app.get('/api/seller/couriers', d.requireSeller, async (req, res) => {
    try {
      const cfg = await loadConfig();
      const uid = (req as any).user.uid as string;
      const city = (await sellerInfo(uid, true)).city;
      const enabled = cfg.allowSellers === false ? [] : COURIER_CATALOG.filter((c) => cfg.accounts?.[c.id]?.enabled);
      const list = await Promise.all(enabled.map(async (c) => ({ id: c.id, label: c.label, picksUp: await picksUp(cfg, c.id, city) })));
      const chosen = courierOfSeller(cfg, uid);
      res.json({
        couriers: list,
        city,
        chosen: cfg.sellerCourier?.[uid] && chosen === cfg.sellerCourier[uid] ? chosen : null,
        defaultCourier: chosen && list.some((c) => c.id === chosen) ? chosen : list[0]?.id || null,
      });
    } catch (err) {
      fail(res, err, 'seller list');
    }
  });

  app.post('/api/seller/couriers/choose', d.requireSeller, async (req, res) => {
    try {
      const cfg = await loadConfig(true);
      if (cfg.allowSellers === false) return res.status(403).json({ error: 'Courier booking is not open for sellers.' });
      const uid = (req as any).user.uid as string;
      const id = str(req.body?.courier, 20) as CourierId;
      if (!courierInfo(id) || !cfg.accounts?.[id]?.enabled) return res.status(400).json({ error: 'Choose one of the store’s couriers.' });
      const city = (await sellerInfo(uid, true)).city;
      if (!city) return res.status(400).json({ error: 'Add your city (warehouse city) in your profile first.' });
      if ((await picksUp(cfg, id, city)) === false) {
        return res.status(400).json({ error: `${courierInfo(id)!.label} does not pick up parcels in ${city}. Choose another courier.` });
      }
      await saveConfig({ sellerCourier: { ...(cfg.sellerCourier || {}), [uid]: id } });
      res.json({ ok: true, chosen: id });
    } catch (err) {
      fail(res, err, 'seller choose');
    }
  });

  app.post('/api/seller/couriers/book', d.requireSeller, async (req, res) => {
    try {
      const cfg = await loadConfig();
      if (cfg.allowSellers === false) return res.status(403).json({ error: 'Courier booking is not open for sellers.' });
      const uid = (req as any).user.uid as string;
      res.json(await bookOrder({ orderId: str(req.body?.orderId, 128), courier: str(req.body?.courier, 20) as CourierId, sellerUid: uid, by: 'seller', body: req.body }));
    } catch (err) {
      fail(res, err, 'seller book');
    }
  });

  // The courier's label (airway bill) to print and stick on the parcel
  const sendLabel = async (res: express.Response, orderId: string, sellerUid?: string) => {
    const snap = await adminDb.collection('orders').doc(orderId).get();
    const o = snap.exists ? (snap.data() as any) : null;
    const b = o?.courierBooking;
    if (!o || (sellerUid && o.sellerId !== sellerUid) || !b?.trackingNumber) throw new CourierError('This order has no courier booking.');
    if (b.labelUrl) return res.json({ url: b.labelUrl });
    const adapter = ADAPTERS[b.courierId as CourierId];
    if (!adapter?.label) throw new CourierError(`Print the label from the ${b.courier} portal (tracking ${b.trackingNumber}).`);
    const cfg = await loadConfig();
    const out = await adapter.label(enabledAccount(cfg, b.courierId), b.trackingNumber);
    if (out.url) return res.json({ url: out.url });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="label-${o.orderNumber || orderId}.pdf"`);
    return res.send(out.pdf);
  };
  app.get('/api/couriers/label', d.requireAdmin, async (req, res) => {
    try {
      await sendLabel(res, str(req.query.orderId, 128));
    } catch (err) {
      fail(res, err, 'label');
    }
  });
  app.get('/api/seller/couriers/label', d.requireSeller, async (req, res) => {
    try {
      await sendLabel(res, str(req.query.orderId, 128), (req as any).user.uid);
    } catch (err) {
      fail(res, err, 'seller label');
    }
  });

  // ---------------------------------------------------------------- automatic tracking

  let syncing = false;
  const syncAll = async () => {
    if (syncing) return 'A check is already running.';
    syncing = true;
    let checked = 0;
    let changed = 0;
    let errors = 0;
    try {
      const cfg = await loadConfig();
      if (!COURIER_CATALOG.some((c) => cfg.accounts?.[c.id]?.enabled)) return 'No courier is connected.';
      // Only booked parcels still on the way are read (one small query)
      const snap = await adminDb.collection('orders').where('courierBooking.active', '==', true).limit(300).get();
      for (const doc of snap.docs) {
        const o = doc.data() as any;
        const b = o.courierBooking;
        if (!ACTIVE_STATUSES.includes(o.status)) {
          await doc.ref.update({ 'courierBooking.active': false });
          continue;
        }
        const acc = cfg.accounts?.[b?.courierId as CourierId];
        const adapter = ADAPTERS[b?.courierId as CourierId];
        if (!acc?.enabled || !adapter) continue;
        checked++;
        try {
          const t = await adapter.track(acc, b.trackingNumber);
          const now = new Date().toISOString();
          if (!t.status || t.status === b.lastStatus) {
            await doc.ref.update({ 'courierBooking.lastCheckedAt': now });
            continue;
          }
          let next = orderStatusFromCourier(t.status);
          const returning = Boolean(o.delivery?.returnStartedAt);
          // A parcel on its way back is never "delivered" or "out for delivery" again
          if (returning && next !== 'RETURNED') next = null;
          const order = ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED'];
          // The order only moves forward (never back from "out for delivery" to "shipped")
          const moves = next && order.indexOf(next) > order.indexOf(o.status) && !(next === 'SHIPPED' && order.includes(o.status));
          const bookingUpdate: Record<string, any> = {
            'courierBooking.lastStatus': t.status,
            'courierBooking.lastCheckedAt': now,
            ...(next === 'DELIVERED' || next === 'RETURNED' ? { 'courierBooking.active': false } : {}),
          };
          // Failed attempts and the way back are kept for the seller's parcel count (same fields as
          // POST /api/seller/orders/delivery); each new courier status is counted once
          const delivery = { ...(o.delivery || {}) };
          const problem = returning ? null : deliveryProblemFromCourier(t.status);
          if (problem === 'ATTEMPT') {
            delivery.attempts = [...(Array.isArray(delivery.attempts) ? delivery.attempts : []), { at: now, reason: t.status.slice(0, 120), by: 'COURIER' }].slice(-20);
          } else if (problem === 'RETURN_START') {
            Object.assign(delivery, { returnStartedAt: now, returnReason: t.status.slice(0, 120), returnBy: 'COURIER' });
          }
          if (next === 'RETURNED') Object.assign(delivery, { returnStartedAt: delivery.returnStartedAt || now, returnReceivedAt: now });
          const deliveryUpdate = problem || next === 'RETURNED' ? { delivery } : {};
          if (moves) {
            const updates: Record<string, any> & { status: string } = { status: next!, updatedAt: now, ...bookingUpdate, ...deliveryUpdate };
            if (next === 'DELIVERED' && o.paymentMethod === 'COD') updates.paymentStatus = 'PAID';
            if (next === 'RETURNED' && o.paymentMethod === 'CARD' && o.paymentStatus === 'PAID') updates.paymentStatus = 'REFUND_PENDING';
            await d.applyOrderStatusWithStock(doc.ref, updates);
          } else {
            await doc.ref.update({
              ...bookingUpdate,
              ...deliveryUpdate,
              trackingEvents: d.appendTrackingEvent(o.trackingEvents, {
                at: now,
                note:
                  problem === 'RETURN_START'
                    ? `${b.courier}: ${t.status}. The parcel is going back to the seller.`
                    : problem === 'ATTEMPT'
                      ? `${b.courier}: delivery attempt ${delivery.attempts.length}: ${t.status}`
                      : `${b.courier}: ${t.status}`,
              }),
            });
          }
          if (o.sellerId) d.forgetOrders(o.sellerId);
          changed++;
        } catch (err) {
          errors++;
          if (!(err instanceof CourierError)) console.error('[couriers] track failed:', err);
        }
      }
      return `Checked ${checked} parcel(s): ${changed} updated${errors ? `, ${errors} could not be checked` : ''}.`;
    } finally {
      syncing = false;
    }
  };

  const runSync = async () => {
    try {
      const note = await syncAll();
      if (note !== 'No courier is connected.') await saveConfig({ lastSyncAt: new Date().toISOString(), lastSyncNote: note });
      return note;
    } catch (err) {
      console.error('[couriers] sync failed:', err);
      return 'The check failed. It will try again later.';
    }
  };
  app.post('/api/couriers/sync', d.requireAdmin, async (_req, res) => {
    res.json({ note: await runSync() });
  });
  setTimeout(() => void runSync(), 5 * 60_000);
  setInterval(() => void runSync(), SYNC_EVERY_MS);

  // A cancelled order's parcel is cancelled with the courier too, so no rider comes for it. If the
  // courier refuses (already picked up), the order says so, to settle it in the courier's portal.
  const cancelBooking = async (orderId: string) => {
    const ref = adminDb.collection('orders').doc(orderId);
    const o = (await ref.get()).data() as any;
    const b = o?.courierBooking;
    if (!o || o.status !== 'CANCELLED' || !b?.active || !b.trackingNumber || !b.courierId) return;
    const adapter = ADAPTERS[b.courierId as CourierId];
    const name = b.courier || b.courierId;
    const now = new Date().toISOString();
    let note: string;
    let ok = false;
    try {
      if (!adapter?.cancel) throw new CourierError(`${name} has no cancel by API.`);
      await adapter.cancel(enabledAccount(await loadConfig(), b.courierId), b.trackingNumber);
      ok = true;
      note = `${name} booking ${b.trackingNumber} cancelled (order cancelled).`;
    } catch (err: any) {
      if (!(err instanceof CourierError)) console.error('[couriers] cancel failed:', err);
      note = `Could not cancel ${name} booking ${b.trackingNumber}: ${err?.message || err}. Cancel it in the ${name} portal.`;
    }
    await ref.update({
      courierBooking: { ...b, ...(ok ? { active: false, cancelledAt: now } : { cancelError: note, cancelTriedAt: now }) },
      updatedAt: now,
      trackingEvents: d.appendTrackingEvent(o.trackingEvents, { at: now, note }),
    });
    if (o.sellerId) d.forgetOrders(o.sellerId);
  };

  // ---------------------------------------------------------------- delivery charge at checkout
  // The customer's delivery charge = what the courier really charges for the parcel (asked from the
  // courier for the seller's city → the customer's city and the parcel's weight) + the store's margin.
  // One parcel per seller. Rates are kept for 6 hours, so a checkout costs almost no courier calls.
  const rateCache = new Map<string, { at: number; v: number }>();
  const sellerCache = new Map<string, { at: number; city: string; name: string }>();
  /** The seller's city (where the parcel leaves from) and shop name */
  const sellerInfo = async (sellerId: string, fresh = false) => {
    if (!sellerId || sellerId === 'house') return { city: '', name: '' };
    const hit = sellerCache.get(sellerId);
    if (!fresh && hit && Date.now() - hit.at < 3600_000) return hit;
    const sd = ((await adminDb.collection('sellers').doc(sellerId).get()).data() || {}) as any;
    const v = { at: Date.now(), city: String(sd.warehouseCity || sd.city || ''), name: String(sd.shopName || sd.businessName || '') };
    sellerCache.set(sellerId, v);
    return v;
  };
  const homeCache = new Map<string, { at: number; v: string }>();
  const originOf = async (courier: CourierId, acc: CourierAccount, sellerId: string) => {
    const city = (await sellerInfo(sellerId)).city;
    if (city || !ADAPTERS[courier].homeCity) return city;
    const hit = homeCache.get(courier);
    if (hit && Date.now() - hit.at < 3600_000) return hit.v;
    const v = await ADAPTERS[courier].homeCity!(acc);
    homeCache.set(courier, { at: Date.now(), v });
    return v;
  };

  /** Per courier: the delivery charge of each seller's parcel it could price (complete: all of them) */
  type CourierQuote = { id: CourierId; label: string; fee: number; perSeller: Record<string, number>; complete: boolean };
  const quoteParcels = async (
    parcels: Array<{ sellerId: string; weightKg: number; codAmount: number }>,
    destCity: string,
    only?: CourierId,
    altCity = ''
  ): Promise<CourierQuote[]> => {
    const cfg = await loadConfig();
    if (cfg.liveDeliveryRates === false || !destCity || !parcels.length) return [];
    const markup = markupOf(cfg);
    const out: CourierQuote[] = [];
    for (const c of COURIER_CATALOG) {
      if (only && c.id !== only) continue;
      const acc = cfg.accounts?.[c.id];
      const adapter = ADAPTERS[c.id];
      if (!acc?.enabled || !adapter.quote) continue;
      const perSeller: Record<string, number> = {};
      for (const p of parcels) {
        try {
          const origin = await originOf(c.id, acc, p.sellerId);
          const w = Math.max(0.1, Math.ceil(p.weightKg * 10) / 10);
          let v: number;
          if (adapter.localRates) {
            v = await adapter.quote(acc, { originCity: origin, destCity, altCity, weightKg: w, codAmount: p.codAmount });
          } else {
            // COD amount changes the cash-handling charge only in big steps, so it is rounded for the cache
            const cod = Math.ceil(p.codAmount / 5000) * 5000;
            const key = `${c.id}|${norm(origin)}|${norm(destCity)}|${norm(altCity)}|${w}|${cod}`;
            let base = rateCache.get(key);
            if (!base || Date.now() - base.at > 6 * 3600_000) {
              base = { at: Date.now(), v: await adapter.quote(acc, { originCity: origin, destCity, altCity, weightKg: w, codAmount: cod }) };
              rateCache.set(key, base);
            }
            v = base.v;
          }
          perSeller[p.sellerId] = Math.ceil(v * (1 + markup / 100));
        } catch (err) {
          if (!(err instanceof CourierError)) console.error(`[couriers] ${c.id} rate failed:`, err);
        }
      }
      const priced = Object.keys(perSeller).length;
      if (!priced) continue;
      out.push({ id: c.id, label: c.label, fee: Object.values(perSeller).reduce((s, n) => s + n, 0), perSeller, complete: priced === parcels.length });
    }
    return out.sort((a, b) => Number(b.complete) - Number(a.complete) || a.fee - b.fee);
  };

  /** The courier a seller's parcels go with: the seller's own choice, else the store's first courier */
  const courierOfSeller = (cfg: CourierConfig, sellerId: string): CourierId | null => {
    const own = sellerId && sellerId !== 'house' ? cfg.sellerCourier?.[sellerId] : undefined;
    if (own && cfg.accounts?.[own]?.enabled) return own;
    if (cfg.defaultCourier && cfg.accounts?.[cfg.defaultCourier]?.enabled) return cfg.defaultCourier;
    return null;
  };

  // The delivery charge of a cart: every courier's charge (for the customer to compare), and the one
  // that is really charged: each seller's parcel at the rate of the courier that seller ships with.
  // complete = every parcel priced; otherwise the fixed charge from Settings is used for the cart.
  const planDelivery = async (parcels: Array<{ sellerId: string; weightKg: number; codAmount: number }>, destCity: string, altCity = '') => {
    const quotes = await quoteParcels(parcels, destCity, undefined, altCity);
    const cfg = await loadConfig();
    const plan: Array<{ sellerId: string; sellerName: string; courierId: CourierId; label: string; fee: number; weightKg: number }> = [];
    for (const p of parcels) {
      const own = courierOfSeller(cfg, p.sellerId);
      // A seller who chose a courier ships with it: no other courier's rate stands in for it
      const ownChosen = p.sellerId !== 'house' && !!cfg.sellerCourier?.[p.sellerId] && own === cfg.sellerCourier[p.sellerId];
      const q =
        (own && quotes.find((x) => x.id === own && x.perSeller[p.sellerId] !== undefined)) ||
        (ownChosen ? undefined : [...quotes].filter((x) => x.perSeller[p.sellerId] !== undefined).sort((a, b) => a.perSeller[p.sellerId] - b.perSeller[p.sellerId])[0]);
      if (!q) continue;
      plan.push({ sellerId: p.sellerId, sellerName: (await sellerInfo(p.sellerId)).name, courierId: q.id, label: q.label, fee: q.perSeller[p.sellerId], weightKg: p.weightKg });
    }
    const complete = parcels.length > 0 && plan.length === parcels.length;
    return {
      couriers: quotes.filter((x) => x.complete).map(({ id, label, fee }) => ({ id, label, fee })),
      plan: complete ? plan : [],
      fee: complete ? plan.reduce((s, x) => s + x.fee, 0) : null,
    };
  };

  // ---------------------------------------------------------------- wrong weight: courier's extra to the seller
  // The courier weighed the parcel and charged more than for the weight the seller wrote on the product.
  // The owner enters the weight the courier charged (from the courier's invoice / portal); the extra
  // (courier's rate at that weight minus its rate at the declared weight) is charged to the seller's
  // commission balance, once per order. House products have no seller: the store keeps the cost.
  const requireFullAdmin: express.RequestHandler = (req, res, next) =>
    d.requireAdmin(req, res, () => {
      if (!['SUPER_ADMIN', 'ADMIN'].includes(String((req as any).user?.role || ''))) {
        return res.status(403).json({ error: 'Only the store owner or an admin can do this.' });
      }
      next();
    });
  app.post('/api/admin/wallet/courier-weight', requireFullAdmin, async (req, res) => {
    try {
      const orderId = str(req.body?.orderId, 128);
      const chargedKg = Math.round(Number(req.body?.chargedWeightKg) * 100) / 100;
      const confirm = req.body?.confirm === true;
      if (!orderId) return res.status(400).json({ error: 'Choose the order.' });
      if (!(chargedKg >= 0.1 && chargedKg <= 100)) return res.status(400).json({ error: 'Enter the weight the courier charged (0.1 – 100 kg).' });
      const oSnap = await adminDb.collection('orders').doc(orderId).get();
      const o = oSnap.data() as any;
      if (!o) return res.status(404).json({ error: 'Order not found.' });
      const b = o.courierBooking || {};
      const courierId = String(b.courierId || '') as CourierId;
      if (!b.trackingNumber || !ADAPTERS[courierId]?.quote) return res.status(400).json({ error: 'This order was not booked with a connected courier, so there is no courier charge to compare.' });
      const sellerId = String(o.sellerId || '');
      if (!sellerId || sellerId === 'house') return res.status(400).json({ error: "This is the store's own product: there is no seller to charge." });
      if (!d.chargeCourierWeight) return res.status(503).json({ error: 'The seller balance is not available right now.' });
      const declaredKg = Math.max(0.1, Number(o.shippingCalculationSnapshot?.actualWeightKg) || Number(o.shippingCalculationSnapshot?.billableWeightKg) || 0.5);
      if (chargedKg <= declaredKg) return res.status(400).json({ error: `The seller declared ${declaredKg} kg; the courier's weight is not more, so there is nothing to charge.` });
      const cfg = await loadConfig();
      const acc = cfg.accounts?.[courierId];
      if (!acc) return res.status(400).json({ error: 'This courier is not connected any more.' });
      const addr = o.shippingAddress || {};
      const destCity = String(addr.city || '').trim() || String(o.shippingAddressSummary || '').split(',').map((x: string) => x.trim()).filter(Boolean).slice(-2, -1)[0] || '';
      if (!destCity) return res.status(400).json({ error: 'The delivery city is missing on this order.' });
      const origin = await originOf(courierId, acc, sellerId);
      const cod = Number(b.codAmount) || 0;
      const [atDeclared, atCharged] = await Promise.all([
        ADAPTERS[courierId].quote!(acc, { originCity: origin, destCity, altCity: String(addr.area || ''), weightKg: declaredKg, codAmount: cod }),
        ADAPTERS[courierId].quote!(acc, { originCity: origin, destCity, altCity: String(addr.area || ''), weightKg: chargedKg, codAmount: cod }),
      ]);
      const extra = Math.round((atCharged - atDeclared) * 100) / 100;
      const result = { declaredKg, chargedKg, atDeclared: Math.round(atDeclared * 100) / 100, atCharged: Math.round(atCharged * 100) / 100, extra: Math.max(0, extra) };
      // First call shows the figures; the charge is made only when the owner confirms them
      if (!confirm || !(extra > 0)) return res.json({ success: true, charged: false, ...result });
      const note = `Order ${o.orderNumber}: the courier weighed the parcel at ${chargedKg} kg, but the product weight written was ${declaredKg} kg. The courier charged Rs ${result.atCharged} instead of Rs ${result.atDeclared}; the difference Rs ${result.extra} is yours to pay.`;
      const ch = await d.chargeCourierWeight(sellerId, result.extra, orderId, String(o.orderNumber || ''), note, String((req as any).user?.email || 'admin'));
      if (!ch) return res.status(409).json({ error: 'This order was already charged for the courier weight.' });
      await adminDb.collection('order_private').doc(orderId).set({ courierWeightCheck: { ...result, at: new Date().toISOString() } }, { merge: true });
      d.forgetOrders(sellerId);
      res.json({ success: true, charged: true, balance: ch.after, ...result });
    } catch (err) {
      fail(res, err, 'courier weight');
    }
  });

  // ---------------------------------------------------------------- Admin → Integrations
  const hasKey = (acc?: CourierAccount) => Boolean(acc?.secrets && Object.values(acc.secrets).some(Boolean));
  /** Parcels booked with this courier that are still on the way */
  const onTheWay = async (id: CourierId) => {
    const snap = await adminDb.collection('orders').where('courierBooking.active', '==', true).limit(300).get();
    // An order finished by hand keeps the mark until the next tracking run, so its status counts too
    return snap.docs.filter((x) => (x.data() as any).courierBooking?.courierId === id && ACTIVE_STATUSES.includes((x.data() as any).status)).length;
  };
  const control = {
    state: async (id: CourierId) => {
      const cfg = await loadConfig(true);
      return { saved: hasKey(cfg.accounts?.[id]), enabled: Boolean(cfg.accounts?.[id]?.enabled), onTheWay: await onTheWay(id), others: Object.entries(cfg.accounts || {}).filter(([x, a]) => x !== id && a?.enabled).length };
    },
    setEnabled: async (id: CourierId, enabled: boolean) => {
      const cfg = await loadConfig(true);
      const acc = cfg.accounts?.[id];
      if (!hasKey(acc)) throw new CourierError('Save the API key first.');
      await saveConfig({ accounts: { ...(cfg.accounts || {}), [id]: { ...acc, enabled } } });
    },
    /** Removes the saved keys; pickup address and rate card stay for the next time */
    disconnect: async (id: CourierId) => {
      const cfg = await loadConfig(true);
      const acc = cfg.accounts?.[id];
      if (!hasKey(acc)) return;
      // merge: true keeps old map entries, so every key is emptied by name
      await saveConfig({ accounts: { ...(cfg.accounts || {}), [id]: { ...acc, enabled: false, secrets: Object.fromEntries(Object.keys(acc!.secrets || {}).map((k) => [k, ''])) } } });
    },
  };
  return { cancelBooking, quoteParcels, planDelivery, control };
}
