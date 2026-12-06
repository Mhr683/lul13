import React, { useEffect, useState } from 'react';
import { MailCheck } from 'lucide-react';
import { auth } from '../lib/firebase';

// Checkout e-mail check (server/checkoutEmail.ts): "Send code" mails a 6-digit code to the e-mail in
// the delivery address; the customer types it here. A proved e-mail is remembered for the account.

async function post(path: string, body: unknown) {
  await auth.authStateReady();
  const t = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Could not reach the store. Please try again.'), { retryAfter: data?.retryAfter });
  return data;
}

/** E-mails already proved for the signed-in account */
export async function loadVerifiedEmails(): Promise<string[]> {
  await auth.authStateReady();
  if (!auth.currentUser) return [];
  const t = await auth.currentUser.getIdToken();
  const res = await fetch('/api/checkout/verified-emails', { headers: { Authorization: `Bearer ${t}` } });
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data?.emails) ? data.emails : [];
}

export const CheckoutEmailVerify: React.FC<{ email: string; formatOk: boolean; onVerified: (email: string) => void }> = ({ email, formatOk, onVerified }) => {
  const e = email.trim().toLowerCase();
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // A different e-mail typed: start again
  useEffect(() => {
    if (sentTo && sentTo !== e) {
      setSentTo('');
      setCode('');
      setMsg('');
    }
  }, [e, sentTo]);

  const send = async () => {
    if (!formatOk || busy || wait > 0) return;
    setBusy(true);
    setMsg('');
    try {
      const d = await post('/api/checkout/email-code', { email: e });
      if (d.verified) return onVerified(e);
      setSentTo(e);
      setWait(60);
      setMsg(`We sent a 6-digit code to ${e}. Check your inbox (and spam).`);
    } catch (err: any) {
      if (err.retryAfter) setWait(Number(err.retryAfter) || 60);
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setMsg('');
    try {
      await post('/api/checkout/email-verify', { email: e, code });
      onVerified(e);
    } catch (err: any) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 p-3 rounded-lg border border-amber-300 bg-amber-50 space-y-2 text-xs text-amber-950">
      <div className="flex items-center gap-1.5 font-semibold">
        <MailCheck className="w-4 h-4" /> Verify your e-mail to continue
      </div>
      {!sentTo ? (
        <button
          type="button"
          onClick={send}
          disabled={!formatOk || busy || wait > 0}
          className="px-3.5 py-2 rounded bg-[#141413] text-white font-semibold cursor-pointer disabled:opacity-50"
        >
          {busy ? 'Sending...' : wait > 0 ? `Send code again in ${wait}s` : 'Send 6-digit code'}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={code}
            onChange={(ev) => setCode(ev.target.value.replace(/\D/g, '').slice(0, 6))}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') {
                ev.preventDefault();
                verify();
              }
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="6-digit code"
            className="w-32 px-3 py-2 border border-black/20 rounded bg-white font-mono tracking-[0.3em] text-sm"
          />
          <button
            type="button"
            onClick={verify}
            disabled={code.length !== 6 || busy}
            className="px-3.5 py-2 rounded bg-[#0E7A43] text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Checking...' : 'Verify'}
          </button>
          <button type="button" onClick={send} disabled={busy || wait > 0} className="underline font-semibold cursor-pointer disabled:opacity-50 disabled:no-underline">
            {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
          </button>
        </div>
      )}
      {!formatOk && <p>Write a correct e-mail address first.</p>}
      {msg && <p className="font-medium">{msg}</p>}
    </div>
  );
};
