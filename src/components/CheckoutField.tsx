import React from 'react';

/**
 * How a checkout field looks. Only the looks: whether a value is right is decided by
 * services/addressAndPaymentVerification.ts here and by the server again when the order is placed.
 *   ok    = filled in and right
 *   quiet = nothing typed yet, or still typing: no colour, no reproach
 *   fix   = left with something wrong in it, or missing after "Continue" was pressed
 */
export type FieldLook = 'ok' | 'quiet' | 'fix';
export const fieldLook = (valid: boolean, text: string, seen: boolean): FieldLook =>
  valid ? (text.trim() ? 'ok' : 'quiet') : seen ? 'fix' : 'quiet';

const BORDER: Record<FieldLook, string> = {
  ok: 'border-emerald-600/60 bg-emerald-50/20',
  quiet: 'border-black/15 bg-white',
  fix: 'border-amber-500 bg-amber-50/50',
};
export const fieldBorder = (look: FieldLook) => BORDER[look];

/** The word at the right above a field */
export const FieldStatus: React.FC<{ look: FieldLook; ok?: string; quiet?: string; fix?: string }> = ({
  look,
  ok = '✓',
  quiet = '',
  fix = 'Please check',
}) => (
  <span className={`text-[10px] font-semibold ${look === 'ok' ? 'text-emerald-700' : look === 'fix' ? 'text-amber-800' : 'text-[#6B6A66]'}`}>
    {look === 'ok' ? ok : look === 'fix' ? fix : quiet}
  </span>
);

/** The line under a field: a hint first, the way to put it right when needed */
export const FieldHint: React.FC<{ look: FieldLook; id: string; hint: string; children: React.ReactNode }> = ({ look, id, hint, children }) => (
  <span id={id} className={`block text-[11px] mt-1 ${look === 'fix' ? 'text-amber-900 font-medium' : 'text-[#6B6A66]'}`}>
    {look === 'quiet' ? hint : children}
  </span>
);
