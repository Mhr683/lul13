import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Check, ChevronDown, History, MessageCircleQuestion, ShoppingBag } from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatPKR } from '../services/abstractions';
import { ProductImage } from './ProductImage';
import { ProductRatingBadge } from './SellerRating';
import type { Product } from '../types/store';
import { formatMoney } from '../services/currency';
import { hasOpenQuestionOn, markQuestionSeen, myQuestions, rememberQuestion } from '../services/myQuestions';
import { productPath, spaClick } from '../services/storeLinks';
import { controlled, useOff } from '../services/functionSwitches';

// Product page extras (server side: server/productExtras.ts):
//   - "Tell me when it's back" for out-of-stock products
//   - Customer questions & answers (a tab on the product page)
//   - "Frequently bought together" from real checkouts (same-category fallback)
//   - "Recently viewed", kept only in this browser (no server, no database reads)

const canBuy = (p: Product) =>
  p.status === 'ACTIVE' && Number(p.stock) > 0 && !(p as any).adminHidden && !(p as any).suspendedHidden && !(p as any).delisted;

// ---------------------------------------------------------------- recently viewed

const RECENT_KEY = 'store_recently_viewed_v1';
const RECENT_MAX = 12;
const RECENT_OPEN_KEY = 'store_recently_viewed_open_v1';

const readRecent = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
};

/** The products this browser opened most recently (newest first) */
export function useRecentlyViewed() {
  const [ids, setIds] = useState<string[]>(readRecent);
  const remember = (id: string) =>
    setIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, RECENT_MAX);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  const clear = () => {
    setIds([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {}
  };
  return { ids, remember, clear };
}

const MiniCard: React.FC<{ p: Product; onSelect: (p: Product) => void; extra?: React.ReactNode }> = ({ p, onSelect, extra }) => (
  <div className="bg-white border border-line hover:border-ink transition-colors flex flex-col rounded-card">
    {/* a real link to the product's page (a click opens it inside the store, as before) */}
    <a href={productPath(p.id)} onClick={spaClick(() => onSelect(p))} className="block text-left cursor-pointer">
      <div className="aspect-square bg-mist overflow-hidden">
        <ProductImage src={p.primaryImage} alt={p.name} category={p.category} className="w-full h-full object-cover" />
      </div>
      <div className="p-2.5 space-y-1">
        <div className="text-xs font-semibold text-ink line-clamp-2 min-h-[2.5em]">{p.name}</div>
        <ProductRatingBadge rating={p.rating} reviewCount={p.reviewCount} size={10} />
        <div className="text-sm font-mono tabular-nums font-bold text-ink">{formatMoney(p.price)}</div>
      </div>
    </a>
    {extra}
  </div>
);

export const RecentlyViewedStrip: React.FC<{
  ids: string[];
  products: Product[];
  onSelect: (p: Product) => void;
  excludeId?: string;
  onClear?: () => void;
}> = ({ ids, products, onSelect, excludeId, onClear }) => {
  const list = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return ids
      .filter((id) => id !== excludeId)
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p && p.status === 'ACTIVE'))
      .slice(0, 6);
  }, [ids, products, excludeId]);
  // A closed bar by default (small pictures only); opens into a short list. The choice is kept on this device.
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(RECENT_OPEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setOpen((v) => {
      try {
        localStorage.setItem(RECENT_OPEN_KEY, v ? '0' : '1');
      } catch {}
      return !v;
    });
  };
  if (!list.length) return null;
  return (
    <section className="bg-white border border-line rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 pr-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2.5 text-left cursor-pointer hover:bg-black/[0.02]"
        >
          <History className="w-4 h-4 text-brand shrink-0" />
          <span className="text-sm font-semibold text-ink whitespace-nowrap">Recently viewed</span>
          {!open && (
            <span className="flex -space-x-2 min-w-0 overflow-hidden" aria-hidden="true">
              {list.slice(0, 4).map((p) => (
                <span key={p.id} className="w-7 h-7 rounded-full border-2 border-white bg-mist overflow-hidden shrink-0">
                  <ProductImage src={p.primaryImage} alt="" category={p.category} className="w-full h-full object-cover" />
                </span>
              ))}
            </span>
          )}
          <ChevronDown className={`w-4 h-4 ml-auto text-soft shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && onClear && (
          <button type="button" onClick={onClear} className="text-xs text-soft underline hover:text-ink cursor-pointer shrink-0">
            Clear
          </button>
        )}
      </div>
      {open && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 border-t border-line p-1.5">
          {list.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onSelect(p)}
                className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left cursor-pointer hover:bg-mist"
              >
                <span className="w-11 h-11 rounded-lg bg-mist overflow-hidden shrink-0 border border-line">
                  <ProductImage src={p.primaryImage} alt="" category={p.category} className="w-full h-full object-cover" />
                </span>
                <span className="flex-1 min-w-0 text-[13px] text-ink leading-snug line-clamp-2">{p.name}</span>
                <span className="shrink-0 text-[13px] font-bold text-ink">{formatMoney(p.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

// ---------------------------------------------------------------- back in stock

const ALERT_KEY = 'store_stock_alerts_v1';
const alertedIds = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(ALERT_KEY) || '[]');
  } catch {
    return [];
  }
};

const BackInStockFormOpen: React.FC<{ productId: string; defaultEmail?: string; shopBackOn?: string }> = ({ productId, defaultEmail = '', shopBackOn }) => {
  const [email, setEmail] = useState(defaultEmail);
  const [done, setDone] = useState(() => alertedIds().includes(productId));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setDone(alertedIds().includes(productId));
    setError('');
  }, [productId]);
  useEffect(() => {
    if (defaultEmail && !email) setEmail(defaultEmail);
  }, [defaultEmail]);

  if (done) {
    return (
      <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs flex items-center gap-2 rounded-btn">
        <Check className="w-4 h-4 shrink-0" /> We will email you as soon as {shopBackOn ? 'the shop opens again' : 'this product is back in stock'}.
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(productId)}/stock-alert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not save. Please try again.');
      try {
        localStorage.setItem(ALERT_KEY, JSON.stringify([productId, ...alertedIds().filter((x) => x !== productId)].slice(0, 100)));
      } catch {}
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="p-3 bg-amber-50 border border-amber-300 space-y-2 rounded-btn">
      <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
        <Bell className="w-4 h-4" /> {shopBackOn ? 'Get an email when the shop opens again' : 'Out of stock: get an email when it is back'}
      </div>
      <div className="flex gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email address"
          className="flex-1 min-w-0 px-3 py-2 border border-line-2 bg-white text-sm focus:border-black focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          className="px-4 py-2 bg-brand text-white text-xs font-bold disabled:opacity-50 cursor-pointer rounded-btn"
        >
          {sending ? '...' : 'Notify me'}
        </button>
      </div>
      {error && <p className="text-xs text-rose-700 font-semibold">{error}</p>}
      <p className="text-2xs text-amber-900">One email only, when stock arrives. We do not share your email.</p>
    </form>
  );
};

// ---------------------------------------------------------------- bought together

const pairsCache = new Map<string, { id: string; count: number }[]>();

const BoughtTogetherOpen: React.FC<{
  product: Product;
  products: Product[];
  onSelect: (p: Product) => void;
  onAdd: (p: Product) => void;
}> = ({ product, products, onSelect, onAdd }) => {
  const [pairs, setPairs] = useState<{ id: string; count: number }[] | null>(() => pairsCache.get(product.id) || null);

  useEffect(() => {
    const cached = pairsCache.get(product.id);
    setPairs(cached || null);
    if (cached) return;
    let live = true;
    fetch(`/api/products/${encodeURIComponent(product.id)}/bought-together`)
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d?.products) ? d.products : [];
        pairsCache.set(product.id, list);
        if (live) setPairs(list);
      })
      .catch(() => live && setPairs([]));
    return () => {
      live = false;
    };
  }, [product.id]);

  const { list, fromOrders } = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    const bought = (pairs || [])
      .map((x) => byId.get(x.id))
      .filter((p): p is Product => Boolean(p && canBuy(p)));
    if (bought.length >= 2) return { list: bought.slice(0, 4), fromOrders: true };
    // Not enough real orders yet: popular products from the same category
    const seen = new Set([product.id, ...bought.map((p) => p.id)]);
    const similar = products
      .filter((p) => !seen.has(p.id) && canBuy(p) && p.category === product.category)
      .sort(
        (a, b) =>
          Number(Boolean(b.bestSeller)) - Number(Boolean(a.bestSeller)) ||
          (Number(b.reviewCount) || 0) - (Number(a.reviewCount) || 0) ||
          (Number(b.likes) || 0) - (Number(a.likes) || 0)
      );
    return { list: [...bought, ...similar].slice(0, 4), fromOrders: bought.length > 0 };
  }, [pairs, products, product.id, product.category]);

  if (pairs === null || !list.length) return null;
  const total = list.reduce((s, p) => s + Number(p.price || 0), 0);

  return (
    <section className="pt-10 border-t border-line space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-display font-bold text-ink">
            {fromOrders ? 'Frequently bought together' : 'You may also like'}
          </h2>
          <p className="text-xs text-soft">
            {fromOrders ? 'Customers who bought this also bought these.' : `More from ${product.category}.`}
          </p>
        </div>
        {list.length > 1 && (
          <button
            type="button"
            onClick={() => list.forEach((p) => onAdd(p))}
            className="px-4 py-2.5 bg-brand text-white text-xs font-bold flex items-center gap-2 cursor-pointer hover:bg-brand-2 rounded-btn"
          >
            <ShoppingBag className="w-4 h-4" /> Add all {list.length} · {formatMoney(total)}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {list.map((p) => (
          <MiniCard
            key={p.id}
            p={p}
            onSelect={onSelect}
            extra={
              <button
                type="button"
                onClick={() => onAdd(p)}
                className="m-2.5 mt-0 py-1.5 border border-ink text-2xs font-bold hover:bg-ink hover:text-white cursor-pointer rounded-btn"
              >
                Add to bag
              </button>
            }
          />
        ))}
      </div>
    </section>
  );
};

// ---------------------------------------------------------------- questions & answers

type PublicQuestion = { id: string; question: string; customerName: string; answer: string; answeredBy: string; createdAt: string; answeredAt?: string };
const questionsCache = new Map<string, PublicQuestion[]>();

export const ProductQuestions: React.FC<{ productId: string; onCount?: (n: number) => void }> = ({ productId, onCount }) => {
  const closed = useOff('store.questions');
  const [list, setList] = useState<PublicQuestion[] | null>(() => questionsCache.get(productId) || null);
  const [question, setQuestion] = useState('');
  const [name, setName] = useState(() => auth.currentUser?.displayName || '');
  const [email, setEmail] = useState(() => auth.currentUser?.email || '');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [emailed, setEmailed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSent(false);
    setError('');
    // A question this phone asked here is waiting for its answer: the list is read fresh
    const cached = hasOpenQuestionOn(productId) ? undefined : questionsCache.get(productId);
    setList(cached || null);
    if (cached) {
      onCount?.(cached.length);
      return;
    }
    let live = true;
    fetch(`/api/products/${encodeURIComponent(productId)}/questions`)
      .then((r) => r.json())
      .then((d) => {
        const qs: PublicQuestion[] = Array.isArray(d?.questions) ? d.questions : [];
        questionsCache.set(productId, qs);
        // The customer sees their own answer here, so no separate notice is needed for it
        const mine = new Set(myQuestions().map((m) => m.id));
        qs.forEach((q) => mine.has(q.id) && markQuestionSeen(q.id));
        if (live) {
          setList(qs);
          onCount?.(qs.length);
        }
      })
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [productId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : '';
      const res = await fetch(`/api/products/${encodeURIComponent(productId)}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ question: question.trim(), name: name.trim(), email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not send. Please try again.');
      // This phone remembers the question, so the customer is told when it is answered
      if (data?.id) rememberQuestion(String(data.id), productId);
      setEmailed(Boolean(data?.emailed));
      setQuestion('');
      setSent(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      {list === null ? (
        <p className="text-xs text-soft">Loading questions...</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-soft">No questions yet. Ask the first one below.</p>
      ) : (
        <ul className="divide-y divide-black/[0.06]">
          {list.map((q) => (
            <li key={q.id} className="py-3 space-y-1.5 text-sm">
              <p className="text-ink">
                <strong className="text-brand">Q:</strong> {q.question}
              </p>
              <p className="text-2xs text-mute">
                {q.customerName} · {new Date(q.createdAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
              <p className="pl-3 border-l-2 border-brand text-soft whitespace-pre-line">
                <strong className="text-brand">A ({q.answeredBy === 'SELLER' ? 'Seller' : 'Store'}):</strong> {q.answer}
              </p>
            </li>
          ))}
        </ul>
      )}

      {sent ? (
        <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs flex items-center gap-2 rounded-btn">
          <Check className="w-4 h-4 shrink-0" /> Thank you! Your question was sent to the seller. When they answer, you will see a
          notice in the app{emailed ? ' and get an email' : ''}, and the answer will show here.
        </div>
      ) : closed ? null : (
        <form onSubmit={submit} className="p-4 bg-page border border-line space-y-2.5 rounded-btn">
          <div className="text-sm font-semibold text-ink flex items-center gap-1.5">
            <MessageCircleQuestion className="w-4 h-4 text-brand" /> Ask a question about this product
          </div>
          <textarea
            required
            minLength={5}
            maxLength={600}
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Is the size true to fit? Does it come with a warranty?"
            className="w-full px-3 py-2 border border-line-2 bg-white text-sm focus:border-black focus:outline-none"
          />
          <div className="grid sm:grid-cols-2 gap-2">
            <input
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="px-3 py-2 border border-line-2 bg-white text-sm focus:border-black focus:outline-none"
            />
            <input
              type="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email to get the answer (optional)"
              className="px-3 py-2 border border-line-2 bg-white text-sm focus:border-black focus:outline-none"
            />
          </div>
          {error && <p className="text-xs text-rose-700 font-semibold">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-2xs text-mute">Only your first name is shown. Your email stays private.</p>
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-2 bg-brand text-white text-xs font-bold disabled:opacity-50 cursor-pointer rounded-btn"
            >
              {sending ? 'Sending...' : 'Send question'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export const BackInStockForm = controlled('store.stockAlerts', BackInStockFormOpen);

export const BoughtTogether = controlled('store.boughtTogether', BoughtTogetherOpen);
