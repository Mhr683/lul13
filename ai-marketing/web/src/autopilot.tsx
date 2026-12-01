import React, { useEffect, useState } from 'react';
import { Bot, Save, Zap } from 'lucide-react';
import { api, when, STATUS_STYLE } from './lib';
import { HelpDot } from './help';

type AP = { enabled: boolean; mode: 'AUTO' | 'APPROVAL'; accountIds: string[]; dailyVideo: boolean; videoHour: number; productPosts: number; productHours: number[]; instructions: string; repeatDays: number; youtubePerWeek: number; uploadPostMonthly: number };
const HOURS = Array.from({ length: 18 }, (_, i) => i + 6);
const hourLabel = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? 'am' : 'pm'}`;

export const AutopilotPage: React.FC<{ role: string }> = ({ role }) => {
  const [ap, setAp] = useState<AP | null>(null);
  const [saved, setSaved] = useState<AP | null>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const admin = role === 'OWNER' || role === 'ADMIN';
  const load = () =>
    Promise.all([api('/autopilot'), api('/accounts')]).then(
      ([a, b]) => {
        setAp(a.autopilot);
        setSaved(a.autopilot);
        setPosts(a.posts);
        setAccounts(b.accounts);
      },
      (e) => setMsg(e.message)
    );
  useEffect(() => {
    load();
    const t = setInterval(() => api('/autopilot').then((a) => setPosts(a.posts), () => {}), 15000);
    return () => clearInterval(t);
  }, []);
  if (!ap) return <p className="text-sm text-stone-500">{msg || 'Loading…'}</p>;
  const set = (p: Partial<AP>) => setAp({ ...ap, ...p });
  const changed = JSON.stringify(ap) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api('/autopilot', { method: 'PUT', body: ap });
      setAp(r.autopilot);
      setSaved(r.autopilot);
      setMsg(r.autopilot.enabled ? 'Saved. Autopilot is on: it checks every 5 minutes.' : 'Saved. Autopilot is off.');
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };
  const runNow = async () => {
    setBusy(true);
    try {
      await api('/autopilot/run', { body: {} });
      setMsg("Making today's posts now… they appear below in about a minute.");
      setTimeout(load, 20000);
      setTimeout(load, 60000);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl font-extrabold flex items-center gap-2">
            <Bot className="w-5 h-5" /> Autopilot <HelpDot id="autopilot" />
          </h1>
          <p className="text-sm text-stone-600 mt-0.5">Daily posts made by the AI: the store's daily video and product posts, on your chosen times.</p>
        </div>
        <span className={`pill ${saved?.enabled ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}>{saved?.enabled ? (saved.mode === 'AUTO' ? '● On · fully automatic' : '● On · after your approval') : '○ Off'}</span>
      </div>
      {msg && <div className="card p-3 mb-4 text-sm">{msg}</div>}

      <div className="grid lg:grid-cols-2 gap-5">
        <section className="card p-5 space-y-4">
          <label className="flex items-center justify-between gap-3">
            <span className="font-extrabold">Autopilot on</span>
            <input type="checkbox" className="w-5 h-5" disabled={!admin} checked={ap.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          </label>
          <div>
            <span className="label">How it posts</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['APPROVAL', 'After my approval', 'Drafts wait for your "Approve" (you get an e-mail).'],
                  ['AUTO', 'Fully automatic', 'Posts go out by themselves at their time.'],
                ] as const
              ).map(([k, t, d]) => (
                <button key={k} disabled={!admin} onClick={() => set({ mode: k })} className={`text-left rounded-xl border p-3 ${ap.mode === k ? 'border-[var(--brand)] bg-amber-50/60' : 'border-black/10'}`}>
                  <div className="text-sm font-bold">{t}</div>
                  <div className="text-xs text-stone-600">{d}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-sm col-span-2">
              <input type="checkbox" disabled={!admin} checked={ap.dailyVideo} onChange={(e) => set({ dailyVideo: e.target.checked })} /> Post the store's daily AI video
            </label>
            {ap.dailyVideo && (
              <label>
                <span className="label">Video time</span>
                <select className="input" disabled={!admin} value={ap.videoHour} onChange={(e) => set({ videoHour: Number(e.target.value) })}>
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span className="label">Product posts a day</span>
              <select className="input" disabled={!admin} value={ap.productPosts} onChange={(e) => set({ productPosts: Number(e.target.value) })}>
                {[0, 1, 2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            {Array.from({ length: ap.productPosts }, (_, i) => (
              <label key={i}>
                <span className="label">Post {i + 1} time</span>
                <select
                  className="input"
                  disabled={!admin}
                  value={ap.productHours[i]}
                  onChange={(e) => set({ productHours: ap.productHours.map((h, j) => (j === i ? Number(e.target.value) : h)) })}
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              <span className="label">Don't repeat a product for (days)</span>
              <input type="number" min={1} max={365} className="input" disabled={!admin} value={ap.repeatDays} onChange={(e) => set({ repeatDays: Number(e.target.value) })} />
            </label>
            <label>
              <span className="label">Daily video on YouTube (per week)</span>
              <select className="input" disabled={!admin} value={ap.youtubePerWeek ?? 2} onChange={(e) => set({ youtubePerWeek: Number(e.target.value) })}>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? 'Never' : n === 7 ? 'Every day' : `${n} a week`}
                  </option>
                ))}
              </select>
              <span className="text-xs text-stone-500">Upload-Post's free plan has 10 uploads a month: 2 a week fits.</span>
            </label>
            <label>
              <span className="label">Upload-Post uploads a month (your plan)</span>
              <input
                type="number"
                min={1}
                className="input"
                disabled={!admin}
                value={ap.uploadPostMonthly ?? 10}
                onChange={(e) => set({ uploadPostMonthly: Number(e.target.value) })}
              />
              <span className="text-xs text-stone-500">
                Free plan: 10. Shared by YouTube, Instagram and the other Upload-Post accounts; Autopilot keeps 1 for you and plans no more, so nothing fails. Facebook is not counted.
              </span>
            </label>
          </div>
        </section>

        <section className="card p-5 space-y-4">
          <div>
            <span className="label">Accounts (none chosen = all connected accounts)</span>
            {!accounts.length && (
              <p className="text-sm text-stone-500">
                No accounts. <a className="underline" href="#/accounts">Add accounts</a>
              </p>
            )}
            {accounts.map((a) => (
              <label key={a.id} className="flex items-center gap-2 py-1 text-sm">
                <input
                  type="checkbox"
                  disabled={!admin}
                  checked={ap.accountIds.includes(a.id)}
                  onChange={(e) => set({ accountIds: e.target.checked ? [...ap.accountIds, a.id] : ap.accountIds.filter((x) => x !== a.id) })}
                />
                <span className="flex-1">{a.name}</span>
                <span className={`pill ${a.mode === 'API' ? 'bg-emerald-50 text-emerald-800' : ''}`}>{a.mode === 'API' ? 'Auto' : 'Assisted'}</span>
              </label>
            ))}
          </div>
          <label className="block">
            <span className="label">Instructions for the AI on autopilot posts</span>
            <textarea className="input" rows={4} disabled={!admin} value={ap.instructions} onChange={(e) => set({ instructions: e.target.value })} placeholder="e.g. Roman Urdu, short and friendly, mention Cash on Delivery" />
          </label>
          {admin && (
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-dark" disabled={busy || !changed} onClick={save}>
                <Save className="w-4 h-4" /> Save
              </button>
              <button className="btn btn-brand" disabled={busy || changed} title={changed ? 'Save first' : ''} onClick={runNow}>
                <Zap className="w-4 h-4" /> Make today's posts now
              </button>
            </div>
          )}
        </section>
      </div>

      <h2 className="font-extrabold mt-8 mb-3">Made by Autopilot (last 3 days)</h2>
      {!posts.length && <p className="text-sm text-stone-500">Nothing yet.</p>}
      <div className="space-y-2">
        {posts.map((p) => (
          <a key={p.id} href={`#/posts/${p.id}`} className="card p-3 flex items-center gap-3 hover:border-black/25">
            {p.media[0] ? (
              p.media[0].kind === 'VIDEO' ? <video src={p.media[0].url} className="w-14 h-14 rounded object-cover bg-black" muted /> : <img src={p.media[0].url} alt="" className="w-14 h-14 rounded object-cover" />
            ) : (
              <div className="w-14 h-14 rounded bg-stone-100" />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate">{p.caption.split('\n')[0]}</div>
              <div className="text-xs text-stone-500">
                {p.title} · {when(p.scheduledAt || p.createdAt)}
              </div>
            </div>
            <span className={`pill ${STATUS_STYLE[p.status]}`}>{p.status === 'DRAFT' ? 'Needs approval' : p.status.toLowerCase()}</span>
          </a>
        ))}
      </div>
    </>
  );
};
