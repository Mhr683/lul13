import {
  CartItem,
  CustomsMode,
  Product,
  ShippingCalculationSnapshot,
  ShippingZoneConfig,
  StoreSettings,
} from '../types/store';
import { originOf, sellerFeeFor, shipsToCountry } from './productShipping';
import { productTypeOf, typeInfo } from './productTypes';

export interface ShippingCalculationRequest {
  destinationCountryIso: string;
  items?: CartItem[];
  catalogProducts?: Product[];
  settings: StoreSettings;
  selectedCourier?: string;
  hasFreeShippingCoupon?: boolean;
  merchandiseSubtotalPkr?: number;
  discountPkr?: number;
  /** What sellers take off themselves (their bundles and codes): it comes off that seller's parcel only */
  sellerDiscounts?: Record<string, number>;
  billableWeightKg?: number;
  actualWeightKg?: number;
  volumetricWeightKg?: number;
}

export interface ShippingCalculationResponse {
  isDomestic: boolean;
  destinationCountryIso: string;
  zoneName: string;
  carrier: string;
  availableCouriers: string[];
  actualWeightKg: number;
  volumetricWeightKg: number;
  billableWeightKg: number;
  baseFee: number;
  additionalWeightFee: number;
  freeShippingApplied: boolean;
  finalShippingFee: number;
  currency: string;
  customsMode: CustomsMode;
  customsNotice: string;
  estimatedDelivery: string;
  requiresManualQuote: boolean;
  quoteAllowed: boolean;
  explanation: string;
  /** Names of cart products whose seller does not ship to this country */
  unshippableItems?: string[];
}

/**
 * Reusable server/client Shipping Service
 * Computes actual, volumetric and billable weights, destination zone rates,
 * domestic slab rules, and international manual quote criteria.
 */
export class ShippingCalculationService {
  /**
   * Pure deterministic calculation for Pakistan domestic shipping slab rule
   * Default rates:
   * - Base fee: PKR 250
   * - Included weight: 1.0 kg
   * - Additional weight: PKR 120 per additional kg (fractional kg rounded up via Math.ceil)
   * - Free shipping threshold: PKR 10,000 (calculated on merchandise subtotal after discounts)
   */
  static calculateDomesticRate(
    billableWeightKg: number,
    merchandiseSubtotalPkr: number,
    options?: {
      baseFee?: number;
      includedWeightKg?: number;
      perAdditionalKg?: number;
      freeShippingThreshold?: number;
      hasFreeShippingCoupon?: boolean;
      discountPkr?: number;
    }
  ): {
    shippingFee: number;
    freeShippingApplied: boolean;
    baseFee: number;
    additionalWeightFee: number;
    extraWeightKg: number;
    extraSlabs: number;
    explanation: string;
  } {
    const baseFee = options?.baseFee ?? 250;
    const includedWeightKg = options?.includedWeightKg ?? 1.0;
    const perAdditionalKg = options?.perAdditionalKg ?? 120;
    const freeShippingThreshold = options?.freeShippingThreshold ?? 10000;
    const discountPkr = options?.discountPkr ?? 0;
    const hasFreeShippingCoupon = Boolean(options?.hasFreeShippingCoupon);

    // Free shipping threshold is evaluated on net merchandise subtotal after discounts
    const netMerchandiseSubtotal = Math.max(0, merchandiseSubtotalPkr - discountPkr);
    const isEligibleForFreeShipping =
      hasFreeShippingCoupon ||
      (freeShippingThreshold > 0 && netMerchandiseSubtotal >= freeShippingThreshold);

    if (isEligibleForFreeShipping) {
      return {
        shippingFee: 0,
        freeShippingApplied: true,
        baseFee,
        additionalWeightFee: 0,
        extraWeightKg: 0,
        extraSlabs: 0,
        explanation: `Complimentary Domestic Delivery applied (Net subtotal PKR ${netMerchandiseSubtotal.toLocaleString()} meets or exceeds threshold PKR ${freeShippingThreshold.toLocaleString()}).`,
      };
    }

    const extraWeightKg = Math.max(0, billableWeightKg - includedWeightKg);
    // Rounding rule: any fractional kg beyond included weight counts as the next full 1 kg slab
    const extraSlabs = Math.ceil(extraWeightKg);
    const additionalWeightFee = extraSlabs * perAdditionalKg;
    const shippingFee = baseFee + additionalWeightFee;

    return {
      shippingFee,
      freeShippingApplied: false,
      baseFee,
      additionalWeightFee,
      extraWeightKg: Number(extraWeightKg.toFixed(2)),
      extraSlabs,
      explanation: `Base fee PKR ${baseFee} (first ${includedWeightKg}kg) + ${extraSlabs} additional kg slab(s) @ PKR ${perAdditionalKg}/kg = PKR ${shippingFee}.`,
    };
  }

  /**
   * Parse dimension string like "30cm x 20cm x 10cm" or "30 x 20 x 10" into cm tuple
   */
  static parseDimensions(dimStr?: string): { length: number; width: number; height: number } {
    if (!dimStr) return { length: 25, width: 20, height: 10 };
    const matches = dimStr.match(/(\d+(?:\.\d+)?)/g);
    if (matches && matches.length >= 3) {
      return {
        length: Math.max(1, parseFloat(matches[0])),
        width: Math.max(1, parseFloat(matches[1])),
        height: Math.max(1, parseFloat(matches[2])),
      };
    }
    return { length: 25, width: 20, height: 10 };
  }

  /**
   * Calculate comprehensive shipment metrics
   */
  static calculate(req: ShippingCalculationRequest): ShippingCalculationResponse {
    // Downloads, services and subscriptions do not go by courier (src/services/productTypes.ts): only
    // the other items count, and a parcel with nothing to ship has no delivery charge
    const kindShips = (productId: string) => typeInfo(productTypeOf((req.catalogProducts || []).find((p) => p.id === productId))).ships;
    const shipItems = (req.items || []).filter((it) => kindShips(it.productId));
    if ((req.items || []).length && !shipItems.length) {
      const none = this.calculateStoreRate({ ...req, items: [] });
      return {
        ...none,
        actualWeightKg: 0,
        volumetricWeightKg: 0,
        billableWeightKg: 0,
        baseFee: 0,
        additionalWeightFee: 0,
        finalShippingFee: 0,
        freeShippingApplied: false,
        requiresManualQuote: false,
        estimatedDelivery: 'No delivery needed',
      };
    }
    if (shipItems.length !== (req.items || []).length) req = { ...req, items: shipItems };
    const store = this.calculateStoreRate(req);
    const destIso = store.destinationCountryIso;
    const products = (req.items || [])
      .map((item) => (req.catalogProducts || []).find((p) => p.id === item.productId))
      .filter(Boolean) as Product[];
    const unshippable = products.filter((p) => !shipsToCountry(p, destIso)).map((p) => p.name);
    const sellerFees = products.map((p) => sellerFeeFor(p, destIso));
    const result: ShippingCalculationResponse = unshippable.length ? { ...store, unshippableItems: unshippable } : store;
    if (!sellerFees.some((f) => f !== undefined)) return result;

    // The seller's own shipping fee: one parcel per seller, so the highest product fee is charged once.
    // Products without a fee of their own still need the store's rate for the same parcel.
    const ownFee = Math.max(...(sellerFees.filter((f) => f !== undefined) as number[]));
    const needsStoreRate = sellerFees.some((f) => f === undefined);
    if (needsStoreRate && store.requiresManualQuote) return result;
    const free = Boolean(req.hasFreeShippingCoupon);
    const finalShippingFee = free ? 0 : Math.max(ownFee, needsStoreRate ? store.finalShippingFee : 0);
    const days = Math.max(0, ...products.map((p) => p.shipping?.handlingDays || 0));
    return {
      ...result,
      zoneName: destIso === originOf(products[0]) ? `Local delivery in ${destIso} (seller rate)` : `${store.zoneName} (seller rate)`,
      baseFee: finalShippingFee,
      additionalWeightFee: 0,
      freeShippingApplied: free,
      finalShippingFee,
      requiresManualQuote: false,
      quoteAllowed: false,
      estimatedDelivery: days ? `Ships within ${days} day${days === 1 ? '' : 's'}, then ${store.estimatedDelivery}` : store.estimatedDelivery,
      explanation: free
        ? 'Free shipping coupon applied.'
        : `Seller's shipping rate for this parcel: PKR ${finalShippingFee.toLocaleString()}.`,
    };
  }

  /**
   * Shipping for a whole cart: one parcel (and one fee) per seller, the way orders/create splits
   * the order, so the checkout total matches what the server charges.
   */
  static calculateBySeller(req: ShippingCalculationRequest): ShippingCalculationResponse {
    const catalog = req.catalogProducts || [];
    const sellerOf = (productId: string) => catalog.find((p) => p.id === productId)?.sellerId || 'house';
    const groups = new Map<string, CartItem[]>();
    for (const item of req.items || []) {
      const sid = sellerOf(item.productId);
      groups.set(sid, [...(groups.get(sid) || []), item]);
    }
    const own = req.sellerDiscounts || {};
    const ownAll = Object.values(own).reduce((s, n) => s + n, 0);
    if (groups.size <= 1) return this.calculate(ownAll ? { ...req, discountPkr: Number(((req.discountPkr || 0) + ownAll).toFixed(2)) } : req);
    const subtotal = (req.items || []).reduce((s, it) => s + (catalog.find((p) => p.id === it.productId)?.price ?? it.price) * it.quantity, 0);
    const left = subtotal - ownAll;
    const parts = [...groups.entries()].map(([sid, groupItems]) => {
      const groupSubtotal = groupItems.reduce((s, it) => s + (catalog.find((p) => p.id === it.productId)?.price ?? it.price) * it.quantity, 0);
      const ownOff = own[sid] || 0;
      const share = left > 0 ? (groupSubtotal - ownOff) / left : 0;
      return this.calculate({
        ...req,
        items: groupItems,
        merchandiseSubtotalPkr: groupSubtotal,
        discountPkr: Number(((req.discountPkr || 0) * share + ownOff).toFixed(2)),
      });
    });
    const sum = (k: 'actualWeightKg' | 'volumetricWeightKg' | 'billableWeightKg' | 'baseFee' | 'additionalWeightFee' | 'finalShippingFee') =>
      Number(parts.reduce((s, p) => s + p[k], 0).toFixed(2));
    const unshippable = parts.flatMap((p) => p.unshippableItems || []);
    return {
      ...parts[0],
      actualWeightKg: sum('actualWeightKg'),
      volumetricWeightKg: sum('volumetricWeightKg'),
      billableWeightKg: sum('billableWeightKg'),
      baseFee: sum('baseFee'),
      additionalWeightFee: sum('additionalWeightFee'),
      finalShippingFee: sum('finalShippingFee'),
      freeShippingApplied: parts.every((p) => p.freeShippingApplied),
      requiresManualQuote: parts.some((p) => p.requiresManualQuote),
      quoteAllowed: parts.some((p) => p.quoteAllowed),
      ...(unshippable.length ? { unshippableItems: unshippable } : {}),
      explanation: `${parts.length} parcels (one per seller): ${parts.map((p) => `PKR ${p.finalShippingFee.toLocaleString()}`).join(' + ')}.`,
    };
  }

  /** The store's own rates (Pakistan slabs, international zones or a manual quote) */
  static calculateStoreRate(req: ShippingCalculationRequest): ShippingCalculationResponse {
    const {
      destinationCountryIso,
      items = [],
      catalogProducts = [],
      settings,
      selectedCourier,
      hasFreeShippingCoupon = false,
      merchandiseSubtotalPkr,
      discountPkr = 0,
    } = req;

    const destIso = (destinationCountryIso || 'PK').toUpperCase().trim();
    const isDomestic = destIso === 'PK';

    // 1. Calculate Subtotal, Actual Weight, and Volumetric Weight
    // Prices are stored in PKR, so the subtotal needs no currency conversion.
    // Weights are always computed from the items so the browser and the server
    // arrive at the same shipping fee.
    let subtotalPkr = merchandiseSubtotalPkr ?? 0;
    let totalActualWeightKg = req.actualWeightKg ?? 0;
    let totalVolumetricWeightKg = req.volumetricWeightKg ?? 0;

    if (items.length > 0) {
      let computedSubtotal = 0;
      let computedActual = 0;
      let computedVolumetric = 0;

      for (const item of items) {
        const prod = catalogProducts.find((p) => p.id === item.productId);
        const unitPrice = prod ? prod.price : item.price;
        computedSubtotal += unitPrice * item.quantity;

        const unitWeight = prod?.weightKg ?? 0.8;
        computedActual += unitWeight * item.quantity;

        const dims = this.parseDimensions(prod?.dimensions);
        const divisor = settings.domesticVolumetricDivisor || 5000;
        const volWeightItem = (dims.length * dims.width * dims.height) / divisor;
        computedVolumetric += volWeightItem * item.quantity;
      }

      if (merchandiseSubtotalPkr === undefined) subtotalPkr = computedSubtotal;
      if (req.actualWeightKg === undefined) totalActualWeightKg = computedActual;
      if (req.volumetricWeightKg === undefined) totalVolumetricWeightKg = computedVolumetric;
    }

    const calculatedBillable = Math.max(totalActualWeightKg, totalVolumetricWeightKg);
    const billableWeightKg = req.billableWeightKg !== undefined
      ? req.billableWeightKg
      : Math.max(0.1, Number(calculatedBillable.toFixed(2)));

    // 2. Domestic Pakistan Calculation
    if (isDomestic) {
      // A fresh store has no courier list saved in settings yet
      const domesticCouriers =
        Array.isArray(settings.domesticSupportedCouriers) && settings.domesticSupportedCouriers.length > 0
          ? settings.domesticSupportedCouriers
          : ['TCS', 'Leopards', 'M&P', 'PostEx', 'Trax'];
      const carrier = selectedCourier || domesticCouriers[0];
      const domesticResult = this.calculateDomesticRate(billableWeightKg, subtotalPkr, {
        baseFee: settings.domesticBaseFee ?? 250,
        includedWeightKg: settings.domesticIncludedWeightKg ?? 1.0,
        perAdditionalKg: settings.domesticAdditionalPerKg ?? 120,
        freeShippingThreshold: settings.domesticFreeShippingThreshold ?? 10000,
        hasFreeShippingCoupon,
        discountPkr,
      });

      return {
        isDomestic: true,
        destinationCountryIso: 'PK',
        zoneName: 'Pakistan Domestic',
        carrier,
        availableCouriers: domesticCouriers,
        actualWeightKg: Number(totalActualWeightKg.toFixed(2)),
        volumetricWeightKg: Number(totalVolumetricWeightKg.toFixed(2)),
        billableWeightKg,
        baseFee: domesticResult.baseFee,
        additionalWeightFee: domesticResult.additionalWeightFee,
        freeShippingApplied: domesticResult.freeShippingApplied,
        finalShippingFee: domesticResult.shippingFee,
        currency: 'PKR',
        customsMode: 'NOT_APPLICABLE',
        customsNotice: 'Domestic National Delivery: Standard Sales Tax included. No customs duties apply within Pakistan.',
        estimatedDelivery: '2–4 business days via verified courier',
        requiresManualQuote: false,
        quoteAllowed: false,
        explanation: domesticResult.explanation,
      };
    }

    // 3. International Calculation via Configured Shipping Zones
    const matchingZone = settings.internationalZones?.find((z) =>
      z.countries.includes(destIso)
    );

    if (matchingZone) {
      const carrier = selectedCourier || matchingZone.courier;
      const isEligibleForFreeShipping =
        hasFreeShippingCoupon ||
        (Boolean(matchingZone.freeShippingThreshold) &&
          subtotalPkr >= (matchingZone.freeShippingThreshold || Infinity));

      let baseFee = matchingZone.baseFee;
      let additionalWeightFee = 0;
      let finalShippingFee = 0;

      if (isEligibleForFreeShipping) {
        finalShippingFee = 0;
      } else {
        const includedWeight = matchingZone.includedWeightKg || 1.0;
        const extraWeight = Math.max(0, billableWeightKg - includedWeight);
        const extraSlabs = Math.ceil(extraWeight);
        additionalWeightFee = extraSlabs * matchingZone.perAdditionalKgFee;
        finalShippingFee = baseFee + additionalWeightFee;
      }

      const customsNotice =
        matchingZone.customsMode === 'DAP'
          ? 'Delivered at Place (DAP): International buyer / importer is responsible for destination country customs clearance, import tariffs, and local VAT.'
          : matchingZone.customsMode === 'DDP'
          ? 'Delivered Duty Paid (DDP): Seller arranges customs clearance and prepays destination duties.'
          : 'Customs declaration attached with invoice.';

      return {
        isDomestic: false,
        destinationCountryIso: destIso,
        zoneName: matchingZone.name,
        carrier,
        availableCouriers: [carrier],
        actualWeightKg: Number(totalActualWeightKg.toFixed(2)),
        volumetricWeightKg: Number(totalVolumetricWeightKg.toFixed(2)),
        billableWeightKg,
        baseFee,
        additionalWeightFee,
        freeShippingApplied: isEligibleForFreeShipping,
        finalShippingFee,
        currency: 'PKR',
        customsMode: matchingZone.customsMode,
        customsNotice,
        estimatedDelivery: matchingZone.estimatedDelivery,
        requiresManualQuote: false,
        quoteAllowed: true,
        explanation: isEligibleForFreeShipping
          ? `Complimentary International Shipping to ${matchingZone.name}.`
          : `Zone "${matchingZone.name}" rate: PKR ${baseFee.toLocaleString()} base + ${additionalWeightFee.toLocaleString()} weight surcharge (${billableWeightKg}kg billable).`,
      };
    }

    // 4. International Destination without configured zone -> Requires Manual Quote
    return {
      isDomestic: false,
      destinationCountryIso: destIso,
      zoneName: 'International (Unlisted Zone)',
      carrier: 'Custom Courier Concierge (DHL / FedEx)',
      availableCouriers: ['DHL Express Concierge', 'FedEx International'],
      actualWeightKg: Number(totalActualWeightKg.toFixed(2)),
      volumetricWeightKg: Number(totalVolumetricWeightKg.toFixed(2)),
      billableWeightKg,
      baseFee: 0,
      additionalWeightFee: 0,
      freeShippingApplied: false,
      finalShippingFee: 0,
      currency: 'PKR',
      customsMode: 'DAP',
      customsNotice: 'International Destination: Requires custom courier freight quote and clearance review.',
      estimatedDelivery: 'Subject to concierge courier quote',
      requiresManualQuote: true,
      quoteAllowed: settings.allowInternationalManualQuotes,
      explanation: `No automatic courier tariff configured for country ${destIso}. You may submit a formal International Shipping Quote Request. Our logistics concierge will assess weight (${billableWeightKg}kg) and issue a binding freight quote.`,
    };
  }

  /**
   * Convert Calculation to Persistent Order Snapshot
   */
  static createSnapshot(resp: ShippingCalculationResponse): ShippingCalculationSnapshot {
    return {
      destCountryIso: resp.destinationCountryIso,
      destZoneName: resp.zoneName,
      carrier: resp.carrier,
      actualWeightKg: resp.actualWeightKg,
      volumetricWeightKg: resp.volumetricWeightKg,
      billableWeightKg: resp.billableWeightKg,
      baseFee: resp.baseFee,
      additionalWeightFee: resp.additionalWeightFee,
      freeShippingApplied: resp.freeShippingApplied,
      finalShippingFee: resp.finalShippingFee,
      currency: resp.currency,
      customsMode: resp.customsMode,
      customsNotice: resp.customsNotice,
      estimatedDelivery: resp.estimatedDelivery,
      requiresManualQuote: resp.requiresManualQuote,
      calculatedAt: new Date().toISOString(),
    };
  }
}

export const COURIER_OPTIONS: Array<{ name: string; label: string }> = [
  { name: 'TCS', label: 'TCS Express' },
  { name: 'Leopards', label: 'Leopards Courier' },
  { name: 'PostEx', label: 'PostEx Logistics' },
  { name: 'M&P', label: 'M&P Express (Muller & Phipps)' },
  { name: 'Trax', label: 'Trax Logistics (Sonic)' },
  { name: 'BlueEx', label: 'BlueEx Courier' },
  { name: 'Call Courier', label: 'Call Courier' },
  { name: 'Other', label: 'Other Courier' },
];

export const SUPPLIER_OPTIONS: string[] = ['Oshi', 'YourMart', 'HHC', 'Own Stock', 'Other'];

/**
 * Auto-generate tracking URL from courierName + trackingNumber using public tracking portals
 */
export function generateCourierTrackingUrl(courierName: string, trackingNumber: string): string {
  if (!trackingNumber) return '';
  const cleanTrack = encodeURIComponent(trackingNumber.trim());
  const courier = (courierName || '').toLowerCase().trim();

  if (courier.includes('tcs')) {
    return `https://www.tcsexpress.com/tracking?consignmentNo=${cleanTrack}`;
  }
  if (courier.includes('leopard')) {
    return `https://www.leopardscourier.com/leopard-tracking/?track_no=${cleanTrack}`;
  }
  if (courier.includes('postex')) {
    return `https://postex.pk/tracking?trackingNumber=${cleanTrack}`;
  }
  if (courier.includes('m&p') || courier.includes('mulphilog') || courier.includes('muller')) {
    return `https://mulphilog.com/track-trace/?cn=${cleanTrack}`;
  }
  if (courier.includes('trax') || courier.includes('sonic')) {
    return `https://sonic.pk/tracking?tracking_number=${cleanTrack}`;
  }
  if (courier.includes('blueex') || courier.includes('blue ex')) {
    return `https://www.blue-ex.com/tracking?tracklog=${cleanTrack}`;
  }
  if (courier.includes('call courier') || courier.includes('callcourier')) {
    return `https://cod.callcourier.com.pk/Booking/AfterSaveResult/${cleanTrack}`;
  }
  return '';
}
