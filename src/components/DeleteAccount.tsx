import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { auth } from '../lib/firebase';
import { DELETE_WAIT_DAYS, DELETE_WORD } from '../data/accountDeletion';

// Deleting the own account (server/accountDeletion.ts): what stands in the way, what is lost, a code from the
// account's e-mail and the word DELETE. Until the date the customer can keep the account.

type Status = { state: 'NONE' | 'WAITING' | 'CLOSED' | 'DELETING'; dueAt: string };
type Check = { blockers: { kind: string; text: string }[]; warnings: string[]; credit: number; orders: number; email: string };

async function call(path: string, body?: unknown) {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error('Please sign in first.');
  const token = await auth.currentUser.getIdToken();
  const res = await fetch(`/api/account/deletion${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Could not reach the store. Please try again.'), { blockers: data?.blockers });
  return data;
}

const dayText = (iso: string) => new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' });
const dark = 'inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#141413] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const red = 'inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

function useDeletionStatus() {
  const { firebaseUser } = useStore();
  const uid = firebaseUser?.uid || '';
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    setStatus(null);
    if (!uid) return;
    let live = true;
    call('')
      .then((s) => live && setStatus({ state: s.state, dueAt: s.dueAt }))
      .catch(() => live && setStatus({ state: 'NONE', dueAt: '' }));
    return () => {
      live = false;
    };
  }, [uid]);
  return [status, setStatus] as const;
}

const Planned: React.FC<{ status: Status; onKept: () => void }> = ({ status, onKept }) => {
  const { showToast } = useStore();
  const [busy, setBusy] = useState(false);
  return (
    <div role="status" className="p-5 rounded-2xl border border-amber-300 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <p className="text-sm text-amber-950 leading-relaxed">
        {status.state === 'WAITING' ? (
          <>
            <strong className="block">Your account will be deleted on {dayText(status.dueAt)}.</strong>
            Changed your mind? You can keep it until then.
          </>
        ) : (
          <strong>Your account is being deleted now.</strong>
        )}
      </p>
      {status.state === 'WAITING' && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await call('/keep', {});
              showToast('Your account stays. Nothing was deleted.');
              onKept();
            } catch (err: any) {
              showToast(err.message);
            } finally {
              setBusy(false);
            }
          }}
          className={`${dark} shrink-0 w-full sm:w-auto`}
        >
          Keep my account
        </button>
      )}
    </div>
  );
};

/** My Account: the notice while a deletion is planned, else a small link to the page */
export const AccountDeletionRow: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const [status, setStatus] = useDeletionStatus();
  if (!status) return null;
  if (status.state !== 'NONE') return <Planned status={status} onKept={() => setStatus({ state: 'NONE', dueAt: '' })} />;
  return (
    <div className="pt-6 border-t border-black/[0.07] text-xs text-[#575653]">
      Do not need your account any more?{' '}
      <a
        href="/delete-account"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
          e.preventDefault();
          onOpen();
        }}
        className="underline underline-offset-2 text-[#141413] font-medium inline-block py-2"
      >
        Delete my account
      </a>
    </div>
  );
};

export const DeleteAccountPanel: React.FC<{ onSignIn: () => void }> = ({ onSignIn }) => {
  const { firebaseUser } = useStore();
  const [status, setStatus] = useDeletionStatus();
  const [check, setCheck] = useState<Check | null>(null);
  const [understood, setUnderstood] = useState(false);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const uid = firebaseUser?.uid || '';
  const startAgain = () => {
    setCheck(null);
    setUnderstood(false);
    setSent(false);
    setCode('');
    setWord('');
    setError('');
  };
  useEffect(startAgain, [uid]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err: any) {
      if (err.blockers) setCheck((c) => (c ? { ...c, blockers: err.blockers } : c));
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const lookUp = () =>
    run(async () => {
      const { blockers, warnings, credit, orders, email } = await call('/check');
      setCheck({ blockers, warnings, credit, orders, email });
    });
  const sendCode = () =>
    run(async () => {
      await call('/code', {});
      setSent(true);
      setCode('');
    });

  if (!firebaseUser) {
    return (
      <div className="p-5 rounded-2xl border border-black/10 bg-[#F7F6F2] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-[#444340]">Sign in first, so that nobody else can delete your account.</p>
        <button type="button" onClick={onSignIn} className={`${dark} shrink-0 w-full sm:w-auto`}>
          Sign in
        </button>
      </div>
    );
  }
  if (!status) return <div className="h-24 rounded-2xl bg-[#F7F6F2] animate-pulse" aria-hidden="true" />;
  if (status.state !== 'NONE') {
    return (
      <Planned
        status={status}
        onKept={() => {
          startAgain();
          setStatus({ state: 'NONE', dueAt: '' });
        }}
      />
    );
  }

  const problem = error && (
    <p role="alert" className="flex items-start gap-2 text-sm text-red-800">
      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
    </p>
  );

  if (!check) {
    return (
      <div data-clarity-mask="true" className="p-5 rounded-2xl border border-black/10 bg-[#F7F6F2] space-y-3">
        <p className="text-sm text-[#444340] break-words">
          You are signed in as <strong className="text-[#141413]">{firebaseUser.email}</strong>. We first check that no order or money of yours is still open.
        </p>
        <button type="button" disabled={busy} onClick={lookUp} className={`${dark} w-full sm:w-auto`}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Check my account
        </button>
        {problem}
      </div>
    );
  }

  if (check.blockers.length) {
    return (
      <div data-clarity-mask="true" className="p-5 rounded-2xl border border-amber-300 bg-amber-50 space-y-3">
        <strong className="flex items-start gap-2 text-sm text-amber-950">
          <ShieldCheck className="w-5 h-5 shrink-0" /> Your account cannot be deleted yet
        </strong>
        <ul className="list-disc pl-5 space-y-1 text-sm text-amber-950">
          {check.blockers.slice(0, 20).map((b) => (
            <li key={b.text}>{b.text}</li>
          ))}
        </ul>
        <p className="text-xs text-amber-900">This protects your parcel and your money. Nothing was changed. You can ask again when this is finished.</p>
        <button type="button" disabled={busy} onClick={lookUp} className={`${dark} w-full sm:w-auto`}>
          Check again
        </button>
        {error && error !== 'The account cannot be deleted yet.' && problem}
      </div>
    );
  }

  return (
    <div data-clarity-mask="true" className="p-5 rounded-2xl border border-red-200 bg-white space-y-5">
      <div className="space-y-2">
        <strong className="flex items-start gap-2 text-sm text-[#141413]">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-[#0E7A43]" /> No open order, payment or refund was found
        </strong>
        <ul className="list-disc pl-5 space-y-1 text-sm text-[#444340]">
          <li>Your login, name, mobile number, photo and saved addresses will be deleted for good.</li>
          {check.orders > 0 && <li>{check.orders === 1 ? 'Your order stays' : `Your ${check.orders} orders stay`} in our business records, but you will not see {check.orders === 1 ? 'it' : 'them'} in an account any more.</li>}
          {check.credit > 0 && (
            <li className="font-semibold text-red-800">You will lose your referral credit of PKR {check.credit.toLocaleString('en-PK')}. You can use it on an order first.</li>
          )}
          {check.warnings.map((w) => (
            <li key={w} className="text-amber-900">
              {w}
            </li>
          ))}
        </ul>
      </div>

      <label className="flex items-start gap-3 text-sm text-[#141413] cursor-pointer">
        <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#141413]" />
        <span>I have read what will be deleted{check.credit > 0 ? ', and I know that I lose my referral credit' : ''}. After {DELETE_WAIT_DAYS} days this cannot be undone.</span>
      </label>

      {!sent ? (
        <button type="button" disabled={busy || !understood} onClick={sendCode} className={`${dark} w-full sm:w-auto`}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} E-mail me a code
        </button>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await call('', { code, word, understood });
              setStatus({ state: r.state, dueAt: r.dueAt });
            });
          }}
        >
          <p className="text-sm text-[#444340] break-words">
            We sent a 6-digit code to <strong className="text-[#141413]">{check.email}</strong>. It works for 10 minutes.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-xs font-semibold text-[#141413] space-y-1.5">
              <span>Code from the e-mail</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                className="w-full px-3 py-3 border border-black/20 rounded-lg text-base font-mono tracking-widest font-normal"
              />
            </label>
            <label className="block text-xs font-semibold text-[#141413] space-y-1.5">
              <span>Type {DELETE_WORD} to confirm</span>
              <input
                value={word}
                onChange={(e) => setWord(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="w-full px-3 py-3 border border-black/20 rounded-lg text-base font-normal"
              />
            </label>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <button type="submit" disabled={busy || !understood || code.length !== 6 || word.trim().toUpperCase() !== DELETE_WORD} className={red}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Delete my account in {DELETE_WAIT_DAYS} days
            </button>
            <button type="button" disabled={busy} onClick={sendCode} className="px-4 py-3 text-sm font-medium underline underline-offset-2 cursor-pointer disabled:opacity-50">
              Send a new code
            </button>
          </div>
        </form>
      )}
      {problem}
    </div>
  );
};
