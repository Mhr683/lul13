import { checkPhone } from './intlAddress';

// Seller (vendor) application for sellers from any country: who they are, where they operate and
// ship from, tax number and how they are paid. Shared by Seller Center (form hints) and the server
// (the check that counts).

export type SellerType = 'INDIVIDUAL' | 'BUSINESS';
export type PayoutMethod = 'PK_BANK' | 'IBAN' | 'US_ACH' | 'PAYONEER';

export const PAYOUT_METHODS: { id: PayoutMethod; label: string; hint: string }[] = [
  { id: 'PK_BANK', label: 'Pakistani bank / wallet', hint: 'Bank or wallet account in Pakistan (IBAN or account number)' },
  { id: 'IBAN', label: 'Bank account with IBAN', hint: 'Europe, UK, Gulf, Turkey and most countries: IBAN + SWIFT/BIC' },
  { id: 'US_ACH', label: 'US bank (routing number)', hint: 'United States: 9-digit routing number + account number' },
  { id: 'PAYONEER', label: 'Payoneer', hint: 'Any country: the email of your Payoneer account' },
];

export interface PayoutDetails {
  method: PayoutMethod;
  accountHolder: string;
  bankName?: string;
  /** PK_BANK: account number or PK IBAN; US_ACH: account number */
  accountNumber?: string;
  iban?: string;
  swift?: string;
  routingNumber?: string;
  payoneerEmail?: string;
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
/** Tax number as typed: upper case, symbols other than space . / - dropped */
export const cleanTaxId = (v: unknown) =>
  clean(v, 40).toUpperCase().replace(/[^A-Z0-9 ./-]/g, '').replace(/^[^A-Z0-9]+/, '').replace(/\s+/g, ' ').trim().slice(0, 30);
/** At least 3 letters or digits (NTN, VAT, EIN, TRN ...) */
export const taxIdOk = (v: string) => cleanTaxId(v).replace(/[^A-Z0-9]/g, '').length >= 3;
export const TAX_ID_PROBLEM = 'Tax ID / NTN (at least 3 letters or digits)';
/** Account number / IBAN / SWIFT as typed: spaces, dashes and dots removed, upper case */
export const cleanAccount = (v: unknown) => clean(v, 60).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
export const ibanProblem = (iban: string) =>
  /^PK/.test(iban)
    ? `IBAN (a Pakistani IBAN is PK + 22 letters/digits, ${iban.length} given; please copy it from your bank app or cheque book)`
    : 'IBAN (one letter or digit is wrong or missing; please copy it from your bank app)';
export const SWIFT_PROBLEM = 'SWIFT / BIC (8 or 11 letters/digits, e.g. EBILAEAD; you can also leave it empty)';

/** IBAN with a valid checksum (ISO 13616, mod 97) */
export function isValidIban(raw: string): boolean {
  const iban = String(raw || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of moved) {
    const n = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

/** US ABA routing number (9 digits with checksum) */
export function isValidRoutingNumber(raw: string): boolean {
  const r = String(raw || '').replace(/\D/g, '');
  if (r.length !== 9) return false;
  const d = r.split('').map(Number);
  return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0;
}

export const isSwift = (v: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v);

export interface VendorApplication {
  sellerType: SellerType;
  shopName: string;
  ownerName: string;
  /** Registered business name (businesses) */
  businessName?: string;
  countryCode: string;
  phone: string;
  city: string;
  /** Where orders are shipped from */
  warehouseCountry: string;
  warehouseCity: string;
  // private (only the seller and the store's admins see these)
  idNumber: string; // CNIC in Pakistan; national ID / passport elsewhere
  taxId?: string; // NTN / VAT / EIN / TRN ...
  address: string;
  payout: PayoutDetails;
}

/** Checks how a seller is paid; used by the application and by a later change of the account */
export function checkPayout(raw: any, isPk: boolean, ownerName = '', legacy: any = {}): { payout: PayoutDetails; problems: string[] } {
  const problems: string[] = [];
  const p = raw || {};
  const method: PayoutMethod = ['PK_BANK', 'IBAN', 'US_ACH', 'PAYONEER'].includes(p.method) ? p.method : isPk ? 'PK_BANK' : 'IBAN';
  const payout: PayoutDetails = { method, accountHolder: clean(p.accountHolder || legacy.accountTitle, 80) };
  if (method !== 'PAYONEER' && payout.accountHolder.length < 3) problems.push('Account holder name');
  if (method === 'PK_BANK') {
    payout.bankName = clean(p.bankName || legacy.bankName, 60);
    payout.accountNumber = cleanAccount(p.accountNumber || legacy.accountNumber);
    if ((payout.bankName || '').length < 2) problems.push('Bank / wallet name');
    if (/^PK/.test(payout.accountNumber) ? !isValidIban(payout.accountNumber) : (payout.accountNumber || '').length < 8) {
      problems.push(/^PK/.test(payout.accountNumber || '') ? ibanProblem(payout.accountNumber || '') : 'Account number / IBAN (at least 8 digits)');
    }
  } else if (method === 'IBAN') {
    payout.bankName = clean(p.bankName, 60);
    payout.iban = cleanAccount(p.iban);
    payout.swift = cleanAccount(p.swift).slice(0, 11);
    if (!isValidIban(payout.iban)) problems.push(ibanProblem(payout.iban));
    // SWIFT is optional; payouts inside Pakistan do not use it, so a wrong one there is just left out
    if (payout.swift && !isSwift(payout.swift)) {
      if (isPk) delete payout.swift;
      else problems.push(SWIFT_PROBLEM);
    }
  } else if (method === 'US_ACH') {
    payout.bankName = clean(p.bankName, 60);
    payout.routingNumber = clean(p.routingNumber, 12).replace(/\D/g, '');
    payout.accountNumber = clean(p.accountNumber, 20).replace(/\D/g, '');
    if (!isValidRoutingNumber(payout.routingNumber)) problems.push('Routing number (9 digits)');
    if ((payout.accountNumber || '').length < 4) problems.push('US account number');
  } else {
    payout.payoneerEmail = clean(p.payoneerEmail, 120).toLowerCase();
    if (!isEmail(payout.payoneerEmail)) problems.push('Payoneer email');
    if (!payout.accountHolder) payout.accountHolder = ownerName;
  }
  return { payout, problems };
}

/** The same account in the three fields older screens read; written together with `payout` every time */
export const legacyBankOf = (p: PayoutDetails) => ({
  bankName: p.bankName || (p.method === 'PAYONEER' ? 'Payoneer' : ''),
  accountTitle: p.accountHolder,
  accountNumber: p.iban || p.accountNumber || p.payoneerEmail || '',
});

/** CNIC (13 digits) in Pakistan; national ID / passport number elsewhere */
export const cleanIdNumber = (v: unknown, isPk: boolean) => (isPk ? clean(v, 30).replace(/[^\d-]/g, '') : clean(v, 30).toUpperCase());
const ID_SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
export const idNumberProblem = (id: string, isPk: boolean) => {
  if (isPk) return id.split('-').join('').length === 13 ? '' : 'CNIC (13 digits)';
  return id.length >= 5 && id.length <= 30 && [...id].every((sign) => ID_SIGNS.includes(sign)) ? '' : 'National ID / passport number';
};

/** Only the last 4 characters of an account or ID number: "•••• 6702" */
export const lastFour = (v: unknown) => {
  const s = String(v ?? '').replace(/[^A-Za-z0-9]/g, '');
  return s ? `•••• ${s.slice(-4)}` : '';
};
/** Where the money goes, for the seller's own page and e-mails: bank, name and the last 4 characters */
export const maskedPayout = (p?: Partial<PayoutDetails> | null, legacy?: { bankName?: string; accountTitle?: string; accountNumber?: string }) => {
  const bank = p?.method ? (p.method === 'PAYONEER' ? 'Payoneer' : p.bankName || PAYOUT_METHODS.find((m) => m.id === p.method)?.label || '') : legacy?.bankName || 'Bank';
  const holder = (p?.method ? p.accountHolder : legacy?.accountTitle) || '';
  const number = p?.method ? p.iban || p.accountNumber || p.payoneerEmail || '' : legacy?.accountNumber || '';
  if (!number) return null;
  const [local, domain] = number.split('@');
  return { bank, holder, number: domain ? `${local.slice(0, 2)}•••@${domain}` : lastFour(number) };
};

/** Checks a seller application; returns the cleaned application or every problem found */
export function checkVendorApplication(b: any): { ok: true; app: VendorApplication; phoneE164: string } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const sellerType: SellerType = b?.sellerType === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL';
  const countryCode = clean(b?.countryCode || 'PK', 2).toUpperCase();
  const isPk = countryCode === 'PK';
  const shopName = clean(b?.shopName, 60);
  const ownerName = clean(b?.ownerName, 80);
  const businessName = clean(b?.businessName, 120);
  const city = clean(b?.city, 60);
  const warehouseCountry = clean(b?.warehouseCountry || countryCode, 2).toUpperCase();
  const warehouseCity = clean(b?.warehouseCity || city, 60);
  const address = clean(b?.address, 300);
  // Tax number as people type it ("NTN: 1234567-8", "#123..."): odd symbols are dropped, separators kept
  const taxId = cleanTaxId(b?.taxId);

  if (!/^[A-Z]{2}$/.test(countryCode)) problems.push('Country of operation');
  if (shopName.length < 3) problems.push('Shop name');
  if (ownerName.length < 3) problems.push('Your full name');
  if (sellerType === 'BUSINESS' && businessName.length < 3) problems.push('Registered business name');
  const phone = checkPhone(countryCode, String(b?.phone || ''));
  if (!phone.valid) problems.push(`Mobile number (${phone.message || 'not valid for the country'})`);
  if (city.length < 2) problems.push('City');
  if (address.length < 8) problems.push('Business / warehouse address');
  if (!/^[A-Z]{2}$/.test(warehouseCountry)) problems.push('Warehouse country');
  if (warehouseCity.length < 2) problems.push('Warehouse city');

  // Identity: CNIC (13 digits) in Pakistan; national ID / passport number elsewhere
  const idNumber = cleanIdNumber(b?.idNumber ?? b?.cnic, isPk);
  const idProblem = idNumberProblem(idNumber, isPk);
  if (idProblem) problems.push(idProblem);
  // Tax number: required for businesses (NTN / VAT / EIN / TRN ...), optional for individuals
  if (taxId && !taxIdOk(taxId)) problems.push(TAX_ID_PROBLEM);
  if (sellerType === 'BUSINESS' && !taxId) problems.push('Tax ID / VAT number (required for businesses)');

  const { payout, problems: payoutProblems } = checkPayout(b?.payout, isPk, ownerName, b);
  problems.push(...payoutProblems);

  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    phoneE164: phone.e164,
    app: {
      sellerType,
      shopName,
      ownerName,
      ...(sellerType === 'BUSINESS' ? { businessName } : {}),
      countryCode,
      phone: isPk ? `0${phone.e164.slice(3)}` : phone.e164,
      city,
      warehouseCountry,
      warehouseCity,
      idNumber,
      ...(taxId ? { taxId } : {}),
      address,
      payout,
    },
  };
}

/** One line for the admin: "IBAN AE07 0331 ... (Emirates NBD)" */
export const payoutSummary = (p?: Partial<PayoutDetails> | null, legacy?: { bankName?: string; accountTitle?: string; accountNumber?: string }) => {
  if (!p?.method) return legacy?.accountNumber ? `${legacy.bankName || 'Bank'} · ${legacy.accountTitle || ''} · ${legacy.accountNumber}` : '-';
  const label = PAYOUT_METHODS.find((m) => m.id === p.method)?.label || p.method;
  if (p.method === 'PAYONEER') return `${label}: ${p.payoneerEmail}`;
  if (p.method === 'IBAN') return `${label}: ${p.iban}${p.swift ? ` · SWIFT ${p.swift}` : ''}${p.bankName ? ` · ${p.bankName}` : ''} · ${p.accountHolder}`;
  if (p.method === 'US_ACH') return `${label}: routing ${p.routingNumber} · account ${p.accountNumber}${p.bankName ? ` · ${p.bankName}` : ''} · ${p.accountHolder}`;
  return `${label}: ${p.bankName} · ${p.accountHolder} · ${p.accountNumber}`;
};
