import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Eye, History, Paintbrush, Plus, Search, X } from 'lucide-react';
import { DESIGN_LIMITS as L, SHOP_COLOURS, isPlain, readDesign, sameDesign, type ShopDesign, type ShopPageText } from '../services/shopDesign';
import type { Product } from '../types/store';
import { HelpDot } from './HelpDot';
import { SellerShopPage } from './SellerShopPage';
import { Callout, Empty, Loading, Panel, ui } from './SellerUi';

// Seller Center → Shop look: colour, welcome text, products shown first and own pages (server/shopDesign.ts, rules in
// src/services/shopDesign.ts). Nothing changes for customers before "Publish"; the preview is the real shop page.

type Api = <T = any>(path: string, init?: RequestInit) => Promise<T>;
type Row = Product & { sku?: string };
interface Saved {
  design: ShopDesign;
  at: string;
  versions: Array<{ at: string; design: ShopDesign }>;
  removedAt?: string;
  removedWhy?: string;
}

/** Names only: what stands on a page is written by the seller */
const PAGE_IDEAS = ['About us', 'Delivery and returns', 'Size guide', 'Questions'];
const when = (at: string) => new Date(at).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const SellerDesignTab: React.FC<{ api: Api; sellerId: string; showToast: (text: string) => void }> = ({ api, sellerId, showToast }) => {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [products, setProducts] = useState<Row[] | null>(null);
  const [look, setLook] = useState<ShopDesign>({});
  const [find, setFind] = useState('');
  const [failed, setFailed] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const take = (d: Saved) => {
    setSaved(d);
    setLook(d.design);
  };
  const load = () => {
    setFailed('');
    Promise.all([api<Saved>('/api/seller/shop-design'), api<{ products: Row[] }>('/api/seller/products')])
      .then(([d, p]) => {
        take(d);
        setProducts((p.products || []).map((x) => ({ ...x, sellerId })));
      })
      .catch((err) => setFailed(err.message));
  };
  useEffect(load, []);

  const change = (next: Partial<ShopDesign>) => {
    setProblem('');
    setLook((l) => ({ ...l, ...next }));
  };
  const live = useMemo(() => (products || []).filter((p) => p.status === 'ACTIVE'), [products]);
  const byId = useMemo(() => new Map((products || []).map((p) => [p.id, p])), [products]);
  const featured = look.featured || [];
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? live.filter((p) => !featured.includes(p.id) && words.every((w) => `${p.name} ${p.sku || ''}`.toLowerCase().includes(w))).slice(0, 6) : [];
  const pages = look.pages || [];
  const setPage = (i: number, next: Partial<ShopPageText>) => change({ pages: pages.map((p, k) => (k === i ? { ...p, ...next } : p)) });

  // Read as the server reads it: what the preview shows is what would be published
  const read = useMemo(() => readDesign(look, (id) => byId.has(id)), [look, byId]);
  const shown = 'design' in read ? read.design : look;
  const changed = Boolean(saved) && (!('design' in read) || !sameDesign(read.design, saved!.design));

  const publish = async () => {
    if ('error' in read) return setProblem(read.error);
    setBusy(true);
    setProblem('');
    try {
      take(await api<Saved>('/api/seller/shop-design', { method: 'POST', body: JSON.stringify({ design: read.design, at: saved?.at || '' }) }));
      showToast('Published. Customers see it within a few minutes.');
    } catch (err: any) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (failed) return <Panel><Empty icon="⚠️" title={failed} action={<button type="button" onClick={load} className={ui.secondary}>Try again</button>} /></Panel>;
  if (!saved || !products) return <Loading text="Loading the look of your shop..." />;

  const bar = (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={publish} disabled={busy || !changed} className={ui.primary}>
        <Check className="w-4 h-4" /> {busy ? 'Publishing...' : 'Publish'}
      </button>
      {changed && (
        <button type="button" onClick={() => { setLook(saved.design); setProblem(''); }} className={ui.secondary}>
          Undo my changes
        </button>
      )}
      <span className="text-[12px] text-[#6B6963]">{changed ? 'Customers do not see your changes yet.' : isPlain(saved.design) ? 'Your shop has the normal look.' : 'This is what customers see.'}</span>
      {problem && <p role="alert" className="basis-full text-[12px] font-semibold text-rose-700">{problem}</p>}
    </div>
  );

  return (
    <div className="space-y-4">
      {saved.removedAt && isPlain(saved.design) && (
        <Callout tone="warning">
          The store took your last look off on {when(saved.removedAt)}.{saved.removedWhy ? ` Reason: ${saved.removedWhy}` : ''} You find it under "Earlier looks": correct it and publish again.
        </Callout>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <Panel title="Colour and welcome" subtitle="Everything here is optional." icon={<Paintbrush className="w-4 h-4" />} help={<HelpDot id="seller.tab.DESIGN" />}>
          <div className="space-y-4">
            <fieldset>
              <legend className={ui.fieldLabel}>Colour of the buttons and lines</legend>
              <div className="flex flex-wrap gap-2">
                {[{ id: '', name: 'Normal', hex: '#141413' }, ...SHOP_COLOURS].map((c) => {
                  const on = (look.colour || '') === c.id;
                  return (
                    <label key={c.name} className={`min-h-[40px] inline-flex items-center gap-2 pl-2 pr-3 rounded-lg border text-[12px] font-semibold cursor-pointer focus-within:ring-2 focus-within:ring-[#0E7A43]/40 ${on ? 'border-[#141413] bg-[#F6F5F1]' : 'border-[#DCD9D2] bg-white'}`}>
                      <input type="radio" name="shop-colour" checked={on} onChange={() => change({ colour: c.id || undefined })} className="sr-only" />
                      <span aria-hidden="true" className="w-5 h-5 rounded-full border border-black/10 inline-flex items-center justify-center" style={{ backgroundColor: c.hex }}>
                        {on && <Check className="w-3 h-3 text-white" />}
                      </span>
                      {c.name}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div>
              <label htmlFor="look-headline" className={ui.fieldLabel}>Welcome line</label>
              <input id="look-headline" value={look.headline || ''} maxLength={L.headline} onChange={(e) => change({ headline: e.target.value })} placeholder="For example: Handmade in Multan since 1998" className={ui.input} />
            </div>
            <div>
              <label htmlFor="look-intro" className={ui.fieldLabel}>Welcome text ({(look.intro || '').length} of {L.intro})</label>
              <textarea id="look-intro" value={look.intro || ''} maxLength={L.intro} rows={4} onChange={(e) => change({ intro: e.target.value })} placeholder="What do you sell, and why do customers like it?" className={ui.input} />
            </div>
          </div>
        </Panel>

        <Panel title={`Products shown first (${featured.length} of ${L.featured})`} subtitle="They stand above all your other products, in this order.">
          <div className="space-y-3">
            {featured.length > 0 && (
              <>
                <div>
                  <label htmlFor="look-featured" className={ui.fieldLabel}>Heading above them</label>
                  <input id="look-featured" value={look.featuredTitle || ''} maxLength={L.featuredTitle} onChange={(e) => change({ featuredTitle: e.target.value })} placeholder="Our best" className={ui.input} />
                </div>
                <ul className="divide-y divide-[#EFEDE8] border border-[#E7E5DF] rounded-lg">
                  {featured.map((id, i) => {
                    const name = byId.get(id)?.name || 'A product that is not in your shop any more';
                    const move = (to: number) => {
                      const list = featured.filter((x) => x !== id);
                      list.splice(to, 0, id);
                      change({ featured: list });
                    };
                    return (
                      <li key={id} data-featured={id} className="p-2 flex items-center gap-1">
                        <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug break-words">
                          {name}
                          {byId.get(id)?.status !== 'ACTIVE' && <span className="block text-[11px] font-normal text-[#6B6963]">Not for sale now, so customers do not see it here.</span>}
                        </span>
                        <button type="button" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => move(i - 1)} className="p-2.5 cursor-pointer disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
                        <button type="button" aria-label={`Move ${name} down`} disabled={i === featured.length - 1} onClick={() => move(i + 1)} className="p-2.5 cursor-pointer disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
                        <button type="button" aria-label={`Remove ${name}`} onClick={() => change({ featured: featured.filter((x) => x !== id) })} className="p-2.5 cursor-pointer text-rose-700"><X className="w-4 h-4" /></button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {featured.length < L.featured && (
              <div>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B6963]" />
                  <input aria-label="Find a product" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a product by name or SKU" className={`${ui.input} !pl-9`} />
                </div>
                {words.length > 0 && (
                  <ul className="mt-1.5 divide-y divide-[#EFEDE8] border border-[#E7E5DF] rounded-lg bg-white">
                    {hits.map((p) => (
                      <li key={p.id}>
                        <button type="button" onClick={() => { change({ featured: [...featured, p.id] }); setFind(''); }} className="w-full min-h-[44px] px-3 py-2 flex items-center gap-2 text-left text-[13px] cursor-pointer hover:bg-[#F6F5F1]">
                          <Plus className="w-4 h-4 shrink-0 text-[#0E7A43]" /> <span className="min-w-0 break-words">{p.name}</span>
                        </button>
                      </li>
                    ))}
                    {!hits.length && <li className="px-3 py-2.5 text-[12px] text-[#6B6963]">No product found.</li>}
                  </ul>
                )}
              </div>
            )}
          </div>
        </Panel>
      </div>

      <Panel title={`Your own pages (${pages.length} of ${L.pages})`} subtitle="They open from a line of buttons on your shop page. Leave an empty line between paragraphs; a line that starts with - becomes a list." help={<HelpDot id="seller.tab.DESIGN" />}>
        <div className="space-y-3">
          {pages.map((p, i) => (
            <div key={i} data-page={i} className="p-3 border border-[#E7E5DF] rounded-lg space-y-2">
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <label htmlFor={`look-page-${i}`} className={ui.fieldLabel}>Name of the page</label>
                  <input id={`look-page-${i}`} value={p.title} maxLength={L.pageTitle} onChange={(e) => setPage(i, { title: e.target.value })} className={ui.input} />
                </div>
                <button type="button" aria-label={`Remove the page ${p.title}`} onClick={() => change({ pages: pages.filter((_, k) => k !== i) })} className={ui.danger}><X className="w-4 h-4" /> Remove</button>
              </div>
              <label htmlFor={`look-text-${i}`} className={ui.fieldLabel}>Text ({p.text.length} of {L.pageText})</label>
              <textarea id={`look-text-${i}`} value={p.text} maxLength={L.pageText} rows={6} onChange={(e) => setPage(i, { text: e.target.value })} className={ui.input} />
            </div>
          ))}
          {pages.length < L.pages && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-[#6B6963]">Add a page:</span>
              {[...PAGE_IDEAS.filter((t) => !pages.some((p) => p.title.trim().toLowerCase() === t.toLowerCase())), ''].map((t) => (
                <button key={t || 'other'} type="button" onClick={() => change({ pages: [...pages, { title: t, text: '' }] })} className={ui.secondary}>
                  <Plus className="w-3.5 h-3.5" /> {t || 'Another page'}
                </button>
              ))}
            </div>
          )}
        </div>
      </Panel>

      <Panel>{bar}</Panel>

      <Panel title="Preview" subtitle="Your shop page as customers will see it after you publish. Orders cannot be made here." icon={<Eye className="w-4 h-4" />}>
        <div data-preview className="border border-[#E7E5DF] rounded-lg overflow-hidden bg-[#FBFBF9] max-h-[80vh] overflow-y-auto">
          <SellerShopPage sellerId={sellerId} products={products} preview={shown} onSelectProduct={() => {}} onAddToCart={() => {}} onBack={() => {}} showToast={showToast} />
        </div>
      </Panel>

      {(saved.versions.length > 0 || !isPlain(saved.design)) && (
        <Panel title="Earlier looks" subtitle="Open one to see it in the preview. Customers see it only after you publish." icon={<History className="w-4 h-4" />}>
          <ul className="divide-y divide-[#EFEDE8]">
            {[...saved.versions, { at: '', design: {} as ShopDesign }].map((v) => (
              <li key={v.at || 'normal'} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                <span className="flex-1 min-w-[160px]">{v.at ? <>From {when(v.at)}{v.design.headline ? `: "${v.design.headline}"` : ''}</> : 'The normal look, without anything of your own'}</span>
                <button type="button" onClick={() => { setLook({ ...v.design, ...(v.design.featured ? { featured: v.design.featured.filter((id) => byId.has(id)) } : {}) }); setProblem(''); showToast('Opened. Look at the preview, then press Publish.'); }} className={ui.secondary}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
};
