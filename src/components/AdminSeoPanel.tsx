import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Download, Search, Check, RotateCcw, Play } from 'lucide-react';
import { auth } from '../lib/firebase';
import { HelpDot } from './HelpDot';

// Admin → SEO: Google titles / descriptions of products and categories, keyword map, technical checks,
// product feed status, reports and the daily SEO check. Real store data only: Search Console and
// Merchant Center are read from Google (read-only) and say NOT CONNECTED with Google's reason when that
// fails; GA4 reports are not read here.
// SEO text is saved in its own fields; product names, descriptions, prices and pictures are not changed.
// Data: /api/admin/seo/* (server/seo.ts).

async function api<T = any>(path: string, body?: unknown): Promise<T> {
  await auth.authStateReady();
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Something went wrong.');
  return data as T;
}

const downloadCsv = async (type: string) => {
  await auth.authStateReady();
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const res = await fetch(`/api/admin/seo/report.csv?type=${type}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return alert('Download failed.');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `seo-${type}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

const card = 'p-4 bg-white border border-black/10 rounded-lg';
const btn = 'px-3 py-1.5 min-h-[36px] border border-black/20 bg-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50';
const btnDark = 'px-3 py-1.5 min-h-[36px] border border-[#141413] bg-[#141413] text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50';
const input = 'w-full px-2 py-1.5 border border-black/20 bg-white';
const h4 = 'font-sans text-[12px] font-bold mb-1';
const num = (n: number) => Math.round(n || 0).toLocaleString('en-PK');
const scoreColor = (s: number) => (s >= 80 ? 'bg-emerald-100 text-emerald-900' : s >= 60 ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-900');
const Count: React.FC<{ value: string; max: number }> = ({ value, max }) => (
  <span className={`text-[10px] ${value.length > max ? 'text-rose-700 font-bold' : 'text-[#575653]'}`}>
    {value.length}/{max}
  </span>
);
const statusColor = (s: string) => (/^(ACTIVE|TAG ON|CONNECTED)$/.test(s) ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-200 text-stone-800');

type Tab = 'OVERVIEW' | 'PRODUCTS' | 'CATEGORIES' | 'KEYWORDS' | 'BLOG' | 'TECHNICAL' | 'MERCHANT' | 'REPORTS';
const TABS: { id: Tab; label: string }[] = [
  { id: 'OVERVIEW', label: 'Overview' },
  { id: 'PRODUCTS', label: 'Product SEO' },
  { id: 'CATEGORIES', label: 'Categories' },
  { id: 'KEYWORDS', label: 'Keywords' },
  { id: 'BLOG', label: 'Blog (guides)' },
  { id: 'TECHNICAL', label: 'Technical' },
  { id: 'MERCHANT', label: 'Product feed' },
  { id: 'REPORTS', label: 'Reports & automation' },
];

// ---------------------------------------------------------------- overview

const Overview: React.FC = () => {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    api('/api/admin/seo/overview').then(setD, (e) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  if (error) return <p className="p-3 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>;
  if (!d) return <p className="text-[#575653]">Loading…</p>;
  const a = d.lastAudit;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {[
          ['Live products', num(d.products)],
          ['Average SEO score', `${d.avgScore}/100`],
          ['Good / fair / weak', `${d.buckets.good} / ${d.buckets.fair} / ${d.buckets.poor}`],
          ['Categories', num(d.categories)],
        ].map(([l, v]) => (
          <div key={l} className={card}>
            <div className="text-[11px] text-[#575653]">{l}</div>
            <div className="text-xl font-bold font-mono mt-1">{v}</div>
          </div>
        ))}
      </div>
      <div className={card}>
        <h3 className="font-sans text-[13px] font-bold mb-2">Connections</h3>
        <div className="divide-y divide-black/5">
          {d.connections.map((c: any) => (
            <div key={c.name} className="py-1.5 flex flex-wrap items-start gap-2">
              <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${statusColor(c.status)}`}>{c.status}</span>
              <span className="font-semibold">{c.name}</span>
              <span className="text-[#575653] basis-full sm:basis-auto sm:flex-1">{c.detail}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="grid lg:grid-cols-2 gap-3">
        <div className={card}>
          <h3 className="font-sans text-[13px] font-bold mb-2">Most common product problems</h3>
          {d.topIssues.length ? (
            <table className="w-full">
              <tbody>
                {d.topIssues.map((i: any) => (
                  <tr key={i.issue} className="border-t border-black/5">
                    <td className="py-1 pr-2">{i.issue}</td>
                    <td className="py-1 text-right font-mono">{num(i.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[#575653]">No problems found.</p>
          )}
        </div>
        <div className={card}>
          <h3 className="font-sans text-[13px] font-bold mb-2">Last technical check</h3>
          {a ? (
            <ul className="space-y-1">
              <li>
                {a.day} · {a.sampled} pages checked · sitemap {a.sitemapUrls} URLs
              </li>
              <li>Pages not opening: {a.non200?.length || 0}</li>
              <li>Hidden from Google (noindex): {a.noindex?.length || 0}</li>
              <li>Wrong canonical: {a.canonicalProblems?.length || 0}</li>
              <li>Broken structured data: {a.invalidStructuredData?.length || 0}</li>
              <li>Duplicate titles: {a.duplicateTitles?.length || 0}</li>
              <li>Live products missing from sitemap: {a.productsNotInSitemap?.length || 0}</li>
            </ul>
          ) : (
            <p className="text-[#575653]">Not run yet. Open "Technical" and press "Run check now".</p>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- products

const Products: React.FC = () => {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ seoTitle: '', seoDescription: '', seoKeywords: '' });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      setD(await api(`/api/admin/seo/products?filter=${filter}&page=${page}&q=${encodeURIComponent(q)}`));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, [filter, page, q]);
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  const edit = (r: any) => {
    setOpen(open === r.id ? null : r.id);
    setForm(r.seoManual ? { seoTitle: r.seoTitle, seoDescription: r.seoDescription, seoKeywords: r.seoKeywords } : r.suggestion);
  };
  const save = async (id: string) => {
    setBusy(true);
    try {
      await api(`/api/admin/seo/products/${encodeURIComponent(id)}`, form);
      setMsg('Saved. Google sees the new text at its next visit.');
      setOpen(null);
      setTimeout(load, 1500);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const reset = async (id: string) => {
    setBusy(true);
    try {
      await api(`/api/admin/seo/products/${encodeURIComponent(id)}/reset`, {});
      setMsg('Back to the automatic text.');
      setTimeout(load, 1500);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const applyPicked = async () => {
    if (!picked.size || !confirm(`Use the suggested SEO text for ${picked.size} product(s)? Names, descriptions and prices are not changed.`)) return;
    setBusy(true);
    try {
      const r = await api<{ updated: number }>('/api/admin/seo/products-apply', { ids: [...picked] });
      setMsg(`${r.updated} product(s) updated.`);
      setPicked(new Set());
      setTimeout(load, 1500);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-[#575653]" />
          <input value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} placeholder="Search name, id, category, seller" className={`${input} pl-7`} aria-label="Search products" />
        </label>
        <select value={filter} onChange={(e) => (setFilter(e.target.value), setPage(0))} className="px-2 py-1.5 border border-black/20 bg-white" aria-label="Filter">
          <option value="all">All (weakest first)</option>
          <option value="poor">Weak (under 60)</option>
          <option value="fair">Fair (60–79)</option>
          <option value="good">Good (80+)</option>
          <option value="stale">Saved text with an old price</option>
          <option value="manual">Saved from this page</option>
          <option value="auto">Filled by automation (to review)</option>
        </select>
        <button type="button" className={btnDark} disabled={!picked.size || busy} onClick={applyPicked}>
          <Check className="w-3.5 h-3.5" /> Use suggestion ({picked.size})
        </button>
      </div>
      {msg && <p className="p-2 bg-emerald-50 border border-emerald-300 text-emerald-900">{msg}</p>}
      {error && <p className="p-2 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>}
      {!d ? (
        <p className="text-[#575653]">Loading…</p>
      ) : (
        <>
          <p className="text-[#575653]">
            {num(d.total)} product(s) · page {d.page + 1} of {Math.max(1, d.pages)}
          </p>
          <div className="space-y-2">
            {d.rows.map((r: any) => (
              <div key={r.id} className={card}>
                <div className="flex gap-3 items-start">
                  <input
                    type="checkbox"
                    className="mt-1 w-4 h-4"
                    aria-label={`Select ${r.name}`}
                    checked={picked.has(r.id)}
                    onChange={(e) => {
                      const n = new Set(picked);
                      e.target.checked ? n.add(r.id) : n.delete(r.id);
                      setPicked(n);
                    }}
                  />
                  {r.image ? <img src={r.image} alt="" loading="lazy" className="w-12 h-12 object-cover border border-black/10 shrink-0" /> : null}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-1.5 py-0.5 rounded font-bold font-mono ${scoreColor(r.score)}`}>{r.score}</span>
                      <span className="font-semibold break-words">{r.name}</span>
                    </div>
                    <div className="text-[#575653]">
                      {r.category} · {r.seller} · PKR {num(r.price)} {r.seoManual ? '· own SEO text' : r.seoUpdatedBy === 'automation' ? '· filled by automation (review)' : ''}
                    </div>
                    <div className="mt-1 p-2 bg-[#F7F6F2] border border-black/5">
                      <div className="text-[#1a0dab] break-words">{r.googleTitle}</div>
                      <div className="text-[#4d5156] break-words">{r.googleDescription}</div>
                      {r.imageAlt && <div className="mt-1 text-[#575653] break-words">Picture ALT text: {r.imageAlt}</div>}
                    </div>
                    {r.issues.length > 0 && (
                      <ul className="mt-1 list-disc pl-4 text-[#8a3b12]">
                        {r.issues.map((i: string) => (
                          <li key={i}>{i}</li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" className={btn} onClick={() => edit(r)}>
                        {open === r.id ? 'Close' : 'Edit SEO text'}
                      </button>
                      {r.seoManual && (
                        <button type="button" className={btn} onClick={() => reset(r.id)} disabled={busy}>
                          <RotateCcw className="w-3.5 h-3.5" /> Use automatic text
                        </button>
                      )}
                      <a className={btn} href={`/p/${encodeURIComponent(r.id)}`} target="_blank" rel="noreferrer">
                        Open page
                      </a>
                    </div>
                    {open === r.id && (
                      <div className="mt-2 space-y-2">
                        <label className="block">
                          <span className="flex justify-between font-semibold">
                            Google title <Count value={form.seoTitle} max={60} />
                          </span>
                          <input className={input} maxLength={70} value={form.seoTitle} onChange={(e) => setForm({ ...form, seoTitle: e.target.value })} />
                        </label>
                        <label className="block">
                          <span className="flex justify-between font-semibold">
                            Google description <Count value={form.seoDescription} max={160} />
                          </span>
                          <textarea className={input} rows={3} maxLength={170} value={form.seoDescription} onChange={(e) => setForm({ ...form, seoDescription: e.target.value })} />
                        </label>
                        <label className="block">
                          <span className="font-semibold">Keywords (comma separated)</span>
                          <input className={input} maxLength={390} value={form.seoKeywords} onChange={(e) => setForm({ ...form, seoKeywords: e.target.value })} />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className={btnDark} disabled={busy} onClick={() => save(r.id)}>
                            Save
                          </button>
                          <button type="button" className={btn} onClick={() => setForm(r.suggestion)}>
                            Fill suggestion
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className={btn} disabled={page === 0} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button type="button" className={btn} disabled={page + 1 >= d.pages} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- categories

const Categories: React.FC = () => {
  const [d, setD] = useState<any>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => {
    api('/api/admin/seo/categories').then(setD, (e) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  const edit = (c: any) => {
    setOpen(open === c.slug ? null : c.slug);
    const has = c.saved.seoTitle || c.saved.seoIntro || c.saved.seoFaq.length;
    const src = has ? c.saved : c.draft;
    setForm({ ...src, seoFaq: src.seoFaq.length ? src.seoFaq.map((f: any) => ({ ...f })) : [{ q: '', a: '' }] });
  };
  const save = async (slug: string) => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/seo/categories/${encodeURIComponent(slug)}`, form);
      setMsg('Saved. The category page shows it within a minute.');
      setOpen(null);
      setTimeout(load, 1500);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (!d) return error ? <p className="p-3 bg-rose-50 border border-rose-300 text-rose-900">{error}</p> : <p className="text-[#575653]">Loading…</p>;
  return (
    <div className="space-y-2">
      {msg && <p className="p-2 bg-emerald-50 border border-emerald-300 text-emerald-900">{msg}</p>}
      {error && <p className="p-2 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>}
      {d.rows.map((c: any) => (
        <div key={c.slug} className={card}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-1.5 py-0.5 rounded font-bold font-mono ${scoreColor(c.score)}`}>{c.score}</span>
            <span className="font-semibold">{c.name}</span>
            <span className="text-[#575653]">{c.products} products</span>
            <span className="flex-1" />
            <a className={btn} href={c.url} target="_blank" rel="noreferrer">
              Open page
            </a>
            <button type="button" className={btn} onClick={() => edit(c)}>
              {open === c.slug ? 'Close' : c.saved.seoIntro ? 'Edit' : 'Add SEO text'}
            </button>
          </div>
          {open === c.slug && form && (
            <div className="mt-3 space-y-2">
              {!c.saved.seoIntro && <p className="p-2 bg-amber-50 border border-amber-300">A suggested draft is filled in from today's live prices. Check it, change anything, then save.</p>}
              <label className="block">
                <span className="flex justify-between font-semibold">
                  Google title <Count value={form.seoTitle} max={65} />
                </span>
                <input className={input} maxLength={90} value={form.seoTitle} onChange={(e) => setForm({ ...form, seoTitle: e.target.value })} />
              </label>
              <label className="block">
                <span className="flex justify-between font-semibold">
                  Google description <Count value={form.seoDescription} max={160} />
                </span>
                <textarea className={input} rows={2} maxLength={170} value={form.seoDescription} onChange={(e) => setForm({ ...form, seoDescription: e.target.value })} />
              </label>
              <label className="block">
                <span className="flex justify-between font-semibold">
                  Introduction on the page (blank line = new paragraph) <Count value={form.seoIntro} max={1200} />
                </span>
                <textarea className={input} rows={5} maxLength={1200} value={form.seoIntro} onChange={(e) => setForm({ ...form, seoIntro: e.target.value })} />
              </label>
              <div className="space-y-1">
                <span className="font-semibold">Questions & answers (up to 8)</span>
                {form.seoFaq.map((f: any, i: number) => (
                  <div key={i} className="grid gap-1 p-2 border border-black/10">
                    <input className={input} placeholder="Question" maxLength={200} value={f.q} onChange={(e) => setForm({ ...form, seoFaq: form.seoFaq.map((x: any, j: number) => (j === i ? { ...x, q: e.target.value } : x)) })} />
                    <textarea className={input} rows={2} placeholder="Answer" maxLength={600} value={f.a} onChange={(e) => setForm({ ...form, seoFaq: form.seoFaq.map((x: any, j: number) => (j === i ? { ...x, a: e.target.value } : x)) })} />
                    <button type="button" className={`${btn} justify-self-start`} onClick={() => setForm({ ...form, seoFaq: form.seoFaq.filter((_: any, j: number) => j !== i) })}>
                      Remove
                    </button>
                  </div>
                ))}
                {form.seoFaq.length < 8 && (
                  <button type="button" className={btn} onClick={() => setForm({ ...form, seoFaq: [...form.seoFaq, { q: '', a: '' }] })}>
                    + Add question
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnDark} disabled={busy} onClick={() => save(c.slug)}>
                  Save
                </button>
                <button type="button" className={btn} onClick={() => setForm({ ...c.draft, seoFaq: c.draft.seoFaq.map((f: any) => ({ ...f })) })}>
                  Fill suggested draft
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

// ---------------------------------------------------------------- keywords

const Keywords: React.FC = () => {
  const [d, setD] = useState<any>(null);
  const [q, setQ] = useState('');
  const [own, setOwn] = useState({ keyword: '', url: '', note: '' });
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api('/api/admin/seo/keywords').then(setD, (e) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  const ownList = (d?.rows || []).filter((r: any) => r.type === 'own');
  const saveOwn = async (list: any[]) => {
    setError('');
    try {
      await api('/api/admin/seo/keywords', { keywords: list });
      setOwn({ keyword: '', url: '', note: '' });
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };
  if (!d) return error ? <p className="p-3 bg-rose-50 border border-rose-300 text-rose-900">{error}</p> : <p className="text-[#575653]">Loading…</p>;
  const rows = d.rows.filter((r: any) => !q || r.keyword.includes(q.toLowerCase()) || r.url.includes(q));
  return (
    <div className="space-y-3">
      <div className={card}>
        <p>
          <b>Search volume:</b> {d.searchVolume}
          <br />
          <b>Search Console:</b> {d.searchConsole}
        </p>
        <p className="mt-1 text-[#575653]">Each keyword points to one page, so two pages do not compete for the same search.</p>
      </div>
      {d.conflicts.length > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-300">
          <b>{d.conflicts.length} keyword(s) point to more than one page:</b>
          <ul className="list-disc pl-4">
            {d.conflicts.slice(0, 20).map((c: any) => (
              <li key={c.keyword}>
                {c.keyword}: {c.url}, {c.conflicts.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className={card}>
        <h3 className="font-sans text-[13px] font-bold mb-2">Add your own keyword</h3>
        <div className="grid sm:grid-cols-3 gap-2">
          <input className={input} placeholder="keyword, e.g. cotton bedsheet price" value={own.keyword} onChange={(e) => setOwn({ ...own, keyword: e.target.value })} />
          <input className={input} placeholder="page, e.g. /c/home-textiles" value={own.url} onChange={(e) => setOwn({ ...own, url: e.target.value })} />
          <input className={input} placeholder="note (optional)" value={own.note} onChange={(e) => setOwn({ ...own, note: e.target.value })} />
        </div>
        <button type="button" className={`${btnDark} mt-2`} disabled={!own.keyword || !own.url.startsWith('/')} onClick={() => saveOwn([...ownList, own])}>
          Add
        </button>
        {error && <p className="mt-2 text-rose-800">{error}</p>}
      </div>
      <label className="relative block">
        <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-[#575653]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter keywords" className={`${input} pl-7`} aria-label="Filter keywords" />
      </label>
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full min-w-[480px]">
          <thead>
            <tr className="text-left text-[#575653]">
              <th className="py-1 pr-2">Keyword</th>
              <th className="py-1 pr-2">Page</th>
              <th className="py-1 pr-2">Type</th>
              <th className="py-1" />
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 300).map((r: any) => (
              <tr key={r.keyword} className="border-t border-black/5">
                <td className="py-1 pr-2">{r.keyword}</td>
                <td className="py-1 pr-2 break-all">
                  <a href={r.url} target="_blank" rel="noreferrer" className="underline">
                    {r.url}
                  </a>
                </td>
                <td className="py-1 pr-2">{r.type}</td>
                <td className="py-1 text-right">
                  {r.type === 'own' && (
                    <button type="button" className="underline cursor-pointer" onClick={() => saveOwn(ownList.filter((x: any) => x.keyword !== r.keyword))}>
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 300 && <p className="mt-1 text-[#575653]">First 300 of {num(rows.length)} shown. Use the filter or the CSV in Reports.</p>}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- blog (buying guides)

const emptyPost = { slug: '', title: '', metaDescription: '', body: '', faq: [] as { q: string; a: string }[], category: '', keywords: '', productMatch: '', productSkip: '', status: 'DRAFT' };
const statusBadge: Record<string, string> = { DRAFT: 'bg-stone-200 text-stone-800', PUBLISHED: 'bg-emerald-100 text-emerald-900', ARCHIVED: 'bg-rose-100 text-rose-900' };

const Blog: React.FC = () => {
  const [posts, setPosts] = useState<any[] | null>(null);
  const [cats, setCats] = useState<string[]>([]);
  const [form, setForm] = useState<any>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => {
    api('/api/admin/seo/blog').then((r) => setPosts(r.posts), (e) => setError(e.message));
    api('/api/admin/seo/categories').then((r) => setCats(r.rows.map((c: any) => c.name)), () => {});
  }, []);
  useEffect(load, [load]);
  const save = async (status: string) => {
    setBusy(true);
    setError('');
    try {
      const slug = isNew ? form.slug || form.title : form.slug;
      const r = await api(`/api/admin/seo/blog/${encodeURIComponent(slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''))}`, { ...form, status });
      setMsg(status === 'PUBLISHED' ? `Published: /blog/${r.post.slug}` : status === 'ARCHIVED' ? 'Hidden from the store.' : 'Saved as draft (not public).');
      setForm(null);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const importFile = async (file: File) => {
    setError('');
    try {
      const data = JSON.parse(await file.text());
      const r = await api<{ added: number; skipped: string[] }>('/api/admin/seo/blog-import', { posts: Array.isArray(data) ? data : data.posts });
      setMsg(`${r.added} draft(s) imported${r.skipped.length ? `, ${r.skipped.length} already there` : ''}. Read each one before publishing.`);
      load();
    } catch (e: any) {
      setError(e.message || 'Not a valid JSON file.');
    }
  };
  if (!posts) return error ? <p className="p-3 bg-rose-50 border border-rose-300 text-rose-900">{error}</p> : <p className="text-[#575653]">Loading…</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnDark} onClick={() => (setForm({ ...emptyPost, faq: [] }), setIsNew(true))}>
          + New guide
        </button>
        <label className={btn}>
          Import drafts (JSON)
          <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </label>
        {posts.some((p) => p.status === 'PUBLISHED') && (
          <a className={btn} href="/blog" target="_blank" rel="noreferrer">
            Open /blog
          </a>
        )}
      </div>
      <p className="text-[#575653]">Drafts are not public. Only "Publish" puts a guide on the store (footer link, sitemap, Google). Write true, helpful text: no fake reviews, no "No.1" or "guaranteed" claims.</p>
      {msg && <p className="p-2 bg-emerald-50 border border-emerald-300 text-emerald-900">{msg}</p>}
      {error && <p className="p-2 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>}
      {form && (
        <div className={`${card} space-y-2`}>
          <h3 className="font-sans text-[13px] font-bold">{isNew ? 'New guide' : `Edit: /blog/${form.slug}`}</h3>
          <label className="block">
            <span className="flex justify-between font-semibold">
              Title <Count value={form.title} max={70} />
            </span>
            <input className={input} maxLength={110} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          {isNew && (
            <label className="block">
              <span className="font-semibold">Address (made from the title when empty)</span>
              <input className={input} maxLength={80} placeholder="e.g. how-to-choose-a-power-bank" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
            </label>
          )}
          <label className="block">
            <span className="flex justify-between font-semibold">
              Google description <Count value={form.metaDescription} max={160} />
            </span>
            <textarea className={input} rows={2} maxLength={170} value={form.metaDescription} onChange={(e) => setForm({ ...form, metaDescription: e.target.value })} />
          </label>
          <label className="block">
            <span className="font-semibold">Products shown under the guide: words in the product name (comma separated)</span>
            <input className={input} maxLength={300} placeholder="e.g. power bank" value={form.productMatch || ''} onChange={(e) => setForm({ ...form, productMatch: e.target.value })} />
            <span className="text-[#575653]">Only products whose name contains one of these words are shown (up to 6). Empty or no match = no product list.</span>
          </label>
          <label className="block">
            <span className="font-semibold">Never show products whose name contains (comma separated)</span>
            <input className={input} maxLength={300} placeholder="e.g. fan, flashlight" value={form.productSkip || ''} onChange={(e) => setForm({ ...form, productSkip: e.target.value })} />
          </label>
          <label className="block">
            <span className="font-semibold">"See all" button (category)</span>
            <select className={input} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="">None</option>
              {cats.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="flex justify-between font-semibold">
              Article ("## " = heading, "- " = list, **bold**) <Count value={form.body} max={20000} />
            </span>
            <textarea className={`${input} font-mono`} rows={14} maxLength={20000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          </label>
          <div className="space-y-1">
            <span className="font-semibold">Questions & answers (up to 8)</span>
            {form.faq.map((f: any, i: number) => (
              <div key={i} className="grid gap-1 p-2 border border-black/10">
                <input className={input} placeholder="Question" maxLength={200} value={f.q} onChange={(e) => setForm({ ...form, faq: form.faq.map((x: any, j: number) => (j === i ? { ...x, q: e.target.value } : x)) })} />
                <textarea className={input} rows={2} placeholder="Answer" maxLength={800} value={f.a} onChange={(e) => setForm({ ...form, faq: form.faq.map((x: any, j: number) => (j === i ? { ...x, a: e.target.value } : x)) })} />
                <button type="button" className={`${btn} justify-self-start`} onClick={() => setForm({ ...form, faq: form.faq.filter((_: any, j: number) => j !== i) })}>
                  Remove
                </button>
              </div>
            ))}
            {form.faq.length < 8 && (
              <button type="button" className={btn} onClick={() => setForm({ ...form, faq: [...form.faq, { q: '', a: '' }] })}>
                + Add question
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => save('DRAFT')}>
              Save draft
            </button>
            <button type="button" className={btnDark} disabled={busy} onClick={() => confirm('Publish this guide on the store?') && save('PUBLISHED')}>
              Publish
            </button>
            {!isNew && form.status === 'PUBLISHED' && (
              <button type="button" className={btn} disabled={busy} onClick={() => save('ARCHIVED')}>
                Hide from store
              </button>
            )}
            <button type="button" className={btn} onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {posts.length === 0 ? (
        <p className="text-[#575653]">No guides yet.</p>
      ) : (
        posts.map((p) => (
          <div key={p.slug} className={`${card} flex flex-wrap items-center gap-2`}>
            <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${statusBadge[p.status] || ''}`}>{p.status}</span>
            <span className="font-semibold flex-1 min-w-[180px]">{p.title}</span>
            <span className="text-[#575653]">
              {p.body.length.toLocaleString('en-PK')} chars · {Number(p.productCount) > 0 ? `${p.productCount} matching products` : 'no product list'} · {p.updatedAt?.slice(0, 10)}
            </span>
            {p.status === 'PUBLISHED' && (
              <a className={btn} href={`/blog/${p.slug}`} target="_blank" rel="noreferrer">
                Open
              </a>
            )}
            <button type="button" className={btn} onClick={() => (setForm({ ...emptyPost, ...p, faq: (p.faq || []).map((f: any) => ({ ...f })) }), setIsNew(false), window.scrollTo({ top: 0, behavior: 'smooth' }))}>
              Edit
            </button>
          </div>
        ))
      )}
    </div>
  );
};

// ---------------------------------------------------------------- technical

const List: React.FC<{ title: string; items?: string[] }> = ({ title, items }) => (
  <div className="py-1.5 border-t border-black/5">
    <div className="flex justify-between">
      <span>{title}</span>
      <span className={`font-mono font-bold ${items?.length ? 'text-rose-700' : 'text-emerald-700'}`}>{items?.length || 0}</span>
    </div>
    {!!items?.length && <div className="text-[#575653] break-all">{items.slice(0, 10).join(' · ')}</div>}
  </div>
);

// Search Console numbers (read-only, saved for 6 hours); a small bar chart of daily clicks
const pct = (n: number) => `${((n || 0) * 100).toFixed(1)}%`;
const change = (now: number, before: number | undefined) =>
  before === undefined ? '' : before ? `${now >= before ? '+' : ''}${Math.round(((now - before) / before) * 100)}% vs previous 28 days` : `previous 28 days: 0`;
const SearchConsole: React.FC = () => {
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const [ins, setIns] = useState<any>(null);
  const [insBusy, setInsBusy] = useState(false);
  useEffect(() => {
    api('/api/admin/seo/gsc').then(setD, (e) => setError(e.message));
  }, []);
  const refresh = async () => {
    setBusy(true);
    setError('');
    try {
      setD(await api('/api/admin/seo/gsc/refresh', {}));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const inspect = async () => {
    setInsBusy(true);
    setIns(null);
    try {
      setIns(await api('/api/admin/seo/gsc/inspect', { url }));
    } catch (e: any) {
      setIns({ error: e.message });
    } finally {
      setInsBusy(false);
    }
  };
  const hist: any[] = d?.history || [];
  const max = Math.max(1, ...hist.map((h) => h.clicks));
  const maxImp = Math.max(1, ...hist.map((h) => h.impressions));
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h3 className="font-sans text-[13px] font-bold flex-1">Google Search Console (read-only)</h3>
        <button type="button" className={btn} disabled={busy} onClick={refresh}>
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> {busy ? 'Reading…' : 'Refresh now'}
        </button>
      </div>
      {error && <p className="p-2 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>}
      {!d && !error && <p className="text-[#575653]">Loading…</p>}
      {d && (d.error || !d.connected) && <NotConnected d={d} what="Search Console" />}
      {d?.note && <p className="text-[#575653]">{d.note}</p>}
      {d?.connected && d.totals && (
        <div className="space-y-3 mt-2">
          <p className="text-[#575653]">
            {d.site} · {d.range?.from} to {d.range?.to} (Google data is 2–3 days behind) · read {when(d.fetchedAt)} UTC
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {[
              ['Clicks', num(d.totals.clicks), change(d.totals.clicks, d.previous?.clicks)],
              ['Impressions', num(d.totals.impressions), change(d.totals.impressions, d.previous?.impressions)],
              ['CTR', pct(d.totals.ctr), `previous ${pct(d.previous?.ctr)}`],
              ['Average position', d.totals.position ? d.totals.position.toFixed(1) : '—', d.previous?.position ? `previous ${d.previous.position.toFixed(1)}` : ''],
            ].map(([l, v, sub]) => (
              <div key={l} className="p-3 border border-black/10 rounded-lg">
                <div className="text-[11px] text-[#575653]">{l}</div>
                <div className="text-xl font-bold font-mono mt-1">{v}</div>
                <div className="text-[10px] text-[#575653]">{sub}</div>
              </div>
            ))}
          </div>
          {hist.length > 0 && (
            <div>
              <h4 className={h4}>Last 90 days (bars = impressions, dark = clicks)</h4>
              <div className="flex items-end gap-px h-24 border-b border-black/10" role="img" aria-label="Daily impressions and clicks">
                {hist.map((h) => (
                  <div key={h.date} className="flex-1 relative h-full" title={`${h.date}: ${h.clicks} clicks, ${h.impressions} impressions`}>
                    <div className="absolute bottom-0 inset-x-0 bg-sky-200" style={{ height: `${(h.impressions / maxImp) * 100}%` }} />
                    <div className="absolute bottom-0 inset-x-0 bg-sky-800" style={{ height: `${(h.clicks / max) * 30}%` }} />
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-[10px] text-[#575653]"><span>{hist[0]?.date}</span><span>{hist[hist.length - 1]?.date}</span></div>
            </div>
          )}
          <div className="grid lg:grid-cols-2 gap-3">
            {[
              ['Top searches', d.topQueries],
              ['Top pages', d.topPages],
            ].map(([t, rows]: any) => (
              <div key={t} className="overflow-x-auto">
                <h4 className={h4}>{t}</h4>
                {rows?.length ? (
                  <table className="w-full min-w-[360px]">
                    <thead className="text-left text-[#575653]"><tr><th className="py-1 pr-2">{t === 'Top pages' ? 'Page' : 'Search'}</th><th className="text-right pr-2">Clicks</th><th className="text-right pr-2">Impr.</th><th className="text-right">Pos.</th></tr></thead>
                    <tbody>
                      {rows.map((r: any) => (
                        <tr key={r.key} className="border-t border-black/5 align-top">
                          <td className="py-1 pr-2 break-all">{t === 'Top pages' ? r.key.replace(/^https?:\/\/[^/]+/, '') || '/' : r.key}</td>
                          <td className="text-right pr-2 font-mono">{num(r.clicks)}</td>
                          <td className="text-right pr-2 font-mono">{num(r.impressions)}</td>
                          <td className="text-right font-mono">{r.position.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-[#575653]">No data from Google yet.</p>
                )}
              </div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <h4 className={h4}>Sitemaps</h4>
            {d.sitemaps?.length ? (
              <table className="w-full min-w-[420px]">
                <tbody>
                  {d.sitemaps.map((s: any) => (
                    <tr key={s.path} className="border-t border-black/5">
                      <td className="py-1 pr-2 break-all">{s.path}</td>
                      <td className="pr-2">read {when(s.lastDownloaded)}</td>
                      <td className="pr-2">{s.pending ? 'pending' : 'processed'}</td>
                      <td className={s.errors ? 'text-rose-800 font-bold' : ''}>{s.errors} errors · {s.warnings} warnings</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-[#575653]">No sitemap submitted in Search Console.</p>
            )}
          </div>
        </div>
      )}
      <div className="mt-3 pt-2 border-t border-black/10">
        <h4 className={h4}>Check one page in Google (URL inspection, 30 a day)</h4>
        <div className="flex flex-col sm:flex-row gap-2">
          <input className={input} placeholder="https://anokhashopinghub.shop/p/…" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button type="button" className={btnDark} disabled={insBusy || !url.trim()} onClick={inspect}>
            <Search className="w-3.5 h-3.5" /> {insBusy ? 'Checking…' : 'Check'}
          </button>
        </div>
        {ins?.error && <p className="mt-1 p-2 bg-rose-50 border border-rose-300 text-rose-900">{ins.error}</p>}
        {ins && !ins.error && (
          <ul className="mt-2 space-y-0.5 break-words">
            <li><b>{ins.verdict === 'PASS' ? 'On Google' : ins.verdict}</b> · {ins.coverage}</li>
            <li>Last crawl: {when(ins.lastCrawl)} {ins.crawledAs && `(${ins.crawledAs.toLowerCase()})`} · fetch: {ins.fetch || '—'} · robots: {ins.robots || '—'}</li>
            <li>Google's canonical: {ins.googleCanonical || '—'}</li>
            {ins.richResults?.length > 0 && <li>Rich results: {ins.richResults.join(', ')}</li>}
            <li className="text-[#575653]">{ins.checksLeftToday} checks left today</li>
          </ul>
        )}
      </div>
    </div>
  );
};

const Technical: React.FC = () => {
  const [list, setList] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api('/api/admin/seo/audits').then((r) => setList(r.audits), (e) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/api/admin/seo/audit/run', {});
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const a = list?.[0];
  return (
    <div className="space-y-3">
      <SearchConsole />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnDark} disabled={busy} onClick={run}>
          <Play className="w-3.5 h-3.5" /> {busy ? 'Checking… (about a minute)' : 'Run check now'}
        </button>
        <span className="text-[#575653]">Reads the sitemap, robots.txt, every category / policy page and 40 product pages the way Google does.</span>
      </div>
      {error && <p className="p-2 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>}
      {!list ? (
        <p className="text-[#575653]">Loading…</p>
      ) : !a ? (
        <p className="text-[#575653]">No check yet.</p>
      ) : (
        <div className="grid lg:grid-cols-2 gap-3">
          <div className={card}>
            <h3 className="font-sans text-[13px] font-bold">
              {a.day} · {a.sampled} pages · {Math.round((a.ms || 0) / 1000)} s
            </h3>
            <div className="py-1.5 flex justify-between">
              <span>robots.txt with sitemap</span>
              <b className={a.robotsOk ? 'text-emerald-700' : 'text-rose-700'}>{a.robotsOk ? 'OK' : 'Problem'}</b>
            </div>
            <div className="py-1.5 flex justify-between border-t border-black/5">
              <span>Sitemap</span>
              <b>
                HTTP {a.sitemapStatus} · {num(a.sitemapUrls)} URLs
              </b>
            </div>
            <List title="Pages not opening" items={a.non200} />
            <List title="Hidden from Google (noindex)" items={a.noindex} />
            <List title="Wrong canonical address" items={a.canonicalProblems} />
            <List title="No meta description" items={a.missingDescription} />
            <List title="Broken structured data" items={a.invalidStructuredData} />
            <List title="Live products not in sitemap" items={a.productsNotInSitemap} />
            <List title="Duplicate product titles" items={a.duplicateTitles} />
            <List title="Duplicate product descriptions" items={a.duplicateDescriptions} />
          </div>
          <div className={card}>
            <h3 className="font-sans text-[13px] font-bold mb-1">Catalog</h3>
            {[
              ['Average product score', `${a.avgScore}/100`],
              ['Products under 60', a.productsUnder60],
              ['Saved SEO text with an old price', a.staleSeoText],
              ['Only one picture', a.singleImage],
              ['Brand = shop name / no brand', a.brandIsShop],
              ['Not in Google feed', a.notInGoogleFeed],
              ['Pictures hot-linked from other websites', a.hotlinkedPictures],
            ].map(([l, v]) => (
              <div key={l as string} className="py-1.5 flex justify-between border-t border-black/5">
                <span>{l}</span>
                <b className="font-mono">{typeof v === 'number' ? num(v) : v}</b>
              </div>
            ))}
            <h3 className="font-sans text-[13px] font-bold mt-3 mb-1">History</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[300px]">
                <tbody>
                  {list.slice(0, 14).map((x) => (
                    <tr key={x.day} className="border-t border-black/5">
                      <td className="py-1">{x.day}</td>
                      <td className="py-1">score {x.avgScore}</td>
                      <td className="py-1">{(x.non200?.length || 0) + (x.noindex?.length || 0) + (x.invalidStructuredData?.length || 0)} page problem(s)</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- product feed

// Google's own answer, read from the Merchant API (read-only); NOT CONNECTED with the reason when it can't
const NotConnected: React.FC<{ d: any; what: string }> = ({ d, what }) => (
  <div className="p-2 bg-amber-50 border border-amber-300 text-amber-950">
    <b>NOT CONNECTED</b> · {what} could not be read{d?.failedAt ? ` (${String(d.failedAt).slice(0, 16).replace('T', ' ')} UTC)` : ''}.
    {d?.error && <div className="mt-1 break-words">Google said: {d.error}</div>}
    {d?.fix && <div className="mt-1 font-semibold">{d.fix}</div>}
    {d?.fetchedAt && <div className="mt-1">The numbers below are from the last good read, {String(d.fetchedAt).slice(0, 16).replace('T', ' ')} UTC.</div>}
  </div>
);
const when = (s: string) => (s ? String(s).slice(0, 16).replace('T', ' ') : '—');

const MerchantGoogle: React.FC = () => {
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/admin/seo/merchant-api').then(setD, (e) => setError(e.message));
  }, []);
  const refresh = async () => {
    setBusy(true);
    setError('');
    try {
      setD(await api('/api/admin/seo/merchant-api/refresh', {}));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h3 className="font-sans text-[13px] font-bold flex-1">Google status (Merchant Center, read-only)</h3>
        <button type="button" className={btn} disabled={busy} onClick={refresh}>
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> {busy ? 'Reading…' : 'Refresh now'}
        </button>
      </div>
      {error && <p className="p-2 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>}
      {!d && !error && <p className="text-[#575653]">Loading…</p>}
      {d && (d.error || !d.connected) && <NotConnected d={d} what="Merchant Center" />}
      {d?.note && <p className="text-[#575653]">{d.note}</p>}
      {d?.connected && d.counts && (
        <div className="space-y-3 mt-2">
          <p className="text-[#575653]">
            Last successful read: <b>{when(d.fetchedAt)} UTC</b> ({d.by}) · reads itself every 6 hours{d.merchantId ? ` · account ${d.merchantId}` : ''}
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {[
              ['Approved', d.counts.approved, 'bg-emerald-50'],
              ['Not approved', d.counts.disapproved, 'bg-rose-50'],
              ['Under review', d.counts.pending, 'bg-amber-50'],
              ['At Google / in store feed', `${num(d.counts.total)} / ${num(d.storeProductsInFeed)}`, 'bg-white'],
            ].map(([l, v, bg]: any) => (
              <div key={l} className={`p-3 border border-black/10 rounded-lg ${bg}`}>
                <div className="text-[11px] text-[#575653]">{l}</div>
                <div className="text-xl font-bold font-mono mt-1">{typeof v === 'number' ? num(v) : v}</div>
              </div>
            ))}
          </div>
          {d.dataSources?.length > 0 && (
            <div className="overflow-x-auto">
              <h4 className={h4}>Feed (data source)</h4>
              <table className="w-full min-w-[520px]">
                <thead className="text-left text-[#575653]">
                  <tr><th className="py-1 pr-2">Name</th><th className="pr-2">Last fetch</th><th className="pr-2">State</th><th className="pr-2 text-right">Items</th><th className="text-right">Feed issues</th></tr>
                </thead>
                <tbody>
                  {d.dataSources.map((s: any) => (
                    <tr key={s.name} className="border-t border-black/5 align-top">
                      <td className="py-1 pr-2">{s.name}</td>
                      <td className="pr-2">{when(s.lastUpload)}</td>
                      <td className="pr-2">{s.state}</td>
                      <td className="pr-2 text-right font-mono">{num(s.items)}</td>
                      <td className="text-right">{s.issues?.length ? s.issues.map((i: any) => `${i.title} (${i.count})`).join(', ') : 'none'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {d.accountIssues?.length > 0 && (
            <div>
              <h4 className={h4}>Account warnings</h4>
              {d.accountIssues.map((x: any, i: number) => (
                <div key={i} className="py-1 border-t border-black/5"><b>{x.severity}</b> · {x.title}{x.detail ? ` — ${x.detail}` : ''}</div>
              ))}
            </div>
          )}
          <div className="overflow-x-auto">
            <h4 className={h4}>Issues Google reports</h4>
            {d.issues?.length ? (
              <table className="w-full min-w-[520px]">
                <tbody>
                  {d.issues.map((i: any) => (
                    <tr key={`${i.code}${i.attribute}`} className="border-t border-black/5 align-top">
                      <td className="py-1 pr-2">{i.description}{i.attribute ? ` (${i.attribute})` : ''}</td>
                      <td className="pr-2 text-[#575653]">{/DISAPPROVED/i.test(i.severity) ? 'blocks the product' : i.severity.toLowerCase().replace(/_/g, ' ')}</td>
                      <td className="text-right font-mono">{num(i.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-[#575653]">None reported.</p>
            )}
          </div>
          {d.notApproved?.length > 0 && (
            <details>
              <summary className="cursor-pointer font-bold">Not approved products ({d.notApproved.length})</summary>
              {d.notApproved.map((x: any) => (
                <div key={x.id} className="py-1 border-t border-black/5 break-words">
                  <span className="font-mono text-[11px]">{x.id}</span> · {x.name} — <span className="text-rose-800">{x.reasons.join('; ') || 'see Merchant Center'}</span>
                </div>
              ))}
            </details>
          )}
          <details>
            <summary className="cursor-pointer font-bold">Price / stock different at Google ({d.mismatchCount || 0})</summary>
            <p className="text-[#575653] my-1">Google fetches the feed once a day, so a change made today can show here until the next fetch.</p>
            {(d.mismatches || []).map((x: any) => (
              <div key={`${x.id}${x.field}`} className="py-1 border-t border-black/5 break-words">
                {x.name} · {x.field}: Google {x.google}, store {x.store}
              </div>
            ))}
          </details>
        </div>
      )}
    </div>
  );
};

const Merchant: React.FC = () => {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/admin/seo/merchant').then(setD, (e) => setError(e.message));
  }, []);
  if (!d) return error ? <p className="p-3 bg-rose-50 border border-rose-300 text-rose-900">{error}</p> : <p className="text-[#575653]">Loading…</p>;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {[
          ['Live products', d.liveProducts],
          ['In Google feed', d.inGoogleFeed],
          ['In Meta (FB / IG) feed', d.inMetaFeed],
        ].map(([l, v]) => (
          <div key={l} className={card}>
            <div className="text-[11px] text-[#575653]">{l}</div>
            <div className="text-xl font-bold font-mono mt-1">{num(v)}</div>
          </div>
        ))}
      </div>
      <div className={card}>
        <p className="break-all">
          <b>Google feed:</b> {d.feedUrl}
          <br />
          <b>Meta feed:</b> {d.metaFeedUrl}
        </p>
        <p className="mt-1 text-[#575653]">{d.merchantCenterApi}</p>
      </div>
      <MerchantGoogle />
      <div className="grid lg:grid-cols-2 gap-3">
        {[
          ['Left out of Google', d.googleExcluded],
          ['Left out of Meta', d.metaExcluded],
        ].map(([t, list]: any) => (
          <div key={t} className={card}>
            <h3 className="font-sans text-[13px] font-bold mb-1">{t}</h3>
            {list.length ? list.map((x: any) => <div key={x.reason} className="flex justify-between py-1 border-t border-black/5"><span>{x.reason}</span><b className="font-mono">{x.count}</b></div>) : <p className="text-[#575653]">None</p>}
          </div>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- reports & automation

// Every scheduled SEO job (all run inside the store server, Pakistan time) and the saved reports
const pkWhen = (s: string) => (/^\d{4}-\d\d-\d\dT/.test(s) ? new Date(s).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) : s || 'not yet');
const Schedules: React.FC = () => {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api('/api/admin/seo/jobs').then(setD, (e) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  const view = async (id: string) => {
    setError('');
    try {
      setOpen((await api(`/api/admin/seo/reports/${encodeURIComponent(id)}`)).report);
    } catch (e: any) {
      setError(e.message);
    }
  };
  const makeNow = async () => {
    setError('');
    setBusy(true);
    try {
      const r = await api('/api/admin/seo/jobs/run-report', {});
      load();
      await view(r.report.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const row = (t: string, schedule: string, last: string, err: string, extra?: React.ReactNode) => (
    <div key={t} className="py-1.5 border-t border-black/5 first:border-t-0">
      <div className="flex flex-wrap justify-between gap-x-2">
        <b>{t}</b>
        <span className="text-[#575653]">{schedule}</span>
      </div>
      <div className="text-[#575653] break-words">
        Last run: {pkWhen(last)}
        {extra}
      </div>
      {err && <div className="text-rose-800 break-words">Last error: {err}</div>}
    </div>
  );
  const s = open?.search?.totals;
  return (
    <div className={card}>
      <h3 className="font-sans text-[13px] font-bold mb-1">Schedules & saved reports</h3>
      <p className="text-[#575653] mb-2">All of these run inside the store server (not on this browser or the Claude app), in Pakistan time. A run missed while the server was off runs after the next start.</p>
      {error && <p className="p-2 mb-2 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>}
      {!d ? (
        <p className="text-[#575653]">Loading…</p>
      ) : (
        <>
          {d.builtIn.map((j: any) => row(j.title, j.schedule, j.lastRunAt, j.lastError))}
          {d.jobs.map((j: any) =>
            row(j.title, j.schedule, j.lastRunAt, j.lastError, <> · next: {pkWhen(j.next)}{j.tries > 1 && ` · try ${j.tries} of 3`}</>)
          )}
          <div className="mt-2 pt-2 border-t border-black/10 flex flex-wrap items-center gap-2">
            <h4 className={h4 + ' w-full'}>Saved reports</h4>
            {d.reports.length === 0 && <span className="text-[#575653]">None yet. The first weekly report is made on Monday 04:00, or make one now.</span>}
            {d.reports.map((r: any) => (
              <button key={r.id} type="button" className={btn} onClick={() => view(r.id)}>
                {r.title} · {r.period}
              </button>
            ))}
            <button type="button" className={btnDark} disabled={busy} onClick={makeNow}>
              <Play className="w-3.5 h-3.5" /> {busy ? 'Making…' : 'Make a report now'}
            </button>
          </div>
          {open && (
            <div className="mt-2 p-3 bg-[#f5f4ef] border border-black/10 rounded break-words">
              <div className="flex flex-wrap justify-between gap-2 mb-1">
                <b>
                  {open.title} · {open.period}
                </b>
                <button type="button" className="underline" onClick={() => setOpen(null)}>
                  Close
                </button>
              </div>
              <div className="text-[#575653] mb-1">
                Made {pkWhen(open.createdAt)} ({open.by}) · live products: {num(open.liveProducts)}
              </div>
              <div>
                <b>Google Search</b>{' '}
                {s ? `${open.search.range?.from} → ${open.search.range?.to}: ${num(s.clicks)} clicks, ${num(s.impressions)} impressions, CTR ${(s.ctr * 100).toFixed(1)}%, average position ${s.position.toFixed(1)}` : open.search?.notConnected}
              </div>
              {open.search?.topQueries?.length > 0 && <div className="text-[#575653]">Top searches: {open.search.topQueries.slice(0, 5).map((q: any) => `${q.key} (${q.clicks})`).join(', ')}</div>}
              <div>
                <b>Merchant Center</b>{' '}
                {open.merchant?.counts ? Object.entries(open.merchant.counts).map(([k, v]) => `${k.toLowerCase()} ${v}`).join(' · ') : open.merchant?.notConnected}
              </div>
              <div>
                <b>Site check</b>{' '}
                {open.site?.checkedOn
                  ? `${open.site.checkedOn}: ${num(open.site.sitemapUrls)} sitemap URLs, ${open.site.pagesNot200} page errors, ${open.site.productsNotInSitemap} products missing from the sitemap, average product score ${open.site.averageProductScore}`
                  : open.site?.notChecked}
              </div>
              {open.comparedWith && (
                <div className="text-[#575653]">
                  Compared with the first report ({open.comparedWith.createdAt?.slice(0, 10)}):{' '}
                  {open.comparedWith.search ? `${num(open.comparedWith.search.clicks)} clicks, ${num(open.comparedWith.search.impressions)} impressions then` : 'no Search data then'}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const Reports: React.FC = () => {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api('/api/admin/seo/overview').then((r) => setD(r.automation), (e) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  const set = async (patch: any) => {
    setError('');
    try {
      setD((await api('/api/admin/seo/automation', patch)).automation);
    } catch (e: any) {
      setError(e.message);
    }
  };
  const [running, setRunning] = useState(false);
  const [fillMsg, setFillMsg] = useState('');
  const [history, setHistory] = useState<any[] | null>(null);
  useEffect(() => {
    api('/api/admin/seo/history').then((r) => setHistory(r.rows), () => setHistory([]));
  }, [fillMsg]);
  const runFill = async () => {
    setError('');
    setFillMsg('');
    setRunning(true);
    try {
      const r = await api<{ filled: number; automation: any }>('/api/admin/seo/autofill/run', {});
      setD(r.automation);
      setFillMsg(`${r.filled} product(s) filled.`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRunning(false);
    }
  };
  return (
    <div className="space-y-3">
      <div className={card}>
        <h3 className="font-sans text-[13px] font-bold mb-2">Downloads (Excel / CSV)</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={() => downloadCsv('products')}>
            <Download className="w-3.5 h-3.5" /> Product SEO report
          </button>
          <button type="button" className={btn} onClick={() => downloadCsv('audits')}>
            <Download className="w-3.5 h-3.5" /> Technical check history
          </button>
        </div>
        <p className="mt-2 text-[#575653]">Visitors and sales: Traffic & Conversion tab. Google clicks and positions: Google Search Console. Not copied here.</p>
      </div>
      {error && <p className="p-2 bg-rose-50 border border-rose-300 text-rose-900">{error}</p>}
      {d && (
        <div className={card}>
          <h3 className="font-sans text-[13px] font-bold mb-2">Automation</h3>
          <label className="flex items-start gap-2 py-1.5">
            <input type="checkbox" className="mt-0.5 w-4 h-4" checked={d.dailyAudit} onChange={(e) => set({ dailyAudit: e.target.checked })} />
            <span>
              <b>Daily technical check</b> (about 3 AM Pakistan time; one retry after 30 minutes if it fails)
            </span>
          </label>
          <label className="flex items-start gap-2 py-1.5 border-t border-black/5">
            <input type="checkbox" className="mt-0.5 w-4 h-4" checked={d.autoFillNew} onChange={(e) => set({ autoFillNew: e.target.checked })} />
            <span>
              <b>Fill empty SEO text of new products</b> (products added since this was switched on, oldest first; days missed while the server was off are caught up; only empty fields, with the same suggestion shown in Product SEO; existing text is never replaced). Untick to pause, tick to resume.
            </span>
          </label>
          {d.autoFillNew && (
            <div className="py-1.5 border-t border-black/5 flex flex-wrap items-center gap-2">
              <button type="button" className={btn} disabled={running} onClick={runFill}>
                <Play className="w-3.5 h-3.5" /> {running ? 'Filling…' : 'Fill new products now'}
              </button>
              <span className="text-[#575653]">At most 50 per run (more waiting → another run an hour later), free rules only (no paid AI). Review them in Product SEO → "Filled by automation".</span>
              <span className="w-full">
                Waiting to be filled: <b>{Number(d.waitingForFill) || 0}</b>
                {Number(d.gaveUp) > 0 && <span className="text-rose-800"> · {d.gaveUp} skipped after 3 failed tries (see Last error)</span>}
              </span>
              {fillMsg && <span className="text-emerald-800">{fillMsg}</span>}
            </div>
          )}
          <div className="py-1.5 border-t border-black/5 text-[#575653]">
            Always on: sitemap updates itself · changed products are reported to Bing / Yandex (IndexNow) every 30 minutes, also those changed while the server was off · product feed is rebuilt on every Merchant Center visit. All schedules: below.
          </div>
          <div className="py-1.5 border-t border-black/5">
            Last automatic run: <b>{d.lastAutoRun || 'not yet'}</b>
            {d.lastAutoFill && <> · last fill: {d.lastAutoFill}</>}
            {d.lastAutoError && <div className="text-rose-800">Last error: {d.lastAutoError}</div>}
          </div>
        </div>
      )}
      <Schedules />
      <div className={card}>
        <h3 className="font-sans text-[13px] font-bold mb-2">SEO change history (last 50)</h3>
        {!history ? (
          <p className="text-[#575653]">Loading…</p>
        ) : history.length === 0 ? (
          <p className="text-[#575653]">No SEO changes yet.</p>
        ) : (
          <div className="max-h-[420px] overflow-y-auto">
            {history.map((h, i) => (
              <div key={i} className="py-1.5 border-t border-black/5 first:border-t-0">
                <div className="flex flex-wrap gap-x-2 text-[#575653]">
                  <span className="font-mono">{h.at.slice(0, 16).replace('T', ' ')}</span>
                  <span>{h.by}</span>
                  <b className="text-[#141413]">{h.action.replace(/^SEO_/, '').replace(/_/g, ' ').toLowerCase()}</b>
                </div>
                <div className="break-words">{h.details}</div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-[#575653]">Full log of every change: Security Audit Log.</p>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- panel

export const AdminSeoPanel: React.FC = () => {
  const [tab, setTab] = useState<Tab>('OVERVIEW');
  const [key, setKey] = useState(0);
  return (
    <div className="space-y-4 text-xs text-[#141413]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">
            SEO & Google <HelpDot id="admin.tab.SEO" />
          </h2>
          <p className="text-[#575653]">How products and categories look on Google, from the live store. SEO text is kept apart; names, prices and pictures are not changed here.</p>
        </div>
        <button type="button" onClick={() => setKey(key + 1)} className={btn} aria-label="Refresh">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 min-h-[36px] border font-semibold cursor-pointer ${tab === t.id ? 'bg-[#141413] text-white border-[#141413]' : 'border-black/15 bg-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div key={`${tab}-${key}`}>
        {tab === 'OVERVIEW' && <Overview />}
        {tab === 'PRODUCTS' && <Products />}
        {tab === 'CATEGORIES' && <Categories />}
        {tab === 'KEYWORDS' && <Keywords />}
        {tab === 'BLOG' && <Blog />}
        {tab === 'TECHNICAL' && <Technical />}
        {tab === 'MERCHANT' && <Merchant />}
        {tab === 'REPORTS' && <Reports />}
      </div>
    </div>
  );
};
