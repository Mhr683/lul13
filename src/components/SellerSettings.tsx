import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Banknote, Bell, Briefcase, CalendarDays, Check, Copy, DoorClosed, KeyRound, Loader2, LogOut, MapPin, ShieldCheck, Store } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { SellerPrivate, SellerShop } from '../types/store';
import { ALL_WORLD_COUNTRIES } from '../services/addressAndPaymentVerification';
import { useOff } from '../services/functionSwitches';
import { changeOwnEmail, changeOwnPassword } from '../services/ownLogin';
import { KYC_LABELS, MIN_SELLER_PASSWORD_SCORE, idDocTypeFor, passwordStrength, requiredKyc, type KycKind } from '../services/sellerOnboarding';
import { MAX_AHEAD_DAYS, MAX_BREAK_DAYS, MAX_BREAK_NOTE, addDays, breakState, checkBreak, dayText, pkDay } from '../services/shopBreak';
import { checkPayout, lastFour, maskedPayout, type PayoutDetails, type SellerType } from '../services/vendorRules';
import { HelpDot } from './HelpDot';
import { PayoutFields } from './PayoutFields';
import { DocUpload } from './SellerOnboardingWizard';
import { Callout, Loading, Panel, chipTone, ui } from './SellerUi';

// Seller Center → Account settings: everything about the own shop account in one place. Each part has its own save
// button and stays as it was typed while another part is open. The server decides what may change at once and what the
// store has to look at first (server/sellerAccount.ts, server/shopBreak.ts).

export type SettingsPart = 'SHOP' | 'BUSINESS' | 'ADDRESS' | 'PAYOUT' | 'HOLIDAY' | 'ALERTS' | 'LOGIN' | 'CLOSE';
type Api = <T = any>(path: string, init?: RequestInit) => Promise<T>;
type PartProps = { api: Api; seller: SellerShop; privateData: SellerPrivate; onSaved: () => Promise<unknown> | void };

const PARTS: { id: SettingsPart; label: string; hint: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'SHOP', label: 'Shop', hint: 'Name, picture, social pages', icon: Store },
  { id: 'BUSINESS', label: 'Business', hint: 'Owner, ID and tax number', icon: Briefcase },
  { id: 'ADDRESS', label: 'Addresses & courier', hint: 'Pickup, returns, courier', icon: MapPin },
  { id: 'PAYOUT', label: 'Payout', hint: 'Where your money goes', icon: Banknote },
  { id: 'HOLIDAY', label: 'Holiday', hint: 'Close the shop for some days', icon: CalendarDays },
  { id: 'ALERTS', label: 'Notifications', hint: 'E-mails, bell, AI replies', icon: Bell },
  { id: 'LOGIN', label: 'Login & security', hint: 'Password, e-mail, devices', icon: KeyRound },
  { id: 'CLOSE', label: 'Rules & closing', hint: 'Seller rules, close the shop', icon: DoorClosed },
];

const input = ui.input;
const label = ui.fieldLabel;
const dateTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const dateOnly = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'long', year: 'numeric' });
const countryName = (code: string) => {
  const c = ALL_WORLD_COUNTRIES.find((x) => x.isoCode === code);
  return c ? `${c.flag} ${c.name}` : code;
};
const Problem: React.FC<{ text: string }> = ({ text }) =>
  text ? (
    <p role="alert" className="text-xs font-semibold text-rose-700">
      {text}
    </p>
  ) : null;
const Fact: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => (
  <div className="min-w-0">
    <dt className="text-2xs font-semibold text-mute">{name}</dt>
    <dd className="text-[13px] font-semibold text-ink break-words">{children}</dd>
  </div>
);
const Closed: React.FC = () => <Callout tone="warning">The store has switched this off for now. You can look at your details; please contact the store for a change.</Callout>;

export const SellerSettings: React.FC<
  PartProps & {
    part: SettingsPart;
    onPart: (p: SettingsPart) => void;
    /** Leaves Seller Center on this device (and forgets what it kept here) */
    onSignOut: () => Promise<void>;
    /** Parts that Seller Center already has */
    shop: React.ReactNode;
    courier: React.ReactNode;
    alerts: React.ReactNode;
    rules: React.ReactNode;
  }
> = ({ part, onPart, onSignOut, shop, courier, alerts, rules, ...p }) => {
  // A part that was opened once stays there, so nothing typed is lost by looking at another one
  const [opened, setOpened] = useState<SettingsPart[]>([part]);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setOpened((o) => (o.includes(part) ? o : [...o, part]));
    const pill = row.current?.querySelector<HTMLElement>(`[data-part="${part}"]`);
    if (pill && row.current) row.current.scrollTo({ left: pill.offsetLeft - 16, behavior: 'smooth' });
  }, [part]);

  const rest = breakState(p.seller.shopBreak);
  const marks: Partial<Record<SettingsPart, string>> = {
    ...(maskedPayout(p.privateData.payout, p.privateData) ? {} : { PAYOUT: 'Missing' }),
    ...(p.privateData.address ? {} : { ADDRESS: 'Missing' }),
    ...(p.privateData.changeRequest ? { BUSINESS: 'Being checked' } : {}),
    ...(rest === 'NOW' ? { HOLIDAY: 'Closed now' } : rest === 'PLANNED' ? { HOLIDAY: 'Planned' } : {}),
    ...(p.seller.closeAskedAt ? { CLOSE: 'Asked' } : {}),
  };
  const body: Record<SettingsPart, () => React.ReactNode> = {
    SHOP: () => shop,
    BUSINESS: () => <BusinessPart {...p} />,
    ADDRESS: () => (
      <>
        <AddressPart {...p} />
        {courier}
      </>
    ),
    PAYOUT: () => <PayoutPart {...p} />,
    HOLIDAY: () => <HolidayPart {...p} />,
    ALERTS: () => alerts,
    LOGIN: () => <LoginPart api={p.api} onSignOut={onSignOut} />,
    CLOSE: () => (
      <>
        {rules}
        <ClosePart {...p} />
      </>
    ),
  };

  return (
    <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-5 lg:items-start" data-settings>
      <nav aria-label="Account settings" className="mb-4 lg:mb-0 lg:sticky lg:top-20">
        <div ref={row} className="flex lg:flex-col gap-1.5 lg:gap-0.5 overflow-x-auto lg:overflow-visible no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-1 lg:p-2 lg:bg-white lg:rounded-2xl lg:border lg:border-line">
          {PARTS.map(({ id, label: name, hint, icon: Icon }) => {
            const on = id === part;
            return (
              <button
                key={id}
                type="button"
                data-part={id}
                aria-current={on ? 'page' : undefined}
                onClick={() => onPart(id)}
                className={`shrink-0 flex items-center gap-2 lg:gap-2.5 px-3 py-2 min-h-[40px] rounded-xl border lg:!border-transparent lg:!shadow-none text-left text-xs font-semibold cursor-pointer transition-colors ${
                  on ? 'bg-brand text-white border-brand lg:bg-brand-tint lg:text-brand-2' : 'bg-white border-line text-ink-2 hover:bg-mist'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap lg:whitespace-normal">
                  <span className="flex items-center gap-1.5">
                    {name}
                    {marks[id] && <span className={`whitespace-nowrap ${ui.chip} ${marks[id] === 'Missing' ? chipTone.red : chipTone.amber}`}>{marks[id]}</span>}
                  </span>
                  <span className={`hidden lg:block text-2xs font-normal ${on ? 'text-brand-2/80' : 'text-mute'}`}>{hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>
      <div className="min-w-0">
        {PARTS.filter((x) => opened.includes(x.id) || x.id === part).map((x) => (
          <div key={x.id} hidden={x.id !== part} className="space-y-4" data-open-part={x.id === part ? x.id : undefined}>
            {body[x.id]()}
          </div>
        ))}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ business details

const BusinessPart: React.FC<PartProps> = ({ api, seller, privateData, onSaved }) => {
  const { showToast } = useStore();
  const off = useOff('seller.profile');
  const country = seller.countryCode || 'PK';
  const isPk = country === 'PK';
  const idWord = isPk ? 'CNIC' : 'ID / passport';
  const taxWord = isPk ? 'NTN' : 'Tax ID / VAT number';
  const startOf = () => ({
    ownerName: seller.ownerName || '',
    sellerType: (seller.sellerType === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL') as SellerType,
    businessName: seller.businessName || '',
    taxId: privateData.taxId || '',
    idNumber: '',
  });
  const [form, setForm] = useState(startOf);
  const [docs, setDocs] = useState<Partial<Record<KycKind, string>>>({});
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const asked = privateData.changeRequest;
  const start = startOf();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };

  const person = form.ownerName.trim() !== start.ownerName || Boolean(form.idNumber.trim());
  const firm = form.sellerType !== start.sellerType || (form.sellerType === 'BUSINESS' && form.businessName.trim() !== start.businessName);
  const needed = requiredKyc(country, form.sellerType, idDocTypeFor(country, privateData.idDocType)).filter((k) => (k === 'BUSINESS_DOC' ? firm : person));
  const changed = person || firm || form.taxId.trim() !== start.taxId;
  const missing = needed.filter((k) => !docs[k]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/api/seller/business', { method: 'POST', body: JSON.stringify({ ...form, kycDocs: docs }) });
      showToast(r.asked ? 'Sent. The store checks your new details.' : 'Tax number saved.');
      await onSaved();
      setEditing(false);
      setDocs({});
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const takeBack = async () => {
    setBusy(true);
    try {
      await api('/api/seller/business/cancel', { method: 'POST' });
      showToast('Your request was taken back. Nothing was changed.');
      await onSaved();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Business details"
      subtitle="Who runs this shop. Customers do not see these details."
      help={<HelpDot id="seller.settings.business" />}
      icon={<Briefcase className="w-4 h-4" />}
      actions={
        !editing && !asked && !off ? (
          <button
            type="button"
            className={ui.secondary}
            onClick={() => {
              setForm(startOf());
              setError('');
              setEditing(true);
            }}
          >
            Change
          </button>
        ) : null
      }
    >
      <div className="space-y-4">
        {off && <Closed />}
        {asked && (
          <Callout
            tone="warning"
            action={
              <button type="button" disabled={busy} onClick={takeBack} className={ui.secondary}>
                Take the request back
              </button>
            }
          >
            <strong>The store is checking your new details</strong> (sent on {dateTime(asked.askedAt)}). Until then the old ones below stay. You get a message when it is done.
          </Callout>
        )}
        {!editing ? (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5">
            <Fact name="Owner">{seller.ownerName || '—'}</Fact>
            <Fact name={idWord}>
              <span className="font-mono">{lastFour(privateData.idNumber || privateData.cnic) || '—'}</span>
            </Fact>
            <Fact name="Type of seller">{seller.sellerType === 'BUSINESS' ? 'Business' : 'Individual'}</Fact>
            {seller.sellerType === 'BUSINESS' && <Fact name="Registered business name">{seller.businessName || '—'}</Fact>}
            <Fact name={taxWord}>{privateData.taxId || 'Not given'}</Fact>
            <Fact name="Country">{countryName(country)}</Fact>
            {seller.vendorId && (
              <Fact name="Seller ID">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 font-mono cursor-pointer hover:underline"
                  onClick={() => navigator.clipboard.writeText(seller.vendorId!).then(() => showToast('Seller ID copied.')).catch(() => {})}
                >
                  {seller.vendorId} <Copy className="w-3.5 h-3.5 text-mute" />
                </button>
              </Fact>
            )}
            <Fact name="Selling since">{dateOnly((seller as any).approvedAt || seller.createdAt)}</Fact>
          </dl>
        ) : (
          <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type of seller">
              {(
                [
                  ['INDIVIDUAL', 'Individual', 'You sell in your own name'],
                  ['BUSINESS', 'Business', 'A registered company or firm'],
                ] as const
              ).map(([v, t, h]) => (
                <label key={v} className={`rounded-lg p-2.5 border cursor-pointer flex gap-2 ${form.sellerType === v ? 'border-brand bg-brand/[0.06]' : 'border-line-2'}`}>
                  <input type="radio" name="settings-seller-type" checked={form.sellerType === v} onChange={() => setForm((f) => ({ ...f, sellerType: v }))} className="mt-0.5" />
                  <span>
                    <span className="block text-xs font-bold">{t}</span>
                    <span className="block text-2xs text-soft">{h}</span>
                  </span>
                </label>
              ))}
            </div>
            <div>
              <label className={label} htmlFor="set-owner">Your full name (as on your ID)</label>
              <input id="set-owner" className={input} value={form.ownerName} maxLength={80} onChange={set('ownerName')} autoComplete="name" />
            </div>
            <div>
              <label className={label} htmlFor="set-id">New {idWord} number</label>
              <input id="set-id" className={input} value={form.idNumber} maxLength={30} onChange={set('idNumber')} placeholder={`${lastFour(privateData.idNumber || privateData.cnic) || 'None'} stays if you leave this empty`} autoComplete="off" />
            </div>
            {form.sellerType === 'BUSINESS' && (
              <div>
                <label className={label} htmlFor="set-firm">Registered business name</label>
                <input id="set-firm" className={input} value={form.businessName} maxLength={120} onChange={set('businessName')} />
              </div>
            )}
            <div>
              <label className={label} htmlFor="set-tax">
                {taxWord} {form.sellerType === 'BUSINESS' ? '' : '(optional)'}
              </label>
              <input id="set-tax" className={input} value={form.taxId} maxLength={30} onChange={set('taxId')} />
            </div>
            {needed.length > 0 && (
              <div className="sm:col-span-2 space-y-2">
                <p className="text-xs text-ink-2">The store confirms this change, so please upload:</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {needed.map((k) => (
                    <DocUpload key={k} kind={k} value={docs[k]} onDone={(ref) => setDocs((d) => ({ ...d, [k]: ref }))} />
                  ))}
                </div>
                <p className="flex items-start gap-1.5 text-2xs text-mute">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-700" /> Documents are stored privately. Only the store team can open them.
                </p>
              </div>
            )}
            <div className="sm:col-span-2 space-y-2">
              <Problem text={error} />
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" disabled={busy || !changed || missing.length > 0} className={ui.primary}>
                  {busy ? 'Sending...' : person || firm ? 'Send to the store' : 'Save'}
                </button>
                <button type="button" disabled={busy} onClick={() => setEditing(false)} className={ui.secondary}>
                  Cancel
                </button>
                {missing.length > 0 && <span className="text-2xs text-mute">Still missing: {missing.map((k) => KYC_LABELS[k]).join(', ')}</span>}
              </div>
            </div>
          </form>
        )}
        {!editing && <p className="text-2xs text-mute">A new tax number is saved at once. A new name, {idWord} or business is checked by the store first. Moving to another country? Please write to the store.</p>}
      </div>
    </Panel>
  );
};

// ------------------------------------------------------------------ addresses

const AddressPart: React.FC<PartProps> = ({ api, seller, privateData, onSaved }) => {
  const { showToast } = useStore();
  const off = useOff('seller.profile');
  const stored = useMemo(
    () => ({
      phone: seller.phone || '',
      city: seller.city || '',
      address: privateData.address || '',
      // Return address: the pickup address unless the seller gives another one
      returnSameAsPickup: privateData.returnSameAsPickup !== false,
      returnName: privateData.returnName || '',
      returnPhone: privateData.returnPhone || '',
      returnCity: privateData.returnCity || '',
      returnAddress: privateData.returnAddress || '',
    }),
    [seller, privateData]
  );
  const [form, setForm] = useState(stored);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const changed = JSON.stringify(form) !== JSON.stringify(stored);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setError('');
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError('');
        try {
          await api('/api/seller/profile', { method: 'PUT', body: JSON.stringify(form) });
          showToast('Addresses saved.');
          await onSaved();
        } catch (err: any) {
          setError(err.message);
        } finally {
          setSaving(false);
        }
      }}
    >
      {off && <Closed />}
      <Panel title="Pickup / shipping address" subtitle="The courier collects your parcels from here (orders ship from this address)" help={<HelpDot id="seller.settings.address" />} icon={<MapPin className="w-4 h-4" />}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={label} htmlFor="set-phone">Mobile</label>
            <input id="set-phone" className={input} value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="03xx xxxxxxx" />
          </div>
          <div>
            <label className={label} htmlFor="set-city">City</label>
            <input id="set-city" className={input} value={form.city} onChange={set('city')} autoComplete="address-level2" />
          </div>
          <div className="sm:col-span-2">
            <label className={label} htmlFor="set-address">Pickup address</label>
            <textarea id="set-address" className={input} rows={2} value={form.address} onChange={set('address')} autoComplete="street-address" placeholder="House / shop no., street, area" />
          </div>
        </div>
      </Panel>
      <Panel title="Return address" subtitle="Approved customer returns are sent back here">
        <div className="space-y-4">
          <label className="flex items-start gap-2 text-[13px] cursor-pointer">
            <input type="checkbox" className="mt-0.5 w-4 h-4 accent-brand" checked={form.returnSameAsPickup} onChange={(e) => setForm((f) => ({ ...f, returnSameAsPickup: e.target.checked }))} />
            <span>
              <strong>Same as my pickup address</strong>
              <span className="block text-xs text-mute">Untick to receive returns at another address (another shop, a warehouse or home).</span>
            </span>
          </label>
          {!form.returnSameAsPickup && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={label} htmlFor="set-rname">Name (who receives the parcel)</label>
                <input id="set-rname" className={input} value={form.returnName} onChange={set('returnName')} placeholder={seller.shopName} maxLength={80} />
              </div>
              <div>
                <label className={label} htmlFor="set-rphone">Phone</label>
                <input id="set-rphone" className={input} value={form.returnPhone} onChange={set('returnPhone')} inputMode="tel" placeholder="03xx xxxxxxx" maxLength={20} />
              </div>
              <div>
                <label className={label} htmlFor="set-rcity">City</label>
                <input id="set-rcity" className={input} value={form.returnCity} onChange={set('returnCity')} maxLength={60} />
              </div>
              <div className="sm:col-span-2">
                <label className={label} htmlFor="set-raddress">Return address</label>
                <textarea id="set-raddress" className={input} rows={2} value={form.returnAddress} onChange={set('returnAddress')} placeholder="House / shop no., street, area" maxLength={300} />
              </div>
            </div>
          )}
        </div>
      </Panel>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Problem text={error} />
        {changed && !error && <span className="text-xs text-mute">Not saved yet</span>}
        <button type="submit" disabled={saving || off || !changed} className={`${ui.primary} !px-6 !py-2.5`}>
          {saving ? 'Saving...' : 'Save addresses'}
        </button>
      </div>
    </form>
  );
};

// ------------------------------------------------------------------ payout account

const PayoutPart: React.FC<PartProps> = ({ api, seller, privateData, onSaved }) => {
  const { showToast } = useStore();
  const off = useOff('seller.profile');
  const isPk = (seller.countryCode || 'PK') === 'PK';
  const now = maskedPayout(privateData.payout, privateData);
  const [step, setStep] = useState<'SHOW' | 'FORM' | 'CODE'>('SHOW');
  const empty = (): PayoutDetails => ({ method: privateData.payout?.method || (isPk ? 'PK_BANK' : 'IBAN'), accountHolder: '' });
  const [payout, setPayout] = useState<PayoutDetails>(empty);
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<{ to: string; account: string; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [, setTick] = useState(0);
  useEffect(() => {
    if (step !== 'CODE') return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [step]);
  const again = sent ? Math.max(0, 60 - Math.floor((Date.now() - sent.at) / 1000)) : 0;

  const askCode = async () => {
    const found = checkPayout(payout, isPk, seller.ownerName).problems;
    if (found.length) return setError(`Please check: ${found.join(', ')}.`);
    setBusy(true);
    setError('');
    try {
      const r = await api('/api/seller/payout-account/code', { method: 'POST', body: JSON.stringify({ payout }) });
      setSent({ to: r.sentTo, account: r.account, at: Date.now() });
      setCode('');
      setStep('CODE');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/seller/payout-account', { method: 'POST', body: JSON.stringify({ payout, code }) });
      showToast('Your payout account was changed.');
      await onSaved();
      setPayout(empty());
      setSent(null);
      setStep('SHOW');
    } catch (err: any) {
      setError(err.message);
      setCode('');
      if (err.code === 'CODE_EXPIRED') setSent((s) => (s ? { ...s, at: 0 } : s));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Payout account" subtitle="Your earnings are sent here" help={<HelpDot id="seller.settings.payout" />} icon={<Banknote className="w-4 h-4" />}>
      <div className="space-y-4">
        {off && <Closed />}
        <div className="rounded-xl border border-line bg-page px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          {now ? (
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-ink break-words">{now.bank}</div>
              <div className="text-[13px] text-ink-2 break-words">
                {now.holder && <>{now.holder} · </>}
                <span className="font-mono">{now.number}</span>
              </div>
              {privateData.payoutChangedAt && <div className="text-2xs text-mute mt-0.5">Changed on {dateTime(privateData.payoutChangedAt)}</div>}
            </div>
          ) : (
            <div className="text-[13px] font-semibold text-rose-700">No account yet. Add one, so the store can pay you.</div>
          )}
          {step === 'SHOW' && (
            <button type="button" disabled={off} onClick={() => { setError(''); setStep('FORM'); }} className={now ? ui.secondary : ui.primary}>
              {now ? 'Change account' : 'Add account'}
            </button>
          )}
        </div>

        {step === 'FORM' && (
          <form
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void askCode();
            }}
          >
            <div className="sm:col-span-2 text-[13px] font-bold">New account</div>
            <PayoutFields isPk={isPk} value={payout} onChange={(v) => { setPayout(v); setError(''); }} inputCls={input} labelCls={label} disabled={busy} />
            <div className="sm:col-span-2 space-y-2">
              <Problem text={error} />
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className={ui.primary}>
                  {busy ? 'Checking...' : 'Next: get a code by e-mail'}
                </button>
                <button type="button" disabled={busy} onClick={() => setStep('SHOW')} className={ui.secondary}>
                  Cancel
                </button>
              </div>
            </div>
          </form>
        )}

        {step === 'CODE' && sent && (
          <form onSubmit={confirm} className="rounded-xl border border-line p-4 space-y-3">
            <p className="text-[13px] text-ink-2">
              We sent a 6-digit code to <strong className="break-all">{sent.to}</strong>. New account: <strong className="break-words">{sent.account}</strong>
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className={label} htmlFor="set-code">Code from the e-mail</label>
                <input id="set-code" className={`${input} !w-40 font-mono tracking-[0.3em]`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" autoFocus />
              </div>
              <button type="submit" disabled={busy || code.length !== 6} className={`${ui.primary} !py-2.5`}>
                {busy ? 'Checking...' : 'Change my payout account'}
              </button>
            </div>
            <Problem text={error} />
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <button type="button" disabled={busy || again > 0} onClick={() => void askCode()} className={ui.link}>
                {again > 0 ? `New code in ${again} s` : 'Send a new code'}
              </button>
              <button type="button" disabled={busy} onClick={() => { setError(''); setStep('FORM'); }} className={ui.link}>
                Correct the account
              </button>
              <button type="button" disabled={busy} onClick={() => { setError(''); setStep('SHOW'); }} className={ui.link}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <p className="flex items-start gap-1.5 text-2xs text-mute">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-700" /> Only somebody who can open your e-mail can change this account. You get an e-mail after every change. The store never asks for the code by phone or WhatsApp.
        </p>
      </div>
    </Panel>
  );
};

// ------------------------------------------------------------------ holiday

const HolidayPart: React.FC<PartProps> = ({ api, seller, onSaved }) => {
  const { showToast } = useStore();
  const off = useOff('seller.shopBreak');
  const today = pkDay();
  const b = seller.shopBreak;
  const state = breakState(b);
  const [form, setForm] = useState({ from: today, backOn: '', note: '' });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const showForm = !off && (state === 'NONE' || editing);
  const from = form.from || today;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const read = checkBreak(form, today);
    if ('error' in read) return setError(read.error);
    setBusy(true);
    setError('');
    try {
      await api('/api/seller/break', { method: 'POST', body: JSON.stringify(read.value) });
      showToast(read.value.from <= today ? `Your shop is closed until ${dayText(read.value.backOn)}.` : `Saved. The break starts on ${dayText(read.value.from)}.`);
      await onSaved();
      setEditing(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const end = async () => {
    setBusy(true);
    try {
      await api('/api/seller/break/end', { method: 'POST' });
      showToast(state === 'NOW' ? 'Your shop is open again.' : 'The planned break was cancelled.');
      await onSaved();
      setEditing(false);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Holiday" subtitle="Close your shop for some days: Eid, a journey, illness" help={<HelpDot id="seller.settings.holiday" />} icon={<CalendarDays className="w-4 h-4" />}>
      <div className="space-y-4">
        {off && <Closed />}
        {state !== 'NONE' && b && (
          <Callout
            tone="warning"
            action={
              <>
                <button type="button" disabled={busy} onClick={end} className={ui.primary}>
                  {state === 'NOW' ? 'Open my shop now' : 'Cancel the break'}
                </button>
                {!editing && !off && (
                  <button
                    type="button"
                    disabled={busy}
                    className={ui.secondary}
                    onClick={() => {
                      setForm({ from: b.from < today ? today : b.from, backOn: b.backOn, note: b.note || '' });
                      setError('');
                      setEditing(true);
                    }}
                  >
                    Change days
                  </button>
                )}
              </>
            }
          >
            {state === 'NOW' ? (
              <>
                <strong>Your shop is closed.</strong> It opens by itself on <strong>{dayText(b.backOn)}</strong>. Customers cannot order until then.
              </>
            ) : (
              <>
                <strong>A break is planned:</strong> closed from {dayText(b.from)}, open again on {dayText(b.backOn)}.
              </>
            )}
            {b.note && <span className="block mt-1">Customers read: “{b.note}”</span>}
          </Callout>
        )}
        {showForm && (
          <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={label} htmlFor="set-from">First day closed</label>
              <input id="set-from" type="date" className={input} value={form.from} min={today} max={addDays(today, MAX_AHEAD_DAYS)} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))} />
            </div>
            <div>
              <label className={label} htmlFor="set-back">Open again on</label>
              <input id="set-back" type="date" className={input} value={form.backOn} min={addDays(from, 1)} max={addDays(from, MAX_BREAK_DAYS)} onChange={(e) => setForm((f) => ({ ...f, backOn: e.target.value }))} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(
                  [
                    [3, '3 days'],
                    [7, '1 week'],
                    [14, '2 weeks'],
                  ] as const
                ).map(([n, t]) => (
                  <button key={n} type="button" onClick={() => setForm((f) => ({ ...f, backOn: addDays(f.from || today, n) }))} className={`${ui.chip} cursor-pointer !py-1 ${form.backOn === addDays(from, n) ? chipTone.green : chipTone.grey}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className={label} htmlFor="set-note">A line for your customers (optional)</label>
              <input id="set-note" className={input} value={form.note} maxLength={MAX_BREAK_NOTE} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} placeholder="e.g. Eid Mubarak! We are back soon with new stock." />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <Problem text={error} />
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy || !form.backOn} className={ui.primary}>
                  {busy ? 'Saving...' : from <= today ? 'Close my shop now' : 'Plan the break'}
                </button>
                {editing && (
                  <button type="button" disabled={busy} onClick={() => setEditing(false)} className={ui.secondary}>
                    Leave it as it is
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
        <ul className="text-xs text-ink-2 space-y-1.5">
          {[
            'Your products stay on the website and on Google. Customers see the day you open again and cannot order until then.',
            'Your stock numbers are not changed. The shop opens by itself on the day you chose.',
            'Customers can ask for an e-mail; they get it when you open again.',
            'Orders placed before the break must still be packed and sent on time.',
          ].map((t) => (
            <li key={t} className="flex gap-2">
              <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-700" /> {t}
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
};

// ------------------------------------------------------------------ login & security

type Security = { email: string; password: boolean; google: boolean; createdAt: string; codeAtLogin: boolean; signIns: { at: string; here: boolean }[] };

const LoginPart: React.FC<{ api: Api; onSignOut: () => Promise<void> }> = ({ api, onSignOut }) => {
  const { showToast, resetPassword } = useStore();
  const [data, setData] = useState<Security | null>(null);
  const [failed, setFailed] = useState('');
  const [open, setOpen] = useState<'' | 'PASSWORD' | 'EMAIL' | 'DEVICES'>('');
  const [form, setForm] = useState({ now: '', next: '', repeat: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const load = () => {
    setFailed('');
    api<Security>('/api/seller/security').then(setData).catch((err: any) => setFailed(err.message));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, []);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };
  const show = (what: typeof open) => {
    setForm({ now: '', next: '', repeat: '', email: '' });
    setError('');
    setDone('');
    setOpen((o) => (o === what ? '' : what));
  };
  const strength = passwordStrength(form.next);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const savePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (strength.score < MIN_SELLER_PASSWORD_SCORE) return setError(`The new password needs ${strength.tips.join(', ') || 'more characters'}.`);
    if (form.next !== form.repeat) return setError('The two new passwords are not the same.');
    if (form.next === form.now) return setError('The new password is the same as the present one.');
    void run(async () => {
      await changeOwnPassword(form.now, form.next);
      showToast('Password changed. Please sign in with the new one.');
      await onSignOut();
    });
  };
  const saveEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.email.trim().toLowerCase() === data?.email.toLowerCase()) return setError('This is already your login e-mail.');
    void run(async () => {
      await changeOwnEmail(form.now, form.email);
      setDone(`We sent a link to ${form.email.trim()}. Open it to finish: from then on you sign in with the new address. Until then nothing changes.`);
      setOpen('');
    });
  };
  const everywhere = () =>
    run(async () => {
      await api('/api/seller/security/sign-out-all', { method: 'POST' });
      showToast('Signed out on all devices.');
      await onSignOut();
    });

  if (!data) return failed ? <Callout tone="warning" action={<button type="button" onClick={load} className={ui.secondary}>Try again</button>}>{failed}</Callout> : <Loading text="Loading your login..." />;
  const line = 'flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-4 border-b border-line last:border-b-0';
  const google = !data.password;
  return (
    <Panel title="Login & security" subtitle="How you get into Seller Center" help={<HelpDot id="seller.settings.login" />} icon={<KeyRound className="w-4 h-4" />} flush>
      {done && (
        <div className="p-4 sm:px-5 border-b border-line">
          <Callout tone="success">{done}</Callout>
        </div>
      )}
      <div className={line}>
        <div className="min-w-0">
          <div className="text-[13px] font-bold">Login e-mail</div>
          <div className="text-xs text-ink-2 break-all">{data.email || '—'}</div>
          {google && <div className="text-2xs text-mute">You sign in with Google. For another address please write to the store.</div>}
        </div>
        {!google && (
          <button type="button" onClick={() => show('EMAIL')} aria-expanded={open === 'EMAIL'} className={ui.secondary}>
            Change e-mail
          </button>
        )}
        {open === 'EMAIL' && (
          <form onSubmit={saveEmail} className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="set-email">New e-mail address</label>
              <input id="set-email" type="email" required className={input} value={form.email} onChange={set('email')} autoComplete="email" />
            </div>
            <div>
              <label className={label} htmlFor="set-email-pw">Your present password</label>
              <input id="set-email-pw" type="password" required className={input} value={form.now} onChange={set('now')} autoComplete="current-password" />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <Problem text={error} />
              <button type="submit" disabled={busy || !form.email || !form.now} className={ui.primary}>
                {busy ? 'Sending...' : 'Send the link to the new address'}
              </button>
            </div>
          </form>
        )}
      </div>
      <div className={line}>
        <div className="min-w-0">
          <div className="text-[13px] font-bold">Password</div>
          <div className="text-xs text-mute">{google ? 'You sign in with Google: the password is changed in your Google account.' : 'Use one that you use nowhere else.'}</div>
        </div>
        {!google && (
          <button type="button" onClick={() => show('PASSWORD')} aria-expanded={open === 'PASSWORD'} className={ui.secondary}>
            Change password
          </button>
        )}
        {open === 'PASSWORD' && (
          <form onSubmit={savePassword} className="w-full grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={label} htmlFor="set-pw">Present password</label>
              <input id="set-pw" type="password" required className={input} value={form.now} onChange={set('now')} autoComplete="current-password" />
            </div>
            <div>
              <label className={label} htmlFor="set-pw1">New password</label>
              <input id="set-pw1" type="password" required className={input} value={form.next} onChange={set('next')} autoComplete="new-password" />
              {form.next && <span className={`block mt-1 text-2xs font-semibold ${strength.score >= MIN_SELLER_PASSWORD_SCORE ? 'text-emerald-700' : 'text-amber-800'}`}>{strength.label}</span>}
            </div>
            <div>
              <label className={label} htmlFor="set-pw2">New password again</label>
              <input id="set-pw2" type="password" required className={input} value={form.repeat} onChange={set('repeat')} autoComplete="new-password" />
            </div>
            <div className="sm:col-span-3 space-y-2">
              <Problem text={error} />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button type="submit" disabled={busy || !form.now || !form.next || !form.repeat} className={ui.primary}>
                  {busy ? 'Saving...' : 'Save the new password'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={ui.link}
                  onClick={() =>
                    run(async () => {
                      const r = await resetPassword(data.email);
                      if (!r.ok) throw new Error(r.message || 'Could not send the link. Please try again.');
                      setDone('We sent you a link by e-mail. Open it to choose a new password.');
                      setOpen('');
                    })
                  }
                >
                  I forgot the present one: send me a link
                </button>
              </div>
              <p className="text-2xs text-mute">After the change you sign in again on every device.</p>
            </div>
          </form>
        )}
      </div>
      <div className={line}>
        <div className="min-w-0">
          <div className="text-[13px] font-bold">Code at every new login</div>
          <div className="text-xs text-mute">{data.codeAtLogin ? 'On for all shops: a new device needs a code from your e-mail.' : 'Not switched on by the store at the moment.'}</div>
        </div>
        <span className={`${ui.chip} ${data.codeAtLogin ? chipTone.green : chipTone.grey}`}>{data.codeAtLogin ? 'On' : 'Off'}</span>
      </div>
      <div className={line}>
        <div className="min-w-0">
          <div className="text-[13px] font-bold">Devices that are signed in</div>
          {data.signIns.length > 0 ? (
            <ul className="mt-1 space-y-0.5 text-xs text-ink-2">
              {data.signIns.map((s) => (
                <li key={s.at}>
                  Signed in on {dateTime(s.at)} {s.here && <span className={`${ui.chip} ${chipTone.green}`}>This device</span>}
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-xs text-mute">Lost a phone, or signed in on somebody else’s computer? End every sign-in here.</div>
          )}
        </div>
        <button type="button" onClick={() => show('DEVICES')} aria-expanded={open === 'DEVICES'} className={ui.danger}>
          <LogOut className="w-3.5 h-3.5" /> Sign out on all devices
        </button>
        {open === 'DEVICES' && (
          <div className="w-full">
            <Callout
              tone="danger"
              action={
                <button type="button" disabled={busy} onClick={everywhere} className={ui.dangerSolid}>
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null} Yes, sign out everywhere
                </button>
              }
            >
              Every phone and computer is signed out, this one too. Then you sign in again with your password{data.codeAtLogin ? ' and a code from your e-mail' : ''}.
            </Callout>
            <Problem text={error} />
          </div>
        )}
      </div>
    </Panel>
  );
};

// ------------------------------------------------------------------ closing the shop

const ClosePart: React.FC<PartProps> = ({ api, seller, onSaved }) => {
  const { showToast } = useStore();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (path: string, body: unknown, words: string) => {
    setBusy(true);
    setError('');
    try {
      await api(path, { method: 'POST', body: JSON.stringify(body) });
      showToast(words);
      await onSaved();
      setOpen(false);
      setUnderstood(false);
      setReason('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Close my shop for good" subtitle="Only for some days? Use Holiday instead." help={<HelpDot id="seller.settings.close" />} icon={<DoorClosed className="w-4 h-4" />}>
      {seller.closeAskedAt ? (
        <div className="space-y-2">
          <Callout
            tone="warning"
            action={
              <button type="button" disabled={busy} onClick={() => send('/api/seller/close-request/cancel', {}, 'Good. Your shop stays.')} className={ui.primary}>
                Keep my shop
              </button>
            }
          >
            <strong>You asked the store to close this shop</strong> on {dateTime(seller.closeAskedAt)}. The store settles your orders and payouts first and answers in Messages. Until then your shop works as before.
          </Callout>
          <Problem text={error} />
        </div>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)} className={ui.danger}>
          Ask the store to close my shop
        </button>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send('/api/seller/close-request', { reason, understood }, 'Sent. The store answers in Messages.');
          }}
        >
          <ul className="list-disc pl-5 text-xs text-ink-2 space-y-1">
            <li>Open orders and returns are finished first, and you are paid what you earned.</li>
            <li>Then your products leave the website and your shop page closes.</li>
            <li>Orders and payments stay in the store’s business records, as the law asks.</li>
          </ul>
          <div>
            <label className={label} htmlFor="set-why">Why do you want to close? (optional)</label>
            <textarea id="set-why" className={input} rows={2} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <label className="flex items-start gap-2 text-[13px] cursor-pointer">
            <input type="checkbox" className="mt-0.5 w-4 h-4 accent-brand" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} /> I have read this and want to close my shop.
          </label>
          <Problem text={error} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !understood} className={ui.dangerSolid}>
              {busy ? 'Sending...' : 'Send to the store'}
            </button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} className={ui.secondary}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </Panel>
  );
};
