import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Sparkles, Upload, Send, Clock, Check, X, RefreshCw, ExternalLink, Copy, Download, Plus, Trash2, Wand2, ChevronLeft, ChevronRight } from 'lucide-react';
import { api, when, STATUS_STYLE, STATUS_LABEL } from './lib';
import { go, type Me } from './App';
import { HelpDot } from './help';

type WS = Me['workspaces'][number];
type Account = { id: string; platform: string; platformName: string; mode: 'API' | 'ASSISTED'; name: string; handle: string | null; status: string; statusDetail: string | null; checkedAt: string | null; viaUploadPost?: boolean };
type PlatformInfo = { name: string; api: 'READY' | 'PLANNED' | 'BLOCKED'; apiNote: string; home: string };
type MediaItem = { id: string; kind: 'IMAGE' | 'VIDEO'; url: string };
type Target = { id: string; accountName: string; platform: string; mode: string; status: string; error: string | null; url: string | null; publishedAt: string | null; likes: number | null; comments: number | null; shares: number | null; home: string };
type Post = { id: string; title: string | null; caption: string; link: string | null; status: string; scheduledAt: string | null; createdAt: string; aiGenerated: boolean; media: MediaItem[]; targets: Target[] };
type Product = { id: string; name: string; price: number; compareAtPrice: number | null; discountPercent: number; images: (string | null)[]; imageCount: number; videoUrl: string | null; url: string; postable: boolean; notPostableReason: string; category: string; shortDescription?: string; description?: string };

// ---------------------------------------------------------------- small parts
const Status: React.FC<{ s: string }> = ({ s }) => <span className={`pill ${STATUS_STYLE[s] || ''}`}>{STATUS_LABEL[s] || s.charAt(0) + s.slice(1).toLowerCase().replace('_', ' ')}</span>;
const Title: React.FC<{ t: string; sub?: string; right?: React.ReactNode; help?: string }> = ({ t, sub, right, help }) => (
  <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
    <div>
      <h1 className="text-xl font-extrabold flex items-center gap-2">
        {t} {help && <HelpDot id={help} />}
      </h1>
      {sub && <p className="text-sm text-stone-600 mt-0.5">{sub}</p>}
    </div>
    {right}
  </div>
);
const Err: React.FC<{ e: string }> = ({ e }) => (e ? <div className="card p-3 mb-4 text-sm text-rose-800 bg-rose-50 border-rose-200">{e}</div> : null);
function useLoad<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    if (!path) return;
    api<T>(path).then(setData, (e) => setError(e.message));
  }, [path]);
  useEffect(reload, [reload, ...deps]);
  return { data, error, reload, setError };
}
const ICON: Record<string, string> = { FACEBOOK: '📘', INSTAGRAM: '📸', YOUTUBE: '▶️', TIKTOK: '🎵', THREADS: '🧵', X: '✖️', PINTEREST: '📌', LINKEDIN: '💼', SNAPCHAT: '👻', WHATSAPP_CHANNEL: '💬' };

// ---------------------------------------------------------------- overview
export const Overview: React.FC<{ ws: WS }> = ({ ws }) => {
  const info = useLoad<any>('/ws');
  const posts = useLoad<{ posts: Post[] }>('/posts');
  const health = useLoad<any>('/health');
  const needs = (posts.data?.posts || []).filter((p) => (p.status === 'DRAFT' && p.scheduledAt) || p.targets.some((t) => t.status === 'NEEDS_USER' || t.status === 'FAILED'));
  const upcoming = (posts.data?.posts || []).filter((p) => p.status === 'SCHEDULED').slice(0, 6);
  const u = info.data?.usage;
  const l = info.data?.limits;
  return (
    <>
      <Title t={`Welcome to ${ws.brand.name}`} help="overview" sub="Create posts with AI, publish to many accounts at once, and see what works." right={<button className="btn btn-dark" onClick={() => go('compose')}><Plus className="w-4 h-4" /> Create post</button>} />
      <Err e={info.error || posts.error} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {[
          ['Posts this month', u ? `${u.posts} / ${l.max_posts_month}` : '…'],
          ['AI uses this month', u ? `${u.ai} / ${l.max_ai_month}` : '…'],
          ['Accounts', u ? `${u.accounts} / ${l.max_accounts}` : '…'],
          ['Automation worker', health.data ? (health.data.worker === 'RUNNING' ? '● Running' : '○ Stopped') : '…'],
        ].map(([k, v]) => (
          <div key={k} className="card p-4">
            <div className="text-xs font-bold text-stone-500">{k}</div>
            <div className={`text-xl font-extrabold mt-1 ${v === '○ Stopped' ? 'text-rose-700' : ''}`}>{v}</div>
          </div>
        ))}
      </div>
      {needs.length > 0 && (
        <div className="card p-4 mb-6 border-amber-300 bg-amber-50/50">
          <div className="font-extrabold mb-2">Needs you ({needs.length})</div>
          {needs.slice(0, 8).map((p) => (
            <a key={p.id} href={`#/posts/${p.id}`} className="flex items-center justify-between gap-3 py-2 border-t border-black/5 text-sm">
              <span className="truncate">{p.caption.split('\n')[0]}</span>
              <span className="shrink-0 text-xs text-amber-800 font-bold">
                {p.status === 'DRAFT' ? 'Approve' : p.targets.filter((t) => t.status === 'NEEDS_USER' || t.status === 'FAILED').map((t) => t.platform).join(', ')}
              </span>
            </a>
          ))}
        </div>
      )}
      <div className="card p-4">
        <div className="font-extrabold mb-2">Coming up</div>
        {!upcoming.length && <p className="text-sm text-stone-500">Nothing scheduled.</p>}
        {upcoming.map((p) => (
          <a key={p.id} href={`#/posts/${p.id}`} className="flex items-center justify-between gap-3 py-2 border-t border-black/5 text-sm">
            <span className="truncate">{p.caption.split('\n')[0]}</span>
            <span className="shrink-0 text-xs text-stone-500">{when(p.scheduledAt)} · {p.targets.length} accounts</span>
          </a>
        ))}
      </div>
    </>
  );
};

// ---------------------------------------------------------------- compose
export const Compose: React.FC<{ ws: WS; preset?: string }> = ({ ws, preset }) => {
  const acc = useLoad<{ accounts: Account[] }>('/accounts');
  const [productQ, setProductQ] = useState('');
  const [found, setFound] = useState<Product[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [instructions, setInstructions] = useState('');
  const [caption, setCaption] = useState('');
  const [link, setLink] = useState('');
  const [aiUsed, setAiUsed] = useState(false);
  const [when_, setWhen] = useState<'now' | 'later' | 'draft'>('later');
  const [at, setAt] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [imgPrompt, setImgPrompt] = useState('');

  useEffect(() => {
    if (!ws.storeLinked || productQ.trim().length < 2) return setFound([]);
    const t = setTimeout(() => api<{ products: Product[] }>(`/products?q=${encodeURIComponent(productQ)}`).then((r) => setFound(r.products), () => {}), 350);
    return () => clearTimeout(t);
  }, [productQ, ws.storeLinked]);
  // "Create post" from a product page
  useEffect(() => {
    if (preset && ws.storeLinked) api<{ product: Product }>(`/products/${encodeURIComponent(preset)}`).then((r) => addProduct(r.product), () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);
  useEffect(() => {
    if (acc.data && !chosen.length) setChosen(acc.data.accounts.filter((a) => a.status === 'CONNECTED').map((a) => a.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acc.data]);

  const run = async (k: string, f: () => Promise<void>) => {
    setBusy(k);
    setError('');
    try {
      await f();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };
  const addProduct = (p: Product) =>
    run('product', async () => {
      if (products.some((x) => x.id === p.id)) return;
      // all of the product's pictures, up to the 10 a post can carry (remove any with ×)
      const room = Math.max(1, 10 - media.length);
      const r = await api<{ media: MediaItem[]; product: Product }>(`/products/${encodeURIComponent(p.id)}/media`, { body: { images: Array.from({ length: Math.min(room, p.imageCount) }, (_, i) => i), video: false } });
      setProducts((l) => [...l, r.product]);
      setMedia((m) => [...m, ...r.media].slice(0, 10));
      if (!link) setLink(r.product.url);
      setProductQ('');
      setFound([]);
    });
  const upload = (files: FileList | null) =>
    run('upload', async () => {
      for (const f of Array.from(files || [])) {
        const r = await api<{ media: MediaItem }>('/media/upload', { raw: f });
        setMedia((m) => [...m, r.media].slice(0, 10));
      }
    });
  const platforms = useMemo(() => [...new Set((acc.data?.accounts || []).filter((a) => chosen.includes(a.id)).map((a) => a.platform))], [acc.data, chosen]);
  const writeAi = () =>
    run('ai', async () => {
      const r = await api<{ caption: string; hashtags: string[] }>('/ai/captions', { body: { productIds: products.map((p) => p.id), instructions, platforms } });
      setCaption(`${r.caption}${r.hashtags.length ? `\n\n${r.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}` : ''}`);
      setAiUsed(true);
    });
  const aiImage = () =>
    run('img', async () => {
      const r = await api<{ media: MediaItem }>('/media/ai-image', { body: { prompt: imgPrompt, productId: products[0]?.id } });
      setMedia((m) => [...m, r.media].slice(0, 10));
    });
  const save = () =>
    run('save', async () => {
      const r = await api<{ post: Post }>('/posts', {
        body: {
          caption,
          link: link || null,
          productIds: products.map((p) => p.id),
          mediaIds: media.map((m) => m.id),
          accountIds: chosen,
          ai: aiUsed,
          ...(when_ === 'now' ? { publish: 'now' } : when_ === 'later' ? { scheduleAt: new Date(at).toISOString() } : {}),
        },
      });
      go(`posts/${r.post.id}`);
    });
  const accounts = acc.data?.accounts || [];
  const assistedChosen = accounts.filter((a) => chosen.includes(a.id) && a.mode === 'ASSISTED');

  return (
    <>
      <Title t="Create post" help="compose" sub="Pick what to post, let the AI write it, choose accounts, publish now or later." />
      <Err e={error || acc.error} />
      <div className="grid lg:grid-cols-[1fr_340px] gap-5">
        <div className="space-y-5">
          {/* 1: content */}
          <section className="card p-5">
            <div className="font-extrabold mb-3">1 · What to post</div>
            {ws.storeLinked && (
              <div className="mb-4">
                <label className="label">Store products</label>
                <input className="input" placeholder="Search a product by name…" value={productQ} onChange={(e) => setProductQ(e.target.value)} />
                {found.length > 0 && (
                  <div className="border border-black/10 rounded-lg mt-1 max-h-64 overflow-y-auto bg-white">
                    {found.map((p) => (
                      <button key={p.id} disabled={!p.postable || busy === 'product'} title={p.notPostableReason} onClick={() => addProduct(p)} className="w-full flex items-center gap-3 p-2 text-left hover:bg-stone-50 disabled:opacity-50 border-b border-black/5">
                        {p.images[0] ? <img src={p.images[0]} alt="" className="w-10 h-10 rounded object-cover" /> : <div className="w-10 h-10 rounded bg-stone-100" />}
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-semibold truncate">{p.name}</span>
                          <span className="block text-xs text-stone-500">
                            Rs {p.price.toLocaleString()} {p.discountPercent ? `· ${p.discountPercent}% off` : ''} {!p.postable && `· ${p.notPostableReason}`}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {products.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {products.map((p) => (
                      <span key={p.id} className="pill bg-stone-50">
                        {p.name.slice(0, 40)}
                        <button className="ml-1" onClick={() => setProducts((l) => l.filter((x) => x.id !== p.id))}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            <label className="label">Pictures / video ({media.length}/10)</label>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {media.map((m) => (
                <div key={m.id} className="relative aspect-square rounded-lg overflow-hidden border border-black/10 bg-black">
                  {m.kind === 'VIDEO' ? <video src={m.url} className="w-full h-full object-cover" muted /> : <img src={m.url} alt="" className="w-full h-full object-cover" />}
                  <button className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white text-xs" onClick={() => setMedia((l) => l.filter((x) => x.id !== m.id))}>
                    ×
                  </button>
                </div>
              ))}
              <label className="aspect-square rounded-lg border-2 border-dashed border-black/15 flex flex-col items-center justify-center text-xs text-stone-500 cursor-pointer hover:bg-stone-50">
                <Upload className="w-5 h-5 mb-1" />
                {busy === 'upload' ? 'Uploading…' : 'Upload'}
                <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
              </label>
            </div>
            <div className="flex gap-2 mt-3">
              <input className="input" placeholder="AI picture: e.g. this bag on a marble table, soft daylight" value={imgPrompt} onChange={(e) => setImgPrompt(e.target.value)} />
              <button className="btn btn-soft" disabled={imgPrompt.trim().length < 5 || !!busy} onClick={aiImage}>
                <Wand2 className="w-4 h-4" /> {busy === 'img' ? 'Making…' : 'Make picture'}
              </button>
            </div>
          </section>

          {/* 2: words */}
          <section className="card p-5">
            <div className="font-extrabold mb-3">2 · Words</div>
            <label className="label">Instructions for the AI (optional)</label>
            <div className="flex gap-2 mb-3">
              <input className="input" placeholder="e.g. Roman Urdu, short, mention free delivery in Lahore" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
              <button className="btn btn-brand" disabled={!!busy} onClick={writeAi}>
                <Sparkles className="w-4 h-4" /> {busy === 'ai' ? 'Writing…' : 'Write with AI'}
              </button>
            </div>
            <label className="label">Post text</label>
            <textarea className="input" rows={9} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Write the post, or press “Write with AI”." />
            <label className="label mt-3">Link (optional)</label>
            <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
          </section>
        </div>

        {/* 3: where and when */}
        <aside className="space-y-5">
          <section className="card p-5">
            <div className="font-extrabold mb-3">3 · Accounts</div>
            {!accounts.length && (
              <p className="text-sm text-stone-500">
                No accounts yet. <a className="underline" href="#/accounts">Add accounts</a>
              </p>
            )}
            {accounts.map((a) => (
              <label key={a.id} className="flex items-center gap-2 py-1.5 text-sm">
                <input type="checkbox" checked={chosen.includes(a.id)} onChange={(e) => setChosen((l) => (e.target.checked ? [...l, a.id] : l.filter((x) => x !== a.id)))} />
                <span>{ICON[a.platform]}</span>
                <span className="flex-1 truncate">{a.name}</span>
                <span className={`pill ${a.mode === 'API' ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-50 text-stone-600'}`}>{a.mode === 'API' ? 'Auto' : 'Assisted'}</span>
              </label>
            ))}
            {assistedChosen.length > 0 && <p className="text-xs text-stone-500 mt-2">Assisted accounts: at publish time you get a notification with the ready post to put up yourself.</p>}
          </section>
          <section className="card p-5">
            <div className="font-extrabold mb-3">4 · When</div>
            {(['now', 'later', 'draft'] as const).map((k) => (
              <label key={k} className="flex items-center gap-2 py-1 text-sm">
                <input type="radio" checked={when_ === k} onChange={() => setWhen(k)} /> {k === 'now' ? 'Publish now' : k === 'later' ? 'Schedule' : 'Save as draft'}
              </label>
            ))}
            {when_ === 'later' && <input type="datetime-local" className="input mt-2" value={at} onChange={(e) => setAt(e.target.value)} />}
            <button className="btn btn-dark w-full mt-4" disabled={!caption.trim() || !chosen.length || !!busy} onClick={save}>
              {when_ === 'now' ? <Send className="w-4 h-4" /> : <Clock className="w-4 h-4" />} {busy === 'save' ? 'Saving…' : when_ === 'now' ? 'Publish now' : when_ === 'later' ? 'Schedule post' : 'Save draft'}
            </button>
          </section>
        </aside>
      </div>
    </>
  );
};

// ---------------------------------------------------------------- calendar
export const Calendar: React.FC = () => {
  const [base, setBase] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const from = new Date(base.getFullYear(), base.getMonth(), 1);
  const to = new Date(base.getFullYear(), base.getMonth() + 1, 1);
  const { data, error } = useLoad<{ posts: Post[] }>(`/posts?from=${from.toISOString()}&to=${to.toISOString()}`, [base]);
  const days: (Date | null)[] = [];
  for (let i = 0; i < (from.getDay() + 6) % 7; i++) days.push(null);
  for (let d = 1; d <= new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate(); d++) days.push(new Date(base.getFullYear(), base.getMonth(), d));
  const byDay = new Map<string, Post[]>();
  for (const p of data?.posts || []) {
    const k = new Date(p.scheduledAt || p.createdAt).toDateString();
    byDay.set(k, [...(byDay.get(k) || []), p]);
  }
  return (
    <>
      <Title
        t="Content calendar" help="calendar"
        right={
          <div className="flex items-center gap-2">
            <button className="btn btn-soft !px-2" onClick={() => setBase(new Date(base.getFullYear(), base.getMonth() - 1, 1))}>
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-sm w-32 text-center">{base.toLocaleString('en', { month: 'long', year: 'numeric' })}</span>
            <button className="btn btn-soft !px-2" onClick={() => setBase(new Date(base.getFullYear(), base.getMonth() + 1, 1))}>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        }
      />
      <Err e={error} />
      <div className="grid grid-cols-7 gap-1 text-xs">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="font-bold text-stone-500 px-1 pb-1">
            {d}
          </div>
        ))}
        {days.map((d, i) => (
          <div key={i} className={`min-h-24 rounded-lg p-1 ${d ? 'card' : ''} ${d && d.toDateString() === new Date().toDateString() ? '!border-[var(--brand)]' : ''}`}>
            {d && <div className="font-bold text-stone-500 mb-1">{d.getDate()}</div>}
            {d &&
              (byDay.get(d.toDateString()) || []).map((p) => (
                <a key={p.id} href={`#/posts/${p.id}`} className={`block truncate rounded px-1 py-0.5 mb-0.5 ${STATUS_STYLE[p.status]}`}>
                  {p.scheduledAt ? new Date(p.scheduledAt).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }) : ''} {p.caption.split('\n')[0]}
                </a>
              ))}
          </div>
        ))}
      </div>
    </>
  );
};

// ---------------------------------------------------------------- posts
export const Posts: React.FC = () => {
  const [status, setStatus] = useState('');
  const { data, error } = useLoad<{ posts: Post[] }>(`/posts${status ? `?status=${status}` : ''}`, [status]);
  return (
    <>
      <Title t="Posts" help="posts" right={<button className="btn btn-dark" onClick={() => go('compose')}><Plus className="w-4 h-4" /> Create post</button>} />
      <div className="flex flex-wrap gap-1.5 mb-4">
        {['', 'DRAFT', 'SCHEDULED', 'PUBLISHED', 'PARTIAL', 'FAILED', 'CANCELLED'].map((s) => (
          <button key={s} className={`btn ${status === s ? 'btn-dark' : 'btn-soft'} !py-1`} onClick={() => setStatus(s)}>
            {s ? s.charAt(0) + s.slice(1).toLowerCase() : 'All'}
          </button>
        ))}
      </div>
      <Err e={error} />
      <div className="space-y-2">
        {data && !data.posts.length && <p className="text-sm text-stone-500">No posts.</p>}
        {data?.posts.map((p) => (
          <a key={p.id} href={`#/posts/${p.id}`} className="card p-3 flex items-center gap-3 hover:border-black/25">
            {p.media[0] ? (
              p.media[0].kind === 'VIDEO' ? <video src={p.media[0].url} className="w-14 h-14 rounded object-cover bg-black" muted /> : <img src={p.media[0].url} alt="" className="w-14 h-14 rounded object-cover" />
            ) : (
              <div className="w-14 h-14 rounded bg-stone-100" />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate">{p.caption.split('\n')[0]}</div>
              <div className="text-xs text-stone-500">
                {when(p.scheduledAt || p.createdAt)} · {p.targets.map((t) => ICON[t.platform]).join(' ')}
              </div>
            </div>
            <Status s={p.status} />
          </a>
        ))}
      </div>
    </>
  );
};

export const PostDetail: React.FC<{ id: string }> = ({ id }) => {
  const { data, error, reload, setError } = useLoad<{ post: Post }>(`/posts/${id}`);
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState<string | null>(null);
  const p = data?.post;
  useEffect(() => {
    if (!p || !['SCHEDULED', 'PUBLISHING'].includes(p.status)) return;
    const t = setInterval(reload, 8000);
    return () => clearInterval(t);
  }, [p, reload]);
  const act = async (k: string, path: string, body: unknown = {}) => {
    setBusy(k);
    try {
      await api(path, { body });
      reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };
  if (!p) return <Err e={error} />;
  const copy = () => navigator.clipboard?.writeText(`${p.caption}${p.link && !p.caption.includes(p.link) ? `\n\n${p.link}` : ''}`);
  return (
    <>
      <a href="#/posts" className="text-sm text-stone-500">
        ← Posts
      </a>
      <Title t={p.caption.split('\n')[0].slice(0, 80)} help="post" sub={`${p.scheduledAt ? `Scheduled ${when(p.scheduledAt)}` : `Created ${when(p.createdAt)}`}${p.aiGenerated ? ' · written with AI' : ''}`} right={<Status s={p.status} />} />
      <Err e={error} />
      <div className="grid lg:grid-cols-[1fr_380px] gap-5">
        <div className="card p-5">
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-4">
            {p.media.map((m) => (
              <a key={m.id} href={m.url} target="_blank" rel="noreferrer" className="aspect-square rounded-lg overflow-hidden border border-black/10 bg-black">
                {m.kind === 'VIDEO' ? <video src={m.url} className="w-full h-full object-cover" controls /> : <img src={m.url} alt="" className="w-full h-full object-cover" />}
              </a>
            ))}
          </div>
          {edit !== null ? (
            <>
              <textarea className="input" rows={10} value={edit} onChange={(e) => setEdit(e.target.value)} />
              <div className="flex gap-2 mt-2">
                <button className="btn btn-dark" disabled={!!busy} onClick={() => api(`/posts/${p.id}`, { method: 'PATCH', body: { caption: edit } }).then(() => (setEdit(null), reload()), (e) => setError(e.message))}>
                  Save
                </button>
                <button className="btn btn-soft" onClick={() => setEdit(null)}>
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <div className="whitespace-pre-wrap text-sm bg-stone-50 rounded-lg p-3 border border-black/5">{p.caption}</div>
          )}
          {p.link && <div className="text-sm mt-2 truncate">🔗 {p.link}</div>}
          <div className="flex flex-wrap gap-2 mt-4">
            {p.status === 'DRAFT' && p.scheduledAt && edit === null && (
              <button className="btn btn-green" disabled={!!busy} onClick={() => act('approve', `/posts/${p.id}/approve`)}>
                <Check className="w-4 h-4" /> Approve{new Date(p.scheduledAt).getTime() > Date.now() ? ` (goes ${when(p.scheduledAt)})` : ' (goes now)'}
              </button>
            )}
            {['DRAFT', 'SCHEDULED'].includes(p.status) && edit === null && (
              <button className="btn btn-soft" onClick={() => setEdit(p.caption)}>
                Edit text
              </button>
            )}
            {['DRAFT', 'SCHEDULED', 'PARTIAL', 'FAILED'].includes(p.status) && (
              <button className="btn btn-dark" disabled={!!busy} onClick={() => act('now', `/posts/${p.id}/schedule`, { at: 'now' })}>
                <Send className="w-4 h-4" /> Publish now
              </button>
            )}
            {['DRAFT', 'SCHEDULED', 'PARTIAL', 'FAILED'].includes(p.status) && (
              <button className="btn btn-soft text-rose-700" disabled={!!busy} onClick={() => act('cancel', `/posts/${p.id}/cancel`)}>
                <X className="w-4 h-4" /> Cancel
              </button>
            )}
            <button className="btn btn-soft" onClick={copy}>
              <Copy className="w-4 h-4" /> Copy text
            </button>
          </div>
        </div>
        <div className="space-y-2">
          {p.targets.map((t) => (
            <div key={t.id} className="card p-4">
              <div className="flex items-center gap-2">
                <span>{ICON[t.platform]}</span>
                <span className="font-bold text-sm flex-1 truncate">{t.accountName}</span>
                <Status s={t.status} />
              </div>
              {t.error && <p className="text-xs text-rose-800 mt-2">{t.error}</p>}
              {t.status === 'PUBLISHED' && (
                <div className="text-xs text-stone-600 mt-2">
                  {when(t.publishedAt)}
                  {t.likes !== null && ` · ❤ ${t.likes} · 💬 ${t.comments ?? 0}${t.shares !== null ? ` · ↗ ${t.shares}` : ''}`}
                  {t.url && (
                    <a className="ml-2 underline inline-flex items-center gap-1" href={t.url} target="_blank" rel="noreferrer">
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
              {(t.status === 'NEEDS_USER' || t.status === 'FAILED') && (
                <div className="mt-3 space-y-2">
                  {t.mode === 'ASSISTED' && (
                    <div className="text-xs text-stone-600">
                      1) Download the media below · 2) <button className="underline" onClick={copy}>copy the text</button> · 3){' '}
                      <a className="underline" href={t.home} target="_blank" rel="noreferrer">
                        open {t.platform.toLowerCase()}
                      </a>{' '}
                      and post · 4) press “Posted”.
                      <div className="flex flex-wrap gap-2 mt-2">
                        {p.media.map((m, i) => (
                          <a key={m.id} className="btn btn-soft !py-1" href={m.url} download>
                            <Download className="w-3.5 h-3.5" /> {m.kind === 'VIDEO' ? 'Video' : `Picture ${i + 1}`}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button className="btn btn-green !py-1" disabled={!!busy} onClick={() => act('posted', `/targets/${t.id}/posted`, { url: prompt('Link of the post (optional):') || '' })}>
                      <Check className="w-4 h-4" /> Posted
                    </button>
                    {t.mode === 'API' && (
                      <button className="btn btn-soft !py-1" disabled={!!busy} onClick={() => act('retry', `/targets/${t.id}/retry`)}>
                        <RefreshCw className="w-4 h-4" /> Retry
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </>
  );
};

// ---------------------------------------------------------------- accounts
// Upload-Post: one service with the official TikTok / YouTube / Instagram / Threads / X / LinkedIn
// approvals. 1) save its API key  2) link the accounts on its page (each platform's own login)  3) Refresh
const UploadPostCard: React.FC<{ onChanged: () => void }> = ({ onChanged }) => {
  const { data, reload } = useLoad<{ connected: boolean; profile: string | null }>('/integrations/uploadpost');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const run = (k: string, f: () => Promise<void>) => async () => {
    setBusy(k);
    setErr('');
    setMsg('');
    try {
      await f();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="card p-4 mb-8 border-[#C5A059]/60">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-extrabold">🎵▶️📸 TikTok, YouTube, Instagram, Threads, X, LinkedIn: automatic (Upload-Post)</div>
          <p className="text-xs text-stone-600 mt-1 max-w-2xl">
            Upload-Post already has these platforms' official approvals. You link each account on its page with that platform's own login (no password comes here); then posts go out by themselves.
            TikTok needs a paid Upload-Post plan.
          </p>
        </div>
        {data?.connected && <span className="pill bg-emerald-50 text-emerald-800">Key saved</span>}
      </div>
      <ol className="mt-3 space-y-3 text-sm">
        <li>
          <div className="font-semibold">1 · Upload-Post API key</div>
          {data?.connected ? (
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-stone-600">
              Saved (encrypted). Profile: <code>{data.profile}</code>
              <button className="btn btn-soft !py-1 text-rose-700" disabled={!!busy} onClick={() => confirm('Remove the Upload-Post key? Its accounts stop posting by themselves.') && run('del', async () => { await api('/integrations/uploadpost', { method: 'DELETE' }); reload(); onChanged(); })()}>
                Remove key
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 mt-1">
              <input className="input max-w-sm" type="password" autoComplete="off" placeholder="Paste the API key" value={key} onChange={(e) => setKey(e.target.value.trim())} />
              <button className="btn btn-dark" disabled={!!busy || key.length < 20} onClick={run('key', async () => { await api('/integrations/uploadpost', { method: 'PUT', body: { apiKey: key } }); setKey(''); reload(); setMsg('Key saved. Now step 2.'); })}>
                {busy === 'key' ? 'Checking…' : 'Save key'}
              </button>
              <a className="btn btn-soft" href="https://app.upload-post.com/" target="_blank" rel="noreferrer">
                Open Upload-Post <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </li>
        <li className={data?.connected ? '' : 'opacity-50 pointer-events-none'}>
          <div className="font-semibold">2 · Link your accounts there</div>
          <button
            className="btn btn-dark mt-1"
            disabled={!!busy}
            onClick={run('connect', async () => {
              const r = await api<{ url: string }>('/integrations/uploadpost/connect', { body: {} });
              if (r.url) window.open(r.url, '_blank', 'noopener');
              setMsg('Upload-Post opened in a new tab: connect TikTok, YouTube… with their own login, then come back and press Refresh.');
            })}
          >
            {busy === 'connect' ? 'Opening…' : 'Connect accounts'} <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </li>
        <li className={data?.connected ? '' : 'opacity-50 pointer-events-none'}>
          <div className="font-semibold">3 · Bring them into this app</div>
          <button
            className="btn btn-soft mt-1"
            disabled={!!busy}
            onClick={run('sync', async () => {
              const r = await api<{ accounts: string[] }>('/integrations/uploadpost/sync', { body: {} });
              setMsg(r.accounts.length ? `Automatic now: ${r.accounts.join(', ')}` : 'No account is linked on Upload-Post yet (step 2).');
              onChanged();
            })}
          >
            <RefreshCw className="w-4 h-4" /> {busy === 'sync' ? 'Refreshing…' : 'Refresh'}
          </button>
        </li>
      </ol>
      {msg && <p className="text-xs text-emerald-800 mt-3">{msg}</p>}
      {err && <p className="text-xs text-rose-700 mt-3">{err}</p>}
    </div>
  );
};

export const Accounts: React.FC<{ role: string }> = ({ role }) => {
  const { data, error, reload, setError } = useLoad<{ accounts: Account[]; platforms: Record<string, PlatformInfo> }>('/accounts');
  const [adding, setAdding] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', handle: '', pageId: '', token: '', igId: '' });
  const [busy, setBusy] = useState(false);
  const canEdit = role === 'OWNER' || role === 'ADMIN';
  // back from Pinterest's login page: say how it went, once
  useEffect(() => {
    const m = window.location.hash.match(/[?&]pinterest=([^&]*)/);
    if (!m) return;
    const msg = decodeURIComponent(m[1]);
    window.history.replaceState(null, '', '/#/accounts');
    alert(msg.startsWith('ok:') ? `Pinterest @${msg.slice(3)} connected. Pins go to the board with your shop's name.` : msg);
    reload();
  }, []);
  const submit = async () => {
    setBusy(true);
    try {
      if (adding === 'META') {
        const r = await api<{ page: string; instagram: string | null }>('/accounts/meta', { body: { pageId: form.pageId, token: form.token } });
        alert(`Connected: ${r.page}${r.instagram ? ` and Instagram @${r.instagram}` : ' (no Instagram linked to this Page)'}`);
      } else if (adding === 'IG') {
        const r = await api<{ username: string; viaUploadPost: boolean }>('/accounts/instagram', { body: { token: form.token, igId: form.igId } });
        alert(`Instagram @${r.username} connected directly.${r.viaUploadPost ? ' Autopilot now uses this one instead of the Upload-Post Instagram, so your Upload-Post uploads stay for YouTube.' : ''}`);
      } else if (adding === 'PIN') {
        const r = await api<{ url: string }>('/accounts/pinterest/start', { body: { appId: form.pageId, appSecret: form.token } });
        window.location.href = r.url; // Pinterest's own login page; it comes back to this page
        return;
      } else if (adding === 'TH') {
        const r = await api<{ username: string }>('/accounts/threads', { body: { token: form.token } });
        alert(`Threads @${r.username} connected directly. Add it in Autopilot → accounts if you choose accounts there.`);
      } else await api('/accounts/assisted', { body: { platform: adding, name: form.name, handle: form.handle } });
      setAdding(null);
      setForm({ name: '', handle: '', pageId: '', token: '', igId: '' });
      reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const P = data?.platforms || {};
  return (
    <>
      <Title t="Social accounts" help="accounts" sub="Automatic (official API) accounts publish by themselves. Assisted accounts get a ready post and a reminder; you post it and press “Posted”." />
      <Err e={error} />
      <div className="space-y-2 mb-8">
        {data && !data.accounts.length && <p className="text-sm text-stone-500">No accounts yet.</p>}
        {data?.accounts.map((a) => (
          <div key={a.id} className="card p-3 flex flex-wrap items-center gap-3">
            <span className="text-xl">{ICON[a.platform]}</span>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-sm">{a.name}</div>
              <div className="text-xs text-stone-500">
                {a.platformName} · {a.mode === 'API' ? (a.viaUploadPost ? 'Automatic (Upload-Post)' : 'Automatic (official API)') : 'Assisted'}
                {a.checkedAt && ` · checked ${when(a.checkedAt)}`}
                {a.statusDetail && <span className="text-amber-800"> · {a.statusDetail}</span>}
              </div>
            </div>
            <Status s={a.status} />
            {canEdit && a.mode === 'API' && (
              <button className="btn btn-soft !py-1" onClick={() => api(`/accounts/${a.id}/check`, { body: {} }).then(() => setTimeout(reload, 4000))}>
                Check
              </button>
            )}
            {canEdit && (
              <button className="btn btn-soft !py-1 !px-2 text-rose-700" title="Remove" onClick={() => confirm(`Remove ${a.name} from this app? (Nothing is deleted on ${a.platformName}.)`) && api(`/accounts/${a.id}`, { method: 'DELETE' }).then(reload)}>
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
      </div>
      {canEdit && <UploadPostCard onChanged={reload} />}
      {canEdit && (
        <>
          <h2 className="font-extrabold mb-3">Add an account</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="card p-4">
              <div className="font-bold">📘📸 Facebook Page + Instagram</div>
              <p className="text-xs text-stone-600 mt-1 mb-3">Official Graph API. The Instagram account must be Business and linked to the Page.</p>
              <button className="btn btn-dark" onClick={() => setAdding('META')}>
                Connect
              </button>
            </div>
            <div className="card p-4">
              <div className="font-bold">📸 Instagram (direct)</div>
              <p className="text-xs text-stone-600 mt-1 mb-3">Official Instagram API with Instagram Login. Free, no monthly limit, no Facebook Page needed. The account must be Professional (Business or Creator).</p>
              <button className="btn btn-dark" onClick={() => setAdding('IG')}>
                Connect
              </button>
            </div>
            <div className="card p-4">
              <div className="font-bold">🧵 Threads (direct)</div>
              <p className="text-xs text-stone-600 mt-1 mb-3">Official Threads API. Free, no monthly limit. Uses the Threads profile of your Instagram account.</p>
              <button className="btn btn-dark" onClick={() => setAdding('TH')}>
                Connect
              </button>
            </div>
            <div className="card p-4">
              <div className="font-bold">📌 Pinterest (direct)</div>
              <p className="text-xs text-stone-600 mt-1 mb-3">Official Pinterest API. Free, no monthly limit. Each product becomes a Pin that links to the store. Needs your own Pinterest app.</p>
              <button className="btn btn-dark" onClick={() => setAdding('PIN')}>
                Connect
              </button>
            </div>
            {Object.entries(P)
              .filter(([k]) => k !== 'FACEBOOK' && k !== 'INSTAGRAM')
              .map(([k, v]) => (
                <div key={k} className="card p-4">
                  <div className="font-bold">
                    {ICON[k]} {v.name}
                  </div>
                  <p className="text-xs text-stone-600 mt-1 mb-3">{v.apiNote}</p>
                  <div className="flex gap-2">
                    <button className="btn btn-soft" onClick={() => setAdding(k)}>
                      Add (assisted)
                    </button>
                    <a className="btn btn-soft" href={v.home} target="_blank" rel="noreferrer">
                      Open / log in <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
          </div>
        </>
      )}
      {adding && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50" onClick={() => setAdding(null)}>
          <div className="card p-5 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="font-extrabold mb-3">{adding === 'META' ? 'Connect Facebook Page' : adding === 'IG' ? 'Connect Instagram (direct)' : adding === 'TH' ? 'Connect Threads (direct)' : adding === 'PIN' ? 'Connect Pinterest (direct)' : `Add ${P[adding]?.name}`}</div>
            {adding === 'PIN' ? (
              <>
                <ol className="text-xs text-stone-600 list-decimal pl-4 space-y-1 mb-3">
                  <li>Log in to Pinterest with a <b>Business</b> account.</li>
                  <li>
                    <a className="underline" href="https://developers.pinterest.com/apps/" target="_blank" rel="noreferrer">
                      developers.pinterest.com → My apps
                    </a>{' '}
                    → your app. Under <b>Redirect URIs</b> add: <code className="break-all bg-stone-100 px-1">{`${window.location.origin}/api/oauth/pinterest/callback`}</code>
                  </li>
                  <li>Copy the <b>App ID</b> and the <b>App secret key</b> into the boxes below, then Continue: Pinterest opens, you log in and allow.</li>
                </ol>
                <label className="label">App ID</label>
                <input className="input mb-3" inputMode="numeric" value={form.pageId} onChange={(e) => setForm({ ...form, pageId: e.target.value.replace(/\D/g, '') })} />
                <label className="label">App secret key</label>
                <input className="input mb-2" type="password" autoComplete="off" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value.trim() })} />
                <p className="text-xs text-stone-500 mb-3">Stored encrypted. Pins go to a board with your shop's name (made if missing). Posting in public needs Pinterest's Standard access for the app.</p>
              </>
            ) : adding === 'TH' ? (
              <>
                <ol className="text-xs text-stone-600 list-decimal pl-4 space-y-1 mb-3">
                  <li>Open the Threads app with your Instagram account once, so the Threads profile exists.</li>
                  <li>
                    <a className="underline" href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">
                      Meta for Developers
                    </a>{' '}
                    → your app → <b>Use cases</b> → <b>Access the Threads API</b> → <b>Settings</b>: add your Threads profile as <b>Threads Tester</b>, then accept it on threads.net → Settings → Account → Website permissions → Invites.
                  </li>
                  <li>
                    Back in Settings → <b>User Token Generator</b> → <b>Generate access token</b>, log in there yourself and allow, then copy the token.
                  </li>
                </ol>
                <label className="label">Threads access token</label>
                <input className="input mb-2" type="password" autoComplete="off" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value.trim() })} />
                <p className="text-xs text-stone-500 mb-3">Stored encrypted and renewed by itself every week. Never your password.</p>
              </>
            ) : adding === 'IG' ? (
              <>
                <ol className="text-xs text-stone-600 list-decimal pl-4 space-y-1 mb-3">
                  <li>Instagram app → Settings → Account type: switch to <b>Professional</b>.</li>
                  <li>
                    <a className="underline" href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">
                      Meta for Developers
                    </a>{' '}
                    → your app → <b>Use cases</b> → <b>Instagram API</b> → <b>API setup</b> (Unified login or Instagram login).
                  </li>
                  <li>
                    <b>Add account</b> (the Instagram account needs the Instagram Tester role, accepted in Instagram), log in there yourself and allow, then <b>Generate token</b> and copy it.
                  </li>
                </ol>
                <label className="label">Instagram access token</label>
                <input className="input mb-3" type="password" autoComplete="off" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value.trim() })} />
                <label className="label">Instagram account ID (the number under the username there; needed for Unified login)</label>
                <input className="input mb-2" inputMode="numeric" value={form.igId} onChange={(e) => setForm({ ...form, igId: e.target.value.replace(/\D/g, '') })} />
                <p className="text-xs text-stone-500 mb-3">Stored encrypted and renewed by itself every week. Never your Instagram password.</p>
              </>
            ) : adding === 'META' ? (
              <>
                <label className="label">Page ID</label>
                <input className="input mb-3" value={form.pageId} onChange={(e) => setForm({ ...form, pageId: e.target.value.trim() })} />
                <label className="label">Page or system-user access token</label>
                <input className="input mb-2" type="password" autoComplete="off" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value.trim() })} />
                <p className="text-xs text-stone-500 mb-3">Stored encrypted. Never your Facebook password. (Facebook Login button comes when a Meta app is set up.)</p>
              </>
            ) : (
              <>
                <label className="label">Name shown here</label>
                <input className="input mb-3" placeholder={P[adding]?.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <label className="label">Username / handle (optional)</label>
                <input className="input mb-2" value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} />
                <p className="text-xs text-stone-500 mb-3">No password is asked or kept. You log in on {P[adding]?.name} yourself.</p>
              </>
            )}
            <div className="flex gap-2">
              <button className="btn btn-dark" disabled={busy} onClick={submit}>
                {busy ? 'Saving…' : 'Save'}
              </button>
              <button className="btn btn-soft" onClick={() => setAdding(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

// ---------------------------------------------------------------- products
// one product opened from the list: all pictures, video, price, description, store link
const ProductView: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { data, error } = useLoad<{ product: Product }>(`/products/${encodeURIComponent(id)}`, [id]);
  const [big, setBig] = useState(0);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);
  const p = data?.product;
  const text = (p?.description || p?.shortDescription || '').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim();
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start sm:items-center justify-center p-3 overflow-y-auto" onClick={onClose}>
      <div className="card bg-white w-full max-w-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-5 relative" onClick={(e) => e.stopPropagation()}>
        <button className="absolute top-3 right-3 w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-lg leading-none" aria-label="Close" onClick={onClose}>
          ×
        </button>
        <Err e={error} />
        {!p && !error && <p className="text-sm text-stone-500">Loading…</p>}
        {p && (
          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <div className="aspect-square rounded-xl overflow-hidden bg-stone-100 border border-black/10">
                {p.images[big] ? <img src={p.images[big]!} alt="" className="w-full h-full object-contain bg-white" /> : <div className="w-full h-full flex items-center justify-center text-xs text-stone-500">Picture {big + 1} (store ke andar)</div>}
              </div>
              {p.imageCount > 1 && (
                <div className="grid grid-cols-5 gap-1.5 mt-2">
                  {Array.from({ length: p.imageCount }, (_, i) => (
                    <button key={i} onClick={() => setBig(i)} className={`aspect-square rounded-lg overflow-hidden border-2 bg-stone-100 ${i === big ? 'border-[#141413]' : 'border-transparent'}`}>
                      {p.images[i] ? <img src={p.images[i]!} alt="" className="w-full h-full object-cover" loading="lazy" /> : <span className="text-[10px] text-stone-500">{i + 1}</span>}
                    </button>
                  ))}
                </div>
              )}
              {p.videoUrl && <video src={p.videoUrl} controls className="w-full rounded-xl mt-2 bg-black" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold pr-8">{p.name}</h2>
              {p.category && <div className="text-xs text-stone-500 mt-0.5">{p.category}</div>}
              <div className="mt-2 flex items-baseline gap-2 flex-wrap">
                <span className="text-xl font-black">Rs {p.price.toLocaleString()}</span>
                {p.compareAtPrice ? <span className="text-sm text-stone-400 line-through">Rs {p.compareAtPrice.toLocaleString()}</span> : null}
                {p.discountPercent ? <span className="pill bg-emerald-50 text-emerald-800">−{p.discountPercent}%</span> : null}
              </div>
              <div className="text-xs text-stone-600 mt-1">
                {p.imageCount} pictures{p.videoUrl ? ' · video' : ''}
              </div>
              {!p.postable && <div className="text-xs text-rose-700 mt-2">{p.notPostableReason}</div>}
              <div className="flex flex-wrap gap-2 mt-4">
                <button className="btn btn-dark" disabled={!p.postable} onClick={() => go(`compose/${encodeURIComponent(p.id)}`)}>
                  Create post
                </button>
                <a className="btn btn-soft" href={p.url} target="_blank" rel="noreferrer">
                  Store par dekhein ↗
                </a>
              </div>
              {text && <p className="text-sm text-stone-700 mt-4 whitespace-pre-line max-h-72 overflow-y-auto">{text}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const Products: React.FC = () => {
  const [open, setOpen] = useState('');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [postable, setPostable] = useState(true);
  const { data, error } = useLoad<{ total: number; products: Product[] }>(`/products?q=${encodeURIComponent(q)}&offset=${offset}${postable ? '&postable=1' : ''}`, [q, offset, postable]);
  return (
    <>
      <Title t="Store products" help="products" sub="Read from the store (names, pictures, videos, prices, discounts, links). Pick one to make a post." />
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <input className="input max-w-sm" placeholder="Search…" value={q} onChange={(e) => (setQ(e.target.value), setOffset(0))} />
        <label className="text-sm flex items-center gap-2">
          <input type="checkbox" checked={postable} onChange={(e) => (setPostable(e.target.checked), setOffset(0))} /> Only products that may be advertised
        </label>
      </div>
      <Err e={error} />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {data?.products.map((p) => (
          <div key={p.id} className="card overflow-hidden flex flex-col">
            <button className="text-left" onClick={() => setOpen(p.id)} title="Open product">
              {p.images[0] ? <img src={p.images[0]} alt="" className="aspect-square object-cover w-full" loading="lazy" /> : <div className="aspect-square bg-stone-100" />}
            </button>
            <div className="p-3 flex-1 flex flex-col">
              <button className="text-left text-sm font-semibold line-clamp-2 hover:underline" onClick={() => setOpen(p.id)}>
                {p.name}
              </button>
              <div className="text-xs text-stone-600 mt-1">
                Rs {p.price.toLocaleString()} {p.discountPercent ? <span className="text-emerald-700 font-bold">−{p.discountPercent}%</span> : null} · {p.imageCount} pics{p.videoUrl ? ' · video' : ''}
              </div>
              {!p.postable && <div className="text-xs text-rose-700 mt-1">{p.notPostableReason}</div>}
              <button className="btn btn-dark mt-auto !mt-3" disabled={!p.postable} onClick={() => go(`compose/${encodeURIComponent(p.id)}`)}>
                Create post
              </button>
            </div>
          </div>
        ))}
      </div>
      {data && data.total > 24 && (
        <div className="flex gap-2 mt-4 items-center text-sm">
          <button className="btn btn-soft" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 24))}>
            Previous
          </button>
          <span>
            {offset + 1}–{Math.min(offset + 24, data.total)} of {data.total}
          </span>
          <button className="btn btn-soft" disabled={offset + 24 >= data.total} onClick={() => setOffset(offset + 24)}>
            Next
          </button>
        </div>
      )}
      {open && <ProductView id={open} onClose={() => setOpen('')} />}
    </>
  );
};

// ---------------------------------------------------------------- media
export const MediaLibrary: React.FC<{ ws: WS }> = () => {
  const { data, error } = useLoad<{ media: (MediaItem & { source: string })[] }>('/media');
  return (
    <>
      <Title t="Media library" help="media" sub="Uploads, store pictures and AI pictures used in posts." />
      <Err e={error} />
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-6 gap-2">
        {data?.media.map((m) => (
          <a key={m.id} href={m.url} target="_blank" rel="noreferrer" className="relative aspect-square rounded-lg overflow-hidden border border-black/10 bg-black">
            {m.kind === 'VIDEO' ? <video src={m.url} className="w-full h-full object-cover" muted /> : <img src={m.url} alt="" className="w-full h-full object-cover" loading="lazy" />}
            <span className="absolute bottom-1 left-1 pill bg-white/90">{m.source.toLowerCase()}</span>
          </a>
        ))}
      </div>
      {data && !data.media.length && <p className="text-sm text-stone-500">Nothing yet.</p>}
    </>
  );
};

// ---------------------------------------------------------------- analytics
export const Analytics: React.FC = () => {
  const [days, setDays] = useState(30);
  const { data, error } = useLoad<any>(`/analytics?days=${days}`, [days]);
  const max = Math.max(1, ...(data?.byDay || []).map((d: any) => d.n));
  return (
    <>
      <Title
        t="Analytics" help="analytics"
        sub="Likes, comments and shares come from the official APIs (refreshed 1 hour and 1 day after posting). Assisted posts count as posted only."
        right={
          <select className="input w-36" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[7, 30, 90].map((d) => (
              <option key={d} value={d}>
                Last {d} days
              </option>
            ))}
          </select>
        }
      />
      <Err e={error} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {(data?.byPlatform || []).map((p: any) => (
          <div key={p.platform} className="card p-4">
            <div className="text-sm font-bold">
              {ICON[p.platform]} {p.platform}
            </div>
            <div className="text-2xl font-extrabold mt-1">{p.posts} posts</div>
            <div className="text-xs text-stone-600">
              ❤ {p.likes} · 💬 {p.comments} · ↗ {p.shares}
            </div>
          </div>
        ))}
        {data && !data.byPlatform.length && <p className="text-sm text-stone-500">No published posts in this period.</p>}
      </div>
      {data?.byDay?.length > 0 && (
        <div className="card p-4 mb-6">
          <div className="font-bold text-sm mb-3">Posts per day</div>
          <div className="flex items-end gap-1 h-32">
            {data.byDay.map((d: any) => (
              <div key={d.day} title={`${d.day}: ${d.n}`} className="flex-1 bg-[var(--brand)] rounded-t" style={{ height: `${(d.n / max) * 100}%` }} />
            ))}
          </div>
        </div>
      )}
      <div className="card p-4">
        <div className="font-bold text-sm mb-2">Best posts</div>
        {(data?.top || []).map((t: any, i: number) => (
          <div key={i} className="flex items-center gap-3 py-2 border-t border-black/5 text-sm">
            <span>{ICON[t.platform]}</span>
            <a href={`#/posts/${t.id}`} className="flex-1 truncate">
              {t.caption.split('\n')[0]}
            </a>
            <span className="text-xs text-stone-600">
              ❤ {t.likes ?? 0} · 💬 {t.comments ?? 0}
            </span>
          </div>
        ))}
      </div>
    </>
  );
};

// ---------------------------------------------------------------- automation, activity, notifications
export const Jobs: React.FC = () => {
  const { data, error, reload } = useLoad<any>('/jobs');
  return (
    <>
      <Title t="Automation" help="jobs" sub="Background jobs run on the server even when this page is closed. Paused jobs wait for you." right={<button className="btn btn-soft" onClick={reload}><RefreshCw className="w-4 h-4" /> Refresh</button>} />
      <Err e={error} />
      <div className="flex flex-wrap gap-2 mb-4">
        {(data?.counts || []).map((c: any) => (
          <span key={c.status} className={`pill ${STATUS_STYLE[c.status]}`}>
            {c.status}: {c.n}
          </span>
        ))}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-stone-500">
              {['Job', 'Status', 'Runs at', 'Tries', 'Last error'].map((h) => (
                <th key={h} className="p-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data?.jobs || []).map((j: any) => (
              <tr key={j.id} className="border-t border-black/5">
                <td className="p-3 font-mono text-xs">{j.type}</td>
                <td className="p-3">
                  <Status s={j.status} />
                </td>
                <td className="p-3 text-xs">{when(j.runAt)}</td>
                <td className="p-3 text-xs">
                  {j.attempts}/{j.maxAttempts}
                </td>
                <td className="p-3 text-xs text-rose-800 max-w-md truncate" title={j.error || ''}>
                  {j.error}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};

export const Activity: React.FC = () => {
  const { data, error } = useLoad<any>('/activity');
  return (
    <>
      <Title t="Activity log" help="activity" sub="Everything people and the worker did in this workspace." />
      <Err e={error} />
      <div className="card divide-y divide-black/5">
        {(data?.activity || []).map((a: any) => (
          <div key={a.id} className="p-3 text-sm flex flex-wrap gap-x-3">
            <span className="text-xs text-stone-500 w-32 shrink-0">{when(a.at)}</span>
            <span className="font-semibold">{a.actor}</span>
            <span className="font-mono text-xs bg-stone-100 rounded px-1.5 py-0.5">{a.action}</span>
            {a.detail && <span className="text-xs text-stone-600 truncate max-w-full">{a.detail}</span>}
          </div>
        ))}
      </div>
    </>
  );
};

export const Notifications: React.FC<{ onRead: () => void }> = ({ onRead }) => {
  const { data, error } = useLoad<any>('/notifications');
  const marked = React.useRef(false);
  useEffect(() => {
    if (data?.unread && !marked.current) {
      marked.current = true;
      api('/notifications/read', { body: {} }).then(onRead, () => {});
    }
  }, [data, onRead]);
  const color: Record<string, string> = { ACTION: 'border-l-amber-500', ERROR: 'border-l-rose-600', SUCCESS: 'border-l-emerald-600', INFO: 'border-l-stone-400' };
  return (
    <>
      <Title t="Notifications" help="notifications" />
      <Err e={error} />
      <div className="space-y-2">
        {data && !data.notifications.length && <p className="text-sm text-stone-500">No notifications.</p>}
        {data?.notifications.map((n: any) => (
          <a key={n.id} href={n.link ? n.link.replace(/^\/?/, '') : '#'} className={`card p-3 block border-l-4 ${color[n.level]} ${n.readAt ? '' : 'bg-amber-50/30'}`}>
            <div className="text-sm font-bold">{n.title}</div>
            {n.body && <div className="text-xs text-stone-600 mt-0.5">{n.body}</div>}
            <div className="text-[11px] text-stone-400 mt-1">{when(n.createdAt)}</div>
          </a>
        ))}
      </div>
    </>
  );
};

// ---------------------------------------------------------------- settings & team
export const Settings: React.FC<{ role: string; me: Me }> = ({ role }) => {
  const ws = useLoad<any>('/ws');
  const team = useLoad<any>('/members');
  const [rules, setRules] = useState<string | null>(null);
  const [invite, setInvite] = useState({ email: '', role: 'EDITOR' });
  const [msg, setMsg] = useState('');
  const admin = role === 'OWNER' || role === 'ADMIN';
  const w = ws.data?.workspace;
  const [brand, setBrand] = useState<{ name: string; logo: string; color: string } | null>(null);
  useEffect(() => {
    if (w) setBrand({ name: w.brand.name || '', logo: w.brand.logo || '', color: w.brand.color || '#C5A059' });
  }, [w]);
  const save = (body: unknown, ok: string) => api('/ws', { method: 'PATCH', body }).then(() => (setMsg(ok), ws.reload()), (e) => setMsg(e.message));
  return (
    <>
      <Title t="Settings & team" help="settings" />
      {msg && <div className="card p-3 mb-4 text-sm">{msg}</div>}
      <Err e={ws.error || team.error} />
      {w && (
        <div className="grid lg:grid-cols-2 gap-5">
          <section className="card p-5">
            <div className="font-extrabold mb-1">AI standing instructions</div>
            <p className="text-xs text-stone-600 mb-3">Followed in every text the AI writes (language, tone, words to avoid, phone number…).</p>
            <textarea className="input" rows={6} disabled={!admin} value={rules ?? w.standingRules} onChange={(e) => setRules(e.target.value)} />
            {admin && (
              <button className="btn btn-dark mt-2" disabled={rules === null} onClick={() => save({ standingRules: rules }, 'Instructions saved.')}>
                Save
              </button>
            )}
          </section>
          <section className="card p-5">
            <div className="font-extrabold mb-1">Plan & usage ({ws.data.usage.month})</div>
            <div className="text-sm space-y-1 mt-2">
              <div>
                Plan: <b>{w.plan}</b>
              </div>
              <div>
                Posts: {ws.data.usage.posts} / {ws.data.limits.max_posts_month}
              </div>
              <div>
                AI uses: {ws.data.usage.ai} / {ws.data.limits.max_ai_month}
              </div>
              <div>
                Accounts: {ws.data.usage.accounts} / {ws.data.limits.max_accounts}
              </div>
              <div>
                People: {ws.data.usage.users} / {ws.data.limits.max_users}
              </div>
            </div>
            <p className="text-xs text-stone-500 mt-3">Online payment for plans is not connected yet (pending).</p>
          </section>
          <section className="card p-5">
            <div className="font-extrabold mb-3">Team</div>
            {team.data?.members.map((m: any) => (
              <div key={m.id} className="flex items-center gap-2 py-1.5 text-sm border-t border-black/5">
                <span className="flex-1 truncate">{m.email}</span>
                <span className="pill">{m.role}</span>
                {role === 'OWNER' && m.role !== 'OWNER' && (
                  <button className="text-rose-700" title="Remove" onClick={() => confirm(`Remove ${m.email}?`) && api(`/members/${m.id}`, { method: 'DELETE' }).then(team.reload)}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            {team.data?.invites.map((i: any) => (
              <div key={i.id} className="flex items-center gap-2 py-1.5 text-sm border-t border-black/5 text-stone-500">
                <span className="flex-1 truncate">{i.email}</span>
                <span className="pill">invited · {i.role}</span>
              </div>
            ))}
            {admin && (
              <div className="flex gap-2 mt-3">
                <input className="input" placeholder="e-mail" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
                <select className="input w-28" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })}>
                  {['ADMIN', 'EDITOR', 'VIEWER'].map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
                <button className="btn btn-dark" onClick={() => api('/members/invite', { body: invite }).then(() => (setInvite({ email: '', role: 'EDITOR' }), team.reload(), setMsg('Invited: they get access when they sign in with that e-mail.')), (e) => setMsg(e.message))}>
                  Invite
                </button>
              </div>
            )}
          </section>
          <section className="card p-5">
            <div className="font-extrabold mb-1">White-label branding</div>
            <p className="text-xs text-stone-600 mb-3">{ws.data.limits.white_label ? 'Your name, logo and colour in this app.' : 'Part of the Agency plan.'}</p>
            {brand && (
              <>
                <label className="label">Brand name</label>
                <input className="input mb-2" disabled={!admin || !ws.data.limits.white_label} value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} />
                <label className="label">Logo (https link)</label>
                <input className="input mb-2" disabled={!admin || !ws.data.limits.white_label} value={brand.logo} onChange={(e) => setBrand({ ...brand, logo: e.target.value })} />
                <label className="label">Colour</label>
                <input type="color" className="h-9 w-16 border rounded" disabled={!admin || !ws.data.limits.white_label} value={brand.color} onChange={(e) => setBrand({ ...brand, color: e.target.value })} />
                {admin && !!ws.data.limits.white_label && (
                  <button className="btn btn-dark mt-3 block" onClick={() => save({ brand }, 'Branding saved. Reload the page to see it.')}>
                    Save branding
                  </button>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
};

// ---------------------------------------------------------------- Super Admin
export const SuperAdmin: React.FC = () => {
  const { data, error, reload, setError } = useLoad<any>('/admin/overview');
  const [f, setF] = useState({ name: '', plan: 'starter', ownerEmail: '' });
  return (
    <>
      <Title t="Super Admin" help="admin" sub="All business workspaces on this platform, plans, workers and the queue." />
      <Err e={error} />
      {data && (
        <>
          <div className="grid sm:grid-cols-2 gap-3 mb-6">
            <div className="card p-4 text-sm">
              <div className="font-bold mb-2">Workers</div>
              {!data.workers.length && <div className="text-rose-700">No worker has run yet.</div>}
              {data.workers.map((w: any) => (
                <div key={w.id}>
                  {Date.now() - Date.parse(w.seen_at) < 60_000 ? '🟢' : '⚪'} {w.id} · seen {when(w.seen_at)} · {w.jobs_done} jobs
                </div>
              ))}
            </div>
            <div className="card p-4 text-sm">
              <div className="font-bold mb-2">Queue</div>
              {data.queue.map((q: any) => (
                <span key={q.status} className={`pill mr-1 ${STATUS_STYLE[q.status]}`}>
                  {q.status}: {q.n}
                </span>
              ))}
            </div>
          </div>
          <div className="card overflow-x-auto mb-6">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-stone-500">
                  {['Workspace', 'Plan', 'Status', 'People', 'Accounts', 'Posts (month)', ''].map((h) => (
                    <th key={h} className="p-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.workspaces.map((w: any) => (
                  <tr key={w.id} className="border-t border-black/5">
                    <td className="p-3 font-semibold">{w.name}</td>
                    <td className="p-3">
                      <select className="input !py-1" value={w.plan} onChange={(e) => api(`/admin/workspaces/${w.id}`, { method: 'PATCH', body: { plan: e.target.value } }).then(reload, (er) => setError(er.message))}>
                        {data.plans.map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3">
                      <Status s={w.status} />
                    </td>
                    <td className="p-3">{w.users}</td>
                    <td className="p-3">{w.accounts}</td>
                    <td className="p-3">{w.postsThisMonth}</td>
                    <td className="p-3">
                      <button className="btn btn-soft !py-1" onClick={() => api(`/admin/workspaces/${w.id}`, { method: 'PATCH', body: { status: w.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' } }).then(reload)}>
                        {w.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card p-5 max-w-xl">
            <div className="font-extrabold mb-3">New business workspace</div>
            <input className="input mb-2" placeholder="Business name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className="input mb-2" placeholder="Owner e-mail (invited)" value={f.ownerEmail} onChange={(e) => setF({ ...f, ownerEmail: e.target.value })} />
            <select className="input mb-3" value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })}>
              {data.plans.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name} · Rs {p.price_monthly}/month
                </option>
              ))}
            </select>
            <button className="btn btn-dark" onClick={() => api('/admin/workspaces', { body: f }).then(() => (setF({ name: '', plan: 'starter', ownerEmail: '' }), reload()), (e) => setError(e.message))}>
              Create workspace
            </button>
          </div>
        </>
      )}
    </>
  );
};
