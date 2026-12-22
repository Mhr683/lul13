import React, { useEffect, useState } from 'react';
import { Copy, Plus, Tag } from 'lucide-react';
import { SELLER_CODE_MAX_PERCENT, codeEnded, codeWords, type DiscountCode } from '../services/discountCodes';
import { formatPKR } from '../services/abstractions';
import { HelpDot } from './HelpDot';
import { Empty, Loading, Panel, chipTone, ui } from './SellerUi';

// Seller Center → Discount codes: the seller's own codes for their own products (server/sellerCodes.ts).

type Api = <T = any>(path: string, init?: RequestInit) => Promise<T>;
export type SellerCode = DiscountCode & { expiresAt: string; createdAt: string; stoppedByStore?: boolean };

const until = (iso: string) => new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' });

/** Working, switched off, ended or used up, in words and colour */
export const codeState = (c: SellerCode): { text: string; tone: keyof typeof chipTone } => {
  if (c.stoppedByStore) return { text: 'Stopped by the store', tone: 'red' };
  const ended = codeEnded({ ...c, active: true });
  if (ended) return { text: /used up/.test(ended) ? 'Used up' : 'Ended', tone: 'grey' };
  return c.active === false ? { text: 'Off', tone: 'amber' } : { text: 'Working', tone: 'green' };
};

export const codeDetails = (c: SellerCode) =>
  [
    codeWords(c),
    c.minCartAmount ? `from ${formatPKR(c.minCartAmount)}` : '',
    `until ${until(c.expiresAt)}`,
    `used in ${c.usedCount || 0}${c.usageLimit ? ` of ${c.usageLimit}` : ''} ${(c.usageLimit || c.usedCount || 0) === 1 ? 'order' : 'orders'}`,
  ]
    .filter(Boolean)
    .join(' · ');

const EMPTY = { code: '', type: 'PERCENTAGE', value: '10', minCartAmount: '', maxDiscount: '', usageLimit: '', days: '7' };

export const SellerCodesTab: React.FC<{ api: Api; shopName: string; shopUrl: string; showToast: (text: string) => void }> = ({ api, shopName, shopUrl, showToast }) => {
  const [codes, setCodes] = useState<SellerCode[] | null>(null);
  const [failed, setFailed] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => {
    setFailed('');
    api<{ codes: SellerCode[] }>('/api/seller/codes')
      .then((d) => setCodes(d.codes || []))
      .catch((err) => setFailed(err.message));
  };
  useEffect(load, []);

  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setProblem('');
    setForm({ ...form, [key]: key === 'code' ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') : e.target.value });
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('new');
    setProblem('');
    try {
      const d = await api<{ code: SellerCode }>('/api/seller/codes', { method: 'POST', body: JSON.stringify(form) });
      setCodes((list) => [d.code, ...(list || [])]);
      setForm(EMPTY);
      showToast(`Code ${d.code.code} works now.`);
    } catch (err: any) {
      setProblem(err.message);
    } finally {
      setBusy('');
    }
  };
  const flip = async (c: SellerCode) => {
    setBusy(c.code);
    try {
      const on = c.active === false;
      await api(`/api/seller/codes/${encodeURIComponent(c.code)}/active`, { method: 'POST', body: JSON.stringify({ on }) });
      setCodes((list) => (list || []).map((x) => (x.code === c.code ? { ...x, active: on } : x)));
      showToast(on ? `Code ${c.code} works again.` : `Code ${c.code} is off.`);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };
  const copy = async (c: SellerCode) => {
    const text = `${codeWords(c)} at ${shopName} with code ${c.code}${c.minCartAmount ? ` (for ${formatPKR(c.minCartAmount)} or more)` : ''}, until ${until(c.expiresAt)}: ${shopUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied. Paste it in WhatsApp or on your social pages.');
    } catch {
      window.prompt('Copy this text:', text);
    }
  };

  const number = (key: keyof typeof EMPTY, label: string, placeholder: string, required = false) => (
    <div>
      <label htmlFor={`code-${key}`} className={ui.fieldLabel}>
        {label}
      </label>
      <input id={`code-${key}`} type="number" inputMode="numeric" min={0} step={1} required={required} value={form[key]} onChange={set(key)} placeholder={placeholder} className={ui.input} />
    </div>
  );
  const percent = form.type === 'PERCENTAGE';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <Panel className="lg:col-span-5" title="New code" subtitle="For your own products. You pay for the discount." icon={<Plus className="w-4 h-4" />} help={<HelpDot id="seller.tab.CODES" />}>
        <form onSubmit={save} className="space-y-3.5">
          <div>
            <label htmlFor="code-code" className={ui.fieldLabel}>
              Code
            </label>
            <input id="code-code" type="text" required minLength={4} maxLength={20} autoComplete="off" value={form.code} onChange={set('code')} placeholder="EID10" className={`${ui.input} font-mono uppercase`} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="code-type" className={ui.fieldLabel}>
                Discount in
              </label>
              <select id="code-type" value={form.type} onChange={set('type')} className={ui.input}>
                <option value="PERCENTAGE">Percent (%)</option>
                <option value="FIXED">Rupees (PKR)</option>
              </select>
            </div>
            {number('value', percent ? `Percent (1 to ${SELLER_CODE_MAX_PERCENT})` : 'Rupees off', '10', true)}
            {number('minCartAmount', 'Smallest order (PKR)', percent ? 'No limit' : `At least ${(Number(form.value) || 0) * 2}`, !percent)}
            {percent ? number('maxDiscount', 'Discount at most (PKR)', 'No limit') : number('usageLimit', 'For how many orders', 'No limit')}
            {percent && number('usageLimit', 'For how many orders', 'No limit')}
            <div>
              <label htmlFor="code-days" className={ui.fieldLabel}>
                Works for
              </label>
              <select id="code-days" value={form.days} onChange={set('days')} className={ui.input}>
                {[1, 3, 7, 14, 30, 60, 90].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? 'Today only' : `${n} days`}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {problem && (
            <p role="alert" className="px-3 py-2 rounded-lg border bg-amber-50 border-amber-300 text-amber-950 text-[12px]">
              {problem}
            </p>
          )}
          <button type="submit" disabled={busy === 'new'} className={`${ui.primary} w-full`}>
            {busy === 'new' ? 'Saving...' : 'Make the code'}
          </button>
        </form>
      </Panel>

      <Panel className="lg:col-span-7" title="Your codes" subtitle="Customers type the code in their cart." icon={<Tag className="w-4 h-4" />} flush>
        {failed ? (
          <Empty icon="⚠️" title={failed} action={<button type="button" onClick={load} className={ui.secondary}>Try again</button>} />
        ) : !codes ? (
          <Loading text="Loading your codes..." />
        ) : !codes.length ? (
          <Empty icon="🏷️" title="No codes yet" text="Make your first code and share it with your customers." />
        ) : (
          <ul className="divide-y divide-[#EFEDE8]">
            {codes.map((c) => {
              const state = codeState(c);
              const open = state.text === 'Working' || state.text === 'Off';
              return (
                <li key={c.code} data-code={c.code} className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[14px] font-bold text-[#141413] break-all">{c.code}</span>
                      <span className={`${ui.chip} ${chipTone[state.tone]}`}>{state.text}</span>
                    </div>
                    <p className="mt-1 text-[12px] text-[#6B6963] leading-snug">{codeDetails(c)}</p>
                  </div>
                  {open && (
                    <div className="flex items-center gap-2">
                      {state.text === 'Working' && (
                        <button type="button" onClick={() => copy(c)} className={ui.secondary}>
                          <Copy className="w-3.5 h-3.5" /> Copy text
                        </button>
                      )}
                      <button type="button" disabled={busy === c.code} onClick={() => flip(c)} className={ui.secondary}>
                        {c.active === false ? 'Switch on' : 'Switch off'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
};
