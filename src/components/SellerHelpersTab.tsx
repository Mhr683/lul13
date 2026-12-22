import React, { useEffect, useState } from 'react';
import { ClipboardList, Copy, UserPlus, Users } from 'lucide-react';
import { HELPER_AREAS, HELPER_INVITE_DAYS, MAX_HELPERS, type HelperArea, type HelperInvite, type HelperStep, type ShopHelper } from '../services/shopHelpers';
import { HelpDot } from './HelpDot';
import { Empty, Loading, Panel, chipTone, ui } from './SellerUi';

// Seller Center → Helpers: the owner lets other people work in the shop with their own login (server/shopHelpers.ts).

type Api = <T = any>(path: string, init?: RequestInit) => Promise<T>;

const STATES: Record<ShopHelper['state'], { text: string; tone: keyof typeof chipTone }> = {
  ACTIVE: { text: 'Helping', tone: 'green' },
  INVITED: { text: 'Invited', tone: 'amber' },
  ENDED: { text: 'Invitation ended', tone: 'grey' },
};
const when = (iso: string) => new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' });

const AreaBoxes: React.FC<{ name: string; value: HelperArea[]; onChange: (v: HelperArea[]) => void; disabled?: boolean; long?: boolean }> = ({ name, value, onChange, disabled, long }) => (
  <div className={long ? 'space-y-2' : 'flex flex-wrap gap-x-4 gap-y-1.5'}>
    {HELPER_AREAS.map((a) => (
      <label key={a.id} className="flex items-start gap-2 text-[12.5px] text-[#141413] cursor-pointer">
        <input
          type="checkbox"
          name={`${name}-${a.id}`}
          checked={value.includes(a.id)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked ? [...value, a.id] : value.filter((x) => x !== a.id))}
          className="mt-0.5 w-4 h-4 accent-[#0E7A43] shrink-0"
        />
        <span>
          <span className="font-semibold">{a.label}</span>
          {long && <span className="block text-[11.5px] text-[#6B6963] leading-snug">{a.what}</span>}
        </span>
      </label>
    ))}
  </div>
);

export const SellerHelpersTab: React.FC<{ api: Api; shopName: string; showToast: (text: string) => void }> = ({ api, shopName, showToast }) => {
  const [helpers, setHelpers] = useState<ShopHelper[] | null>(null);
  const [steps, setSteps] = useState<HelperStep[]>([]);
  const [failed, setFailed] = useState('');
  const [email, setEmail] = useState('');
  const [areas, setAreas] = useState<HelperArea[]>(['ORDERS']);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => {
    setFailed('');
    api<{ helpers: ShopHelper[]; steps: HelperStep[] }>('/api/seller/helpers')
      .then((d) => {
        setHelpers(d.helpers || []);
        setSteps(d.steps || []);
      })
      .catch((err) => setFailed(err.message));
  };
  useEffect(load, []);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('new');
    setProblem('');
    try {
      const d = await api<{ helper: ShopHelper }>('/api/seller/helpers', { method: 'POST', body: JSON.stringify({ email, areas }) });
      setHelpers((list) => [d.helper, ...(list || [])]);
      setEmail('');
      showToast('Invited. Now send your helper the text ("Copy text").');
    } catch (err: any) {
      setProblem(err.message);
    } finally {
      setBusy('');
    }
  };
  const change = async (h: ShopHelper, next: HelperArea[]) => {
    if (!next.length) return showToast('Leave at least one, or remove this helper.');
    setBusy(h.id);
    try {
      const d = await api<{ areas: HelperArea[] }>(`/api/seller/helpers/${encodeURIComponent(h.id)}/areas`, { method: 'POST', body: JSON.stringify({ areas: next }) });
      setHelpers((list) => (list || []).map((x) => (x.id === h.id ? { ...x, areas: d.areas } : x)));
      showToast('Saved. It counts at once.');
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };
  const remove = async (h: ShopHelper) => {
    if (!window.confirm(`Remove ${h.name || h.email}? This person cannot open your shop any more.`)) return;
    setBusy(h.id);
    try {
      await api(`/api/seller/helpers/${encodeURIComponent(h.id)}/remove`, { method: 'POST' });
      setHelpers((list) => (list || []).filter((x) => x.id !== h.id));
      showToast('Removed.');
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };
  const copy = async (h: ShopHelper) => {
    const text = `${shopName} invites you to help with the shop. Open ${window.location.origin}/seller, sign in with ${h.email} and press "Accept". The invitation is open for ${HELPER_INVITE_DAYS} days.`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied. Send it to your helper, for example on WhatsApp.');
    } catch {
      window.prompt('Copy this text:', text);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <Panel className="lg:col-span-5" title="Invite a helper" subtitle="With their own login. Never share your password." icon={<UserPlus className="w-4 h-4" />} help={<HelpDot id="seller.tab.HELPERS" />}>
        <form onSubmit={invite} className="space-y-3.5">
          <div>
            <label htmlFor="helper-email" className={ui.fieldLabel}>
              E-mail address of your helper
            </label>
            <input id="helper-email" type="email" required maxLength={160} autoComplete="off" value={email} onChange={(e) => (setProblem(''), setEmail(e.target.value))} placeholder="name@example.com" className={ui.input} />
          </div>
          <fieldset>
            <legend className={ui.fieldLabel}>What this person may do</legend>
            <AreaBoxes name="new" value={areas} onChange={(v) => (setProblem(''), setAreas(v))} long />
          </fieldset>
          <p className="text-[11.5px] text-[#6B6963] leading-snug">Only you see earnings, payouts, cost prices, your profile, bundles, discount codes and messages with the store.</p>
          {problem && (
            <p role="alert" className="px-3 py-2 rounded-lg border bg-amber-50 border-amber-300 text-amber-950 text-[12px]">
              {problem}
            </p>
          )}
          <button type="submit" disabled={busy === 'new'} className={`${ui.primary} w-full`}>
            {busy === 'new' ? 'Saving...' : 'Invite'}
          </button>
        </form>
      </Panel>

      <div className="lg:col-span-7 space-y-4">
        <Panel title="Your helpers" subtitle={`Up to ${MAX_HELPERS} people.`} icon={<Users className="w-4 h-4" />} flush>
          {failed ? (
            <Empty icon="⚠️" title={failed} action={<button type="button" onClick={load} className={ui.secondary}>Try again</button>} />
          ) : !helpers ? (
            <Loading text="Loading your helpers..." />
          ) : !helpers.length ? (
            <Empty icon="🤝" title="No helpers yet" text="Invite somebody who packs orders or adds products for you." />
          ) : (
            <ul className="divide-y divide-[#EFEDE8]">
              {helpers.map((h) => {
                const state = STATES[h.state];
                return (
                  <li key={h.id} data-helper={h.email} className="px-4 sm:px-5 py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1 basis-56">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-bold text-[#141413] break-all">{h.name || h.email}</span>
                          <span className={`${ui.chip} ${chipTone[state.tone]}`}>{state.text}</span>
                        </div>
                        {h.name && <p className="mt-0.5 text-[12px] text-[#6B6963] break-all">{h.email}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        {h.state === 'INVITED' && (
                          <button type="button" onClick={() => copy(h)} className={ui.secondary}>
                            <Copy className="w-3.5 h-3.5" /> Copy text
                          </button>
                        )}
                        <button type="button" disabled={busy === h.id} onClick={() => remove(h)} className={ui.danger}>
                          Remove
                        </button>
                      </div>
                    </div>
                    {h.state !== 'ENDED' && <AreaBoxes name={h.id} value={h.areas} disabled={busy === h.id} onChange={(v) => change(h, v)} />}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {helpers && !failed && (helpers.length > 0 || steps.length > 0) && (
          <Panel title="What your helpers did" subtitle="The last 50 steps, newest first." icon={<ClipboardList className="w-4 h-4" />} flush>
            {!steps.length ? (
              <Empty icon="🗒️" title="Nothing yet" text="Every change a helper makes is written here." />
            ) : (
              <ul className="divide-y divide-[#EFEDE8] max-h-96 overflow-y-auto">
                {steps.map((s, i) => (
                  <li key={`${s.at}-${i}`} className="px-4 sm:px-5 py-2.5 text-[12.5px] flex flex-wrap justify-between gap-x-4 gap-y-0.5">
                    <span className="min-w-0 break-words">
                      <strong>{s.who}</strong>
                      {s.email && s.email !== s.who && <span className="text-[#6B6963] break-all"> ({s.email})</span>} · {s.what}
                    </span>
                    <span className="text-[#8A8780] whitespace-nowrap">{when(s.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
};

/** Shown to a signed-in person without an own shop who was invited to help one */
export const HelperInvites: React.FC<{ api: Api; invites: HelperInvite[]; onAnswered: () => void; showToast: (text: string) => void }> = ({ api, invites, onAnswered, showToast }) => {
  const [busy, setBusy] = useState('');
  const answer = async (inv: HelperInvite, accept: boolean) => {
    setBusy(inv.id);
    try {
      await api(`/api/seller/helper-invites/${encodeURIComponent(inv.id)}`, { method: 'POST', body: JSON.stringify({ accept }) });
      showToast(accept ? `You help ${inv.shopName} now.` : 'Invitation refused.');
      onAnswered();
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };
  if (!invites.length) return null;
  return (
    <div className="max-w-xl mx-auto px-4 pt-6 space-y-3">
      {invites.map((inv) => (
        <section key={inv.id} aria-label={`Invitation from ${inv.shopName}`} className={`${ui.card} p-5 space-y-3`}>
          <h2 className="text-[17px] font-bold tracking-tight">
            {inv.shopName} invites you to help with the shop <HelpDot id="seller.helper.invite" />
          </h2>
          <ul className="text-[13px] text-[#454441] space-y-1">
            {HELPER_AREAS.filter((a) => inv.areas.includes(a.id)).map((a) => (
              <li key={a.id}>
                <strong>{a.label}:</strong> {a.what}
              </li>
            ))}
          </ul>
          <p className="text-[12px] text-[#6B6963]">The owner of the shop sees every change you make. Accept only if you know this shop.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!busy} onClick={() => answer(inv, true)} className={ui.primary}>
              Accept
            </button>
            <button type="button" disabled={!!busy} onClick={() => answer(inv, false)} className={ui.secondary}>
              No, thank you
            </button>
          </div>
        </section>
      ))}
    </div>
  );
};
