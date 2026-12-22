import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Package, Plus, Search, X } from 'lucide-react';
import { MAX_BUNDLE_OFF, MAX_BUNDLE_PARTS, MAX_BUNDLE_QTY, type Bundle, type BundlePart, type BundleProduct } from '../services/bundles';
import { hasVariants, variantPrice } from '../services/productVariants';
import { formatPKR } from '../services/abstractions';
import { HelpDot } from './HelpDot';
import { Empty, Loading, Panel, chipTone, ui } from './SellerUi';

// Seller Center → Bundles: own products together at one price (server/bundles.ts, rules in src/services/bundles.ts).

type Api = <T = any>(path: string, init?: RequestInit) => Promise<T>;
export type SellerBundle = Bundle & { state: { ok: boolean; text: string; separately: number } };
type Row = BundleProduct & { primaryImage?: string; sku?: string };

/** Working, switched off, or why customers do not see it */
export const bundleChip = (b: SellerBundle): { text: string; tone: keyof typeof chipTone } =>
  b.state.ok ? { text: 'Working', tone: 'green' } : b.stoppedByStore ? { text: 'Stopped by the store', tone: 'red' } : b.active === false ? { text: 'Off', tone: 'grey' } : { text: 'Not shown now', tone: 'amber' };

export const SellerBundlesTab: React.FC<{ api: Api; showToast: (text: string) => void }> = ({ api, showToast }) => {
  const [bundles, setBundles] = useState<SellerBundle[] | null>(null);
  const [products, setProducts] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [parts, setParts] = useState<BundlePart[]>([]);
  const [find, setFind] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => {
    setFailed('');
    Promise.all([api<{ bundles: SellerBundle[] }>('/api/seller/bundles'), api<{ products: Row[] }>('/api/seller/products')])
      .then(([b, p]) => {
        setBundles(b.bundles || []);
        setProducts(p.products || []);
      })
      .catch((err) => setFailed(err.message));
  };
  useEffect(load, []);

  const byId = useMemo(() => new Map((products || []).map((p) => [p.id, p])), [products]);
  const usable = useMemo(() => (products || []).filter((p) => p.status === 'ACTIVE' && (p.productType || 'PHYSICAL') === 'PHYSICAL' && Number(p.stock) > 0), [products]);
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = usable.filter((p) => !parts.some((x) => x.productId === p.id) && words.every((w) => `${p.name} ${p.sku || ''}`.toLowerCase().includes(w))).slice(0, 6);
  const priceOf = (x: BundlePart) => {
    const p = byId.get(x.productId);
    return p ? variantPrice(Number(p.price) || 0, (p.variants || []).find((v) => v.name === x.variant)) : 0;
  };
  const separately = parts.reduce((s, x) => s + priceOf(x) * x.qty, 0);
  const wanted = Number(price) || 0;
  const save = separately - wanted;
  // One price only works when the customer's choice does not change it
  const mustChoose = (p?: Row) => Boolean(p && hasVariants(p) && p.variants!.some((v) => variantPrice(Number(p.price) || 0, v) !== variantPrice(Number(p.price) || 0, p.variants![0])));
  const change = (id: string, next: Partial<BundlePart>) => {
    setProblem('');
    setParts(parts.map((x) => (x.productId === id ? { ...x, ...next } : x)));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('new');
    setProblem('');
    try {
      const d = await api<{ bundle: SellerBundle }>('/api/seller/bundles', { method: 'POST', body: JSON.stringify({ name, price: wanted, parts }) });
      setBundles((list) => [d.bundle, ...(list || [])]);
      setName('');
      setPrice('');
      setParts([]);
      setFind('');
      showToast(`"${d.bundle.name}" is in your shop now.`);
    } catch (err: any) {
      setProblem(err.message);
    } finally {
      setBusy('');
    }
  };
  const flip = async (b: SellerBundle) => {
    setBusy(b.id);
    try {
      const on = b.active === false;
      const d = await api<{ bundle: SellerBundle }>(`/api/seller/bundles/${encodeURIComponent(b.id)}/active`, { method: 'POST', body: JSON.stringify({ on }) });
      setBundles((list) => (list || []).map((x) => (x.id === b.id ? d.bundle : x)));
      showToast(on ? `"${b.name}" is on again.` : `"${b.name}" is off.`);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };
  const remove = async (b: SellerBundle) => {
    if (!window.confirm(`Delete the bundle "${b.name}"? Your products and old orders stay as they are.`)) return;
    setBusy(b.id);
    try {
      await api(`/api/seller/bundles/${encodeURIComponent(b.id)}/delete`, { method: 'POST' });
      setBundles((list) => (list || []).filter((x) => x.id !== b.id));
      showToast('Bundle deleted.');
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy('');
    }
  };

  if (failed) return <Panel><Empty icon="⚠️" title={failed} action={<button type="button" onClick={load} className={ui.secondary}>Try again</button>} /></Panel>;
  if (!bundles || !products) return <Loading text="Loading your bundles..." />;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <Panel className="lg:col-span-6" title="New bundle" subtitle="Your own products together at one lower price. You pay for the discount." icon={<Plus className="w-4 h-4" />} help={<HelpDot id="seller.tab.BUNDLES" />}>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="bundle-find" className={ui.fieldLabel}>
              1. Choose the products ({parts.length} of {MAX_BUNDLE_PARTS})
            </label>
            {parts.length > 0 && (
              <ul className="mb-2 divide-y divide-[#EFEDE8] border border-[#E7E5DF] rounded-lg">
                {parts.map((x) => {
                  const p = byId.get(x.productId);
                  return (
                    <li key={x.productId} data-part={x.productId} className="p-2.5 flex flex-wrap items-start gap-x-3 gap-y-2">
                      {p?.primaryImage ? <img src={p.primaryImage} alt="" className="w-10 h-10 rounded-lg object-cover border border-[#E7E5DF] shrink-0" /> : <Package className="w-5 h-5 text-[#8A8780] shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold leading-snug break-words">{p?.name}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6B6963]">
                          {formatPKR(priceOf(x))}
                          <span className="inline-flex items-center border border-[#DCD9D2] rounded-lg text-[#141413]">
                            <button type="button" aria-label={`One less ${p?.name || ''}`} disabled={x.qty <= 1} onClick={() => change(x.productId, { qty: x.qty - 1 })} className="p-2.5 cursor-pointer disabled:opacity-40">
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-6 text-center text-[13px] font-semibold tabular-nums">{x.qty}</span>
                            <button type="button" aria-label={`One more ${p?.name || ''}`} disabled={x.qty >= MAX_BUNDLE_QTY} onClick={() => change(x.productId, { qty: x.qty + 1 })} className="p-2.5 cursor-pointer disabled:opacity-40">
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        </span>
                      </div>
                      <button type="button" aria-label={`Take out ${p?.name || ''}`} onClick={() => setParts(parts.filter((y) => y.productId !== x.productId))} className="p-2.5 -mt-1.5 -mr-1 shrink-0 text-rose-700 cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                      {p && hasVariants(p) && (
                        <select aria-label={`Option of ${p.name}`} value={x.variant || ''} onChange={(e) => change(x.productId, { variant: e.target.value || undefined })} className={ui.input}>
                          <option value="">{mustChoose(p) ? 'Choose one option (their prices differ)' : 'The customer chooses the option'}</option>
                          {p.variants!.map((v) => (
                            <option key={v.name} value={v.name}>
                              Only {v.name} · {formatPKR(variantPrice(Number(p.price) || 0, v))}
                            </option>
                          ))}
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {parts.length < MAX_BUNDLE_PARTS && (
              <>
                <span className="relative block">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#8A8780]" />
                  <input id="bundle-find" type="search" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or SKU of your product" className={`${ui.input} !pl-9`} />
                </span>
                {parts.length > 1 && !words.length ? null : !usable.length ? (
                  <p className="mt-2 text-[12px] text-[#6B6963]">You have no products on sale that go by courier.</p>
                ) : !hits.length ? (
                  <p className="mt-2 text-[12px] text-[#6B6963]">No product found. Only products on sale, in stock and sent by courier can be chosen.</p>
                ) : (
                  <ul className="mt-2 grid sm:grid-cols-2 gap-1.5">
                    {hits.map((p) => (
                      <li key={p.id} className="min-w-0">
                        <button
                          type="button"
                          data-pick={p.id}
                          onClick={() => {
                            setProblem('');
                            setParts([...parts, { productId: p.id, qty: 1 }]);
                            setFind('');
                          }}
                          className="w-full p-2 flex items-center gap-2.5 text-left rounded-lg border border-[#E7E5DF] hover:border-[#0E7A43] cursor-pointer"
                        >
                          {p.primaryImage ? <img src={p.primaryImage} alt="" loading="lazy" className="w-9 h-9 rounded-md object-cover shrink-0" /> : <Package className="w-5 h-5 text-[#8A8780] shrink-0" />}
                          <span className="min-w-0">
                            <span className="text-[12px] font-semibold leading-snug line-clamp-2">{p.name}</span>
                            <span className="text-[12px] text-[#6B6963]">{formatPKR(Number(p.price) || 0)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bundle-name" className={ui.fieldLabel}>
                2. Name of the bundle
              </label>
              <input id="bundle-name" type="text" required minLength={3} maxLength={60} autoComplete="off" value={name} onChange={(e) => (setProblem(''), setName(e.target.value))} placeholder="Eid gift set" className={ui.input} />
            </div>
            <div>
              <label htmlFor="bundle-price" className={ui.fieldLabel}>
                3. Price for all together (PKR)
              </label>
              <input id="bundle-price" type="number" inputMode="numeric" required min={1} step={1} value={price} onChange={(e) => (setProblem(''), setPrice(e.target.value))} className={ui.input} />
            </div>
          </div>
          {separately > 0 && (
            <p className="px-3 py-2 rounded-lg bg-[#F6F5F1] text-[12px] text-[#3A3936]">
              One by one: <strong>{formatPKR(separately)}</strong>.{' '}
              {!wanted ? (
                <>The bundle must cost between {formatPKR(Math.ceil(separately * (1 - MAX_BUNDLE_OFF)))} and {formatPKR(Math.ceil(separately) - 1)}.</>
              ) : save > 0 && wanted >= separately * (1 - MAX_BUNDLE_OFF) ? (
                <>
                  The customer saves <strong className="text-emerald-800">{formatPKR(save)}</strong> ({Math.round((save / separately) * 100)}%).
                </>
              ) : (
                <strong className="text-rose-800">The bundle must cost between {formatPKR(Math.ceil(separately * (1 - MAX_BUNDLE_OFF)))} and {formatPKR(Math.ceil(separately) - 1)}.</strong>
              )}
            </p>
          )}
          {problem && (
            <p role="alert" className="px-3 py-2 rounded-lg border bg-amber-50 border-amber-300 text-amber-950 text-[12px]">
              {problem}
            </p>
          )}
          <button type="submit" disabled={busy === 'new' || !parts.length} className={`${ui.primary} w-full`}>
            {busy === 'new' ? 'Saving...' : 'Make the bundle'}
          </button>
        </form>
      </Panel>

      <Panel className="lg:col-span-6" title="Your bundles" subtitle="Customers see them on the page of each product in them." icon={<Package className="w-4 h-4" />} flush>
        {!bundles.length ? (
          <Empty icon="🎁" title="No bundles yet" text="Put two or more products together at a lower price, so customers buy more at once." />
        ) : (
          <ul className="divide-y divide-[#EFEDE8]">
            {bundles.map((b) => {
              const chip = bundleChip(b);
              return (
                <li key={b.id} data-bundle={b.id} className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-bold text-[#141413] break-words">{b.name}</span>
                      <span className={`${ui.chip} ${chipTone[chip.tone]}`}>{chip.text}</span>
                    </div>
                    <p className="mt-1 text-[12px] text-[#6B6963] leading-snug break-words">
                      {b.parts.map((x) => `${x.qty} × ${byId.get(x.productId)?.name || 'a product no longer in your shop'}${x.variant ? ` (${x.variant})` : ''}`).join(' + ')}
                    </p>
                    <p className="text-[12px] text-[#6B6963] leading-snug">
                      <strong className="text-[#141413]">{formatPKR(b.price)}</strong>
                      {b.state.separately > b.price ? ` instead of ${formatPKR(b.state.separately)}` : ''} · in {b.usedCount || 0} {b.usedCount === 1 ? 'order' : 'orders'}
                    </p>
                    {chip.tone === 'amber' && <p className="mt-1 text-[12px] text-amber-900">{b.state.text}.</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {!b.stoppedByStore && (
                      <button type="button" disabled={busy === b.id} onClick={() => flip(b)} className={ui.secondary}>
                        {b.active === false ? 'Switch on' : 'Switch off'}
                      </button>
                    )}
                    <button type="button" disabled={busy === b.id} onClick={() => remove(b)} className={ui.danger}>
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
};
