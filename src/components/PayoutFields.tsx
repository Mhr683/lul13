import React, { useId } from 'react';
import { PAYOUT_METHODS, type PayoutDetails } from '../services/vendorRules';

// Where a seller is paid: the ways for the country and the fields of the chosen one.
// Used by the application (SellerOnboardingWizard) and by Account settings → Payout (SellerSettings).

/** Pakistan: a Pakistani bank / wallet (which also takes a PK IBAN) or Payoneer; IBAN and US accounts are for sellers abroad */
export const payoutMethodsFor = (isPk: boolean) => PAYOUT_METHODS.filter((m) => (isPk ? m.id === 'PK_BANK' || m.id === 'PAYONEER' : m.id !== 'PK_BANK'));

export const PayoutFields: React.FC<{
  isPk: boolean;
  value: PayoutDetails;
  onChange: (next: PayoutDetails) => void;
  inputCls: string;
  labelCls: string;
  disabled?: boolean;
}> = ({ isPk, value, onChange, inputCls, labelCls, disabled }) => {
  const id = useId();
  const field = (key: keyof PayoutDetails, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label className={labelCls} htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <input id={`${id}-${key}`} name={key} className={inputCls} value={value[key] || ''} disabled={disabled} onChange={(e) => onChange({ ...value, [key]: e.target.value })} {...more} />
    </div>
  );
  return (
    <>
      <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="How you get paid">
        {payoutMethodsFor(isPk).map((m) => (
          <label key={m.id} className={`rounded-lg p-2.5 border cursor-pointer flex gap-2 ${value.method === m.id ? 'border-brand bg-brand/[0.06]' : 'border-line-2'}`}>
            <input type="radio" name={`${id}-method`} value={m.id} checked={value.method === m.id} disabled={disabled} onChange={() => onChange({ ...value, method: m.id })} className="mt-0.5" />
            <span>
              <span className="block text-xs font-bold">{m.label}</span>
              <span className="block text-2xs text-soft">{m.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {value.method !== 'PAYONEER' && field('accountHolder', 'Account holder name *', { maxLength: 80 })}
      {value.method !== 'PAYONEER' &&
        field('bankName', `Bank ${value.method === 'PK_BANK' ? '/ wallet *' : '(optional)'}`, { placeholder: value.method === 'PK_BANK' ? 'e.g. MCB, Meezan, NayaPay' : 'e.g. Emirates NBD', maxLength: 60 })}
      {value.method === 'PK_BANK' && field('accountNumber', 'Account number / IBAN *', { placeholder: 'PK36SCBL0000001123456702' }, true)}
      {value.method === 'IBAN' && (
        <>
          {field('iban', 'IBAN *', { placeholder: 'AE07 0331 2345 6789 0123 456' })}
          {field('swift', 'SWIFT / BIC (optional)', { placeholder: 'EBILAEAD' })}
        </>
      )}
      {value.method === 'US_ACH' && (
        <>
          {field('routingNumber', 'Routing number *', { placeholder: '9 digits', inputMode: 'numeric' })}
          {field('accountNumber', 'Account number *', { inputMode: 'numeric' })}
        </>
      )}
      {value.method === 'PAYONEER' && field('payoneerEmail', 'Payoneer account email *', { type: 'email' }, true)}
    </>
  );
};
