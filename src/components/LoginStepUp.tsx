import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { getAuthHeaders } from '../lib/firebase';

// Extra login checks after signing in (server/stepUp.ts):
//   super admin: captcha -> "Yes, it's me" email link -> 6-character Telegram code
//   seller:      captcha -> 6-character email code
// Steps that are not set up on the server yet are skipped by the server.

type Portal = 'ADMIN' | 'SELLER';
interface Status {
  portal: Portal;
  steps: string[];
  email: string;
  emailOk: boolean;
  codeChannel: 'TELEGRAM' | 'EMAIL' | null;
  codeExpiresAt: number | null;
}

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, any>) => string;
      remove: (id: string) => void;
    };
  }
}

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let turnstileLoading: Promise<void> | null = null;
const loadTurnstile = () => {
  if (window.turnstile) return Promise.resolve();
  if (!turnstileLoading) {
    turnstileLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TURNSTILE_SRC;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        turnstileLoading = null;
        reject(new Error('Captcha could not load.'));
      };
      document.head.appendChild(s);
    });
  }
  return turnstileLoading;
};

const api = async (path: string, body?: object) => {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: await getAuthHeaders(),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { code: data.code, retryAfter: Number(data.retryAfter) || 0 });
  return data;
};

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const secondsLeft = (until: number | null) => (until ? Math.max(0, Math.round((until - Date.now()) / 1000)) : 0);

export const LoginStepUp: React.FC<{ portal: Portal }> = ({ portal }) => {
  const { firebaseUser, refreshStepUp, signOut, signInWithGoogle } = useStore();
  const [siteKey, setSiteKey] = useState<string | null | undefined>(undefined);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRound, setCaptchaRound] = useState(0);
  const [status, setStatus] = useState<Status | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  // The owner's Gmail account opens only with Google; and after too many tries: when the next one is allowed
  const [googleNeeded, setGoogleNeeded] = useState(false);
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const captchaBox = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  const finish = async () => {
    await refreshStepUp();
  };

  // Which steps the server has switched on
  useEffect(() => {
    fetch('/api/auth/step-up/config')
      .then((r) => r.json())
      .then((c) => setSiteKey(c.captchaSiteKey || null))
      .catch(() => setSiteKey(null));
  }, []);

  // A check that is already running goes on where it was: on a phone this page is often loaded anew after the e-mail was read
  useEffect(() => {
    let gone = false;
    api('/api/auth/step-up/status')
      .then((d) => {
        if (gone) return;
        if (d.done) finish();
        else if (d.status) setStatus((now) => now || d.status);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Captcha widget
  useEffect(() => {
    if (!siteKey || status || !captchaBox.current) return;
    let cancelled = false;
    loadTurnstile()
      .then(() => {
        if (cancelled || !captchaBox.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(captchaBox.current, {
          sitekey: siteKey,
          callback: (t: string) => setCaptchaToken(t),
          'expired-callback': () => setCaptchaToken(''),
          'error-callback': () => setCaptchaToken(''),
        });
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, status, captchaRound]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await api('/api/auth/step-up/start', { portal, captchaToken });
      if (data.done) return await finish();
      setStatus(data.status);
      setCaptchaToken(''); // used up: "start again" needs a new one
    } catch (e: any) {
      // Refused before the captcha was looked at: it stays good for the try with Google
      if (e.code === 'GOOGLE_REQUIRED') return setGoogleNeeded(true);
      setError(e.message);
      if (e.retryAfter) setWaitUntil(Date.now() + e.retryAfter * 1000);
      // A captcha answer works once: show a fresh one
      setCaptchaToken('');
      setCaptchaRound((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const withGoogle = async () => {
    setBusy(true);
    setError(null);
    const r = await signInWithGoogle();
    setBusy(false);
    if (!r.ok) return setError(r.message || 'Google sign-in failed. Please try again.');
    setGoogleNeeded(false);
    if (captchaToken || siteKey === null) await start();
  };

  // No captcha on the server: start at once
  useEffect(() => {
    if (siteKey === null && !status && !busy && !error) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);

  // While waiting for the email link: ask the server every 3 seconds (no database reads)
  useEffect(() => {
    if (!status || (status.emailOk && status.codeChannel) || !status.steps.includes('EMAIL_LINK')) return;
    const t = setInterval(async () => {
      try {
        const data = await api('/api/auth/step-up/status');
        if (data.done) return finish();
        if (data.status) setStatus(data.status);
        else {
          // The server restarted or the check timed out
          setStatus(null);
          setError('The login check expired. Please start again.');
        }
      } catch {}
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.emailOk, status?.codeChannel]);

  // Countdown for the code, and for the next try
  useEffect(() => {
    if (!status?.codeExpiresAt && !waitUntil) return;
    const t = setInterval(() => {
      setTick((n) => n + 1);
      if (waitUntil && Date.now() >= waitUntil) {
        setWaitUntil(null);
        setError(null);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [status?.codeExpiresAt, waitUntil]);

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length !== 6) return setError('The code has 6 characters.');
    setBusy(true);
    setError(null);
    try {
      const data = await api('/api/auth/step-up/code', { code: code.trim() });
      if (data.done) await finish();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await api('/api/auth/step-up/resend', {});
      setStatus(data.status);
      setCode('');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const waitingForLink = status?.steps.includes('EMAIL_LINK') && !status.emailOk;
  const waitingForCode = status && !waitingForLink && status.codeChannel;
  const left = secondsLeft(status?.codeExpiresAt ?? null);
  const waiting = secondsLeft(waitUntil);

  return (
    <div className="min-h-screen flex items-center justify-center bg-page p-4">
      <div className="w-full max-w-md bg-white border border-line p-6 sm:p-8 space-y-5 text-sm text-ink rounded-card">
        <div>
          <h2 className="text-xl font-display font-bold">Login check</h2>
          <p className="text-xs text-soft mt-1">
            {portal === 'ADMIN' ? 'Super admin' : 'Seller Center'} · {firebaseUser?.email}
          </p>
        </div>

        {error && <div className="p-2.5 bg-rose-50 border border-rose-300 text-rose-800 text-xs rounded-btn">{error}</div>}

        {!status && googleNeeded && (
          <div className="space-y-3">
            <p className="font-semibold">Use "Sign in with Google"</p>
            <p className="text-xs text-soft">
              This is the store owner's account. To keep the store safe it opens only with Google, not with a password or an emailed code. Choose <strong>{firebaseUser?.email}</strong> in the Google window.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={withGoogle}
              className="w-full px-4 py-2.5 bg-brand text-white text-xs font-bold disabled:opacity-40 cursor-pointer rounded-btn"
            >
              {busy ? 'Please wait...' : 'Sign in with Google'}
            </button>
          </div>
        )}

        {/* (kept on the page while Google is asked, so that the finished captcha is not lost) */}
        {!status && (
          <div className={googleNeeded ? 'hidden' : 'space-y-3'}>
            <p className="text-xs text-soft">Step 1: show that you are a person, not a robot.</p>
            {siteKey === undefined && <div className="text-xs">Loading...</div>}
            {siteKey && <div ref={captchaBox} />}
            {siteKey && (
              <button
                type="button"
                disabled={!captchaToken || busy || waiting > 0}
                onClick={start}
                className="w-full px-4 py-2.5 bg-brand text-white text-xs font-bold disabled:opacity-40 cursor-pointer rounded-btn"
              >
                {busy ? 'Please wait...' : waiting > 0 ? `Try again in ${clock(waiting)}` : 'Continue'}
              </button>
            )}
            {siteKey === null && busy && <div className="text-xs">Please wait...</div>}
            {siteKey === null && !busy && error && (
              <button type="button" disabled={waiting > 0} onClick={start} className="w-full px-4 py-2.5 bg-brand text-white text-xs font-bold disabled:opacity-40 cursor-pointer rounded-btn">
                {waiting > 0 ? `Try again in ${clock(waiting)}` : 'Try again'}
              </button>
            )}
          </div>
        )}

        {waitingForLink && (
          <div className="space-y-2">
            <p className="font-semibold">Check your email</p>
            <p className="text-xs text-soft">
              We sent a link to <strong>{status!.email}</strong>. Open the email (on your phone or here) and press
              <strong> "Yes, it's me"</strong> within 10 minutes. This page continues by itself.
            </p>
            <div className="text-xs text-soft animate-pulse">Waiting for the email link...</div>
            <p className="text-xs text-soft">
              No email? Look in Spam too, or{' '}
              <button type="button" onClick={() => setStatus(null)} className="underline cursor-pointer">
                start again
              </button>
              .
            </p>
          </div>
        )}

        {waitingForCode && (
          <form onSubmit={submitCode} className="space-y-3">
            <p className="font-semibold">
              {status!.codeChannel === 'TELEGRAM' ? 'Enter the code sent to your Telegram' : `Enter the code sent to ${status!.email}`}
            </p>
            <p className="text-xs text-soft">6 characters. Capital and small letters matter.</p>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\s/g, '').slice(0, 6))}
              autoComplete="one-time-code"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              placeholder="aB3xK9"
              className="w-full px-3 py-3 border border-line-2 font-mono text-2xl tracking-[0.4em] text-center"
            />
            <div className="text-xs text-soft">
              {left > 0 ? `Expires in ${clock(left)}` : 'The code has expired.'}
            </div>
            <button
              type="submit"
              disabled={busy || left === 0}
              className="w-full px-4 py-2.5 bg-brand text-white text-xs font-bold disabled:opacity-40 cursor-pointer rounded-btn"
            >
              {busy ? 'Checking...' : 'Verify'}
            </button>
            <button type="button" onClick={resend} disabled={busy} className="text-xs underline cursor-pointer">
              Send a new code
            </button>
          </form>
        )}

        <button type="button" onClick={signOut} className="text-xs underline text-soft cursor-pointer">
          Logout / use another account
        </button>
      </div>
    </div>
  );
};
