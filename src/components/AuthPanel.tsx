import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { MIN_SELLER_PASSWORD_SCORE, passwordStrength } from '../services/sellerOnboarding';
import { saveAddress, saveDetails } from '../services/customerProfile';
import { AddressForm, draftProblem, draftToPayload, emptyDraft, type AddressDraft } from './AddressForm';

type AuthMode = 'CODE' | 'LOGIN' | 'SIGNUP' | 'FORGOT';

// Google does not allow its sign-in inside the browser of another app (a link opened in Facebook,
// Instagram, TikTok...): the customer would only see Google's error page
const inAppBrowser = () => /FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|TikTok|Snapchat|Pinterest\/|Line\//i.test(navigator.userAgent);

interface AuthPanelProps {
  title?: string;
  subtitle?: string;
  allowSignup?: boolean;
  onSuccess?: () => void;
  /** Seller Center / admin team: require a "Good" password or better for new accounts */
  strongPassword?: boolean;
  /** Store sign-up: also take the mobile number and the full delivery address (saved to My Account) */
  collectDelivery?: boolean;
  /** Customers: sign in or sign up with a 6-digit e-mail code (server/emailSignIn.ts) */
  allowCode?: boolean;
}

// Login / sign-up / forgot-password form used by the storefront account modal and the admin gate
export const AuthPanel: React.FC<AuthPanelProps> = ({ title, subtitle, allowSignup = true, onSuccess, strongPassword = false, collectDelivery = false, allowCode = false }) => {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, resetPassword, refreshAccount, codeSignIn, requestSignInCode, signInWithCode } = useStore();
  const withCode = allowCode && codeSignIn;
  const [delivery, setDelivery] = useState<AddressDraft>(() => emptyDraft());
  const [badField, setBadField] = useState('');
  const [mode, setMode] = useState<AuthMode>(withCode ? 'CODE' : 'LOGIN');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const strength = passwordStrength(password);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // E-mail code: the address it went to, the ticket that ties it to this browser, and the wait before another one
  const [codeSent, setCodeSent] = useState<{ email: string; ticket: string } | null>(null);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  useEffect(() => {
    if (codeSent) codeInput.current?.focus();
  }, [codeSent]);

  const sendCode = async () => {
    if (busy || wait > 0) return;
    setError(null);
    setInfo(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError('Enter a correct e-mail address.');
    setBusy(true);
    const r = await requestSignInCode(email);
    setBusy(false);
    if (!r.ok || !r.ticket) {
      if (r.retryAfter) setWait(Number(r.retryAfter) || 60);
      return setError(r.message || 'Could not send the code. Please try again.');
    }
    setCode('');
    setWait(60);
    setCodeSent({ email: email.trim(), ticket: r.ticket });
  };

  const submitCode = async (value: string) => {
    if (busy || !codeSent || value.length !== 6) return;
    setError(null);
    setBusy(true);
    const r = await signInWithCode(codeSent.email, value, codeSent.ticket);
    setBusy(false);
    if (!r.ok) {
      setCode('');
      codeInput.current?.focus();
      return setError(r.message || 'Something went wrong. Please try again.');
    }
    onSuccess?.();
  };

  // On a slow connection this window can open before the store says that codes are on: change to them
  // then, unless the person has already typed something or chosen another way
  const chosen = useRef(false);
  useEffect(() => {
    if (withCode && !chosen.current && !email && !password) setMode('CODE');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withCode]);

  const switchMode = (next: AuthMode) => {
    chosen.current = true;
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const fullName = collectDelivery ? delivery.name : name;
    if (mode === 'SIGNUP') {
      if (fullName.trim().length < 2) return setError('Please enter your full name.');
      if (collectDelivery) {
        const p = draftProblem(delivery);
        if (p) {
          setBadField(p.field);
          return setError(p.message);
        }
        setBadField('');
      }
      if (password.length < 8) return setError('Password kam az kam 8 characters ka rakhein.');
      if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        return setError('The password must contain both letters and numbers.');
      }
      if (strongPassword && strength.score < MIN_SELLER_PASSWORD_SCORE) {
        return setError(`This account needs a stronger password: add ${strength.tips.join(', ') || 'more characters'}.`);
      }
      if (password !== confirmPassword) return setError('The two passwords do not match.');
    }

    setBusy(true);
    const result =
      mode === 'LOGIN'
        ? await signInWithEmail(email, password)
        : mode === 'SIGNUP'
        ? await signUpWithEmail(fullName, email, password)
        : await resetPassword(email);

    if (!result.ok) {
      setBusy(false);
      setError(result.message || 'Something went wrong. Please try again.');
      return;
    }
    // New store account: the mobile number and the delivery address go to My Account. The account
    // record is made first (refreshAccount), so the number is not overwritten by it.
    if (mode === 'SIGNUP' && collectDelivery) {
      try {
        await refreshAccount();
        await saveDetails(fullName, delivery.phone, delivery.countryCode);
        await saveAddress({ ...draftToPayload(delivery), makeDefault: true });
        await refreshAccount();
      } catch (err: any) {
        // Keep the window open so the customer reads it
        setBusy(false);
        setInfo(`Account created. The address could not be saved (${err.message}); please add it in My Account.`);
        return;
      }
    }
    setBusy(false);
    if (mode === 'FORGOT') {
      setInfo(result.message || 'A reset link has been sent.');
      return;
    }
    if (result.message) setInfo(result.message);
    onSuccess?.();
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    const result = await signInWithGoogle();
    setBusy(false);
    if (!result.ok) {
      setError(result.message || 'Google sign-in failed.');
      return;
    }
    onSuccess?.();
  };

  const inputClass =
    'w-full px-3 py-2.5 bg-white border border-black/20 text-sm text-[#141413] focus:border-black focus:outline-none';

  return (
    <div data-clarity-mask="true" className="w-full max-w-sm space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-display text-[#141413]">
          {title ||
            (mode === 'SIGNUP' ? 'Create account' : mode === 'FORGOT' ? 'Password reset' : mode === 'CODE' ? 'Sign in or create account' : 'Sign in')}
        </h2>
        {subtitle && <p className="text-xs text-[#575653]">{subtitle}</p>}
      </div>

      {mode !== 'FORGOT' && !codeSent && !(withCode && inAppBrowser()) && (
        <>
          <button
            type="button"
            onClick={handleGoogle}
            disabled={busy}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-black/25 bg-white text-sm font-semibold text-[#141413] hover:bg-black/[0.03] cursor-pointer disabled:opacity-60"
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            {mode === 'SIGNUP' ? 'Sign up' : mode === 'CODE' ? 'Continue' : 'Sign in'} with Google
          </button>
          <div className="flex items-center gap-3 text-[11px] text-[#787774]">
            <span className="flex-1 h-px bg-black/10" />
            {mode === 'CODE' ? 'or with your e-mail' : 'ya email se'}
            <span className="flex-1 h-px bg-black/10" />
          </div>
        </>
      )}

      {mode === 'CODE' ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (codeSent) submitCode(code);
            else sendCode();
          }}
          className="space-y-3"
        >
          {!codeSent ? (
            <div>
              <label className="block text-xs text-[#575653] mb-1" htmlFor="auth-code-email">
                E-mail address
              </label>
              <input
                id="auth-code-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@gmail.com"
                className={`${inputClass} text-base sm:text-sm`}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-[#575653]">
                We sent a 6-digit code to <strong className="text-[#141413] break-all">{codeSent.email}</strong>. It can take a minute; look in spam too.
              </p>
              <label className="block text-xs text-[#575653]" htmlFor="auth-code">
                6-digit code
              </label>
              <input
                id="auth-code"
                ref={codeInput}
                value={code}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setCode(v);
                  // The last digit signs in by itself
                  if (v.length === 6) submitCode(v);
                }}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="••••••"
                className={`${inputClass} text-center font-mono text-xl tracking-[0.4em]`}
              />
            </div>
          )}
          {error && (
            <div role="alert" className="p-2.5 text-xs bg-rose-50 border border-rose-300 text-rose-800">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={busy || (codeSent ? code.length !== 6 : wait > 0)}
            className="w-full px-4 py-3 bg-[#141413] text-white text-sm font-semibold hover:bg-black cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Please wait...' : codeSent ? 'Continue' : wait > 0 ? `Send again in ${wait}s` : 'Send me a code'}
          </button>
          {codeSent && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setCodeSent(null);
                  setCode('');
                  setError(null);
                  setWait(0);
                }}
                className="py-1 underline cursor-pointer"
              >
                Change e-mail
              </button>
              <button type="button" onClick={sendCode} disabled={busy || wait > 0} className="py-1 font-semibold underline cursor-pointer disabled:opacity-60 disabled:no-underline">
                {wait > 0 ? `Send again in ${wait}s` : 'Send again'}
              </button>
            </div>
          )}
        </form>
      ) : (
      <form onSubmit={handleSubmit} className="space-y-3">
        {mode === 'SIGNUP' && collectDelivery && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#141413]">Your delivery details (used for your orders, change them any time in My Account)</div>
            <AddressForm value={delivery} onChange={setDelivery} hideLabel badField={badField} />
          </div>
        )}
        {mode === 'SIGNUP' && !collectDelivery && (
          <div>
            <label className="block text-xs text-[#575653] mb-1" htmlFor="auth-name">
              Poora naam
            </label>
            <input
              id="auth-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              required
            />
          </div>
        )}
        <div>
          <label className="block text-xs text-[#575653] mb-1" htmlFor="auth-email">
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            required
          />
        </div>
        {mode !== 'FORGOT' && (
          <div>
            <label className="block text-xs text-[#575653] mb-1" htmlFor="auth-password">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'SIGNUP' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} pr-14`}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#575653] cursor-pointer"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {/* How strong the new password is, and what would make it stronger */}
            {mode === 'SIGNUP' && password && (
              <div className="mt-1.5 space-y-1">
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((n) => (
                    <span
                      key={n}
                      className={`h-1 rounded-full ${
                        strength.score >= n ? (strength.score <= 1 ? 'bg-rose-500' : strength.score === 2 ? 'bg-amber-500' : 'bg-emerald-600') : 'bg-black/10'
                      }`}
                    />
                  ))}
                </div>
                <div className="text-[11px] text-[#575653]">
                  <strong>{strength.label}</strong>
                  {strength.tips.length > 0 && ` — add ${strength.tips.join(', ')}`}
                </div>
              </div>
            )}
          </div>
        )}
        {mode === 'SIGNUP' && (
          <div>
            <label className="block text-xs text-[#575653] mb-1" htmlFor="auth-password2">
              Confirm password
            </label>
            <input
              id="auth-password2"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputClass}
              required
            />
          </div>
        )}

        {error && (
          <div role="alert" className="p-2.5 text-xs bg-rose-50 border border-rose-300 text-rose-800">
            {error}
          </div>
        )}
        {info && <div className="p-2.5 text-xs bg-emerald-50 border border-emerald-300 text-emerald-800">{info}</div>}

        <button
          type="submit"
          disabled={busy}
          className="w-full px-4 py-2.5 bg-[#141413] text-white text-sm font-semibold hover:bg-black cursor-pointer disabled:opacity-60"
        >
          {busy
            ? 'Please wait...'
            : mode === 'LOGIN'
            ? 'Login'
            : mode === 'SIGNUP'
            ? 'Create account'
            : 'Send reset link'}
        </button>
      </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {mode === 'CODE' ? (
          <button type="button" onClick={() => { setCodeSent(null); switchMode('LOGIN'); }} className="py-1 text-[#575653] underline cursor-pointer">
            Use a password instead
          </button>
        ) : mode === 'LOGIN' ? (
          <>
            <button type="button" onClick={() => switchMode('FORGOT')} className="text-[#575653] underline cursor-pointer">
              Password bhool gaye?
            </button>
            {allowSignup && (
              <button type="button" onClick={() => switchMode('SIGNUP')} className="font-semibold underline cursor-pointer">
                Create a new account
              </button>
            )}
          </>
        ) : (
          <button type="button" onClick={() => switchMode('LOGIN')} className="font-semibold underline cursor-pointer">
            Back to sign in
          </button>
        )}
        {withCode && mode !== 'CODE' && (
          <button type="button" onClick={() => switchMode('CODE')} className="w-full text-left font-semibold underline cursor-pointer">
            Sign in with an e-mail code (no password)
          </button>
        )}
      </div>
    </div>
  );
};

// Full-screen modal wrapper for the storefront
export const AuthModal: React.FC<{ open: boolean; onClose: () => void; onSuccess?: () => void; subtitle?: string }> = ({ open, onClose, onSuccess, subtitle }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="relative bg-[#FBFBF9] border border-black/15 p-6 sm:p-8 w-full max-w-md max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 px-2 text-lg text-[#575653] hover:text-[#141413] cursor-pointer"
        >
          ×
        </button>
        <AuthPanel
          collectDelivery
          allowCode
          subtitle={subtitle || 'Sign in to place orders and see your orders and saved addresses.'}
          onSuccess={onSuccess || onClose}
        />
      </div>
    </div>
  );
};
