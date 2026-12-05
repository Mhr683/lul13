import React, { useMemo, useState } from 'react';
import { Upload, Check, X, AlertTriangle, FileText, Loader2 } from 'lucide-react';
import { parseCsvRFC4180, parseNumericPrice } from '../validation/validators';
import { normalizeSource, SOURCE_APPS } from '../services/productSource';
import { allImageLinks } from '../services/sellerCsv';

// Seller Center → AI Assistant → "Supplier prices": the seller uploads the price lists (CSV) of the
// apps they buy from (HHC, Oshi, YourMart...). The server finds every product of the shop in them
// (saved source link, SKU, the same picture, the same or a clearly most similar name; descriptions and
// changed photos are not needed) and shows: supplier price + profit % = new price. Nothing changes
// until the seller presses "Apply" (server/sellerAi.ts, /api/seller/ai/supplier-prices).

type Col = { name: number; cost: number; sku: number; link: number; image: number };
type SupplierFile = { id: string; fileName: string; source: string; headers: string[]; rows: string[][]; col: Col };
type Change = { id: string; name: string; old: number; cost: number; price: number; how: string; big: boolean };
type Preview = {
  actionId: string;
  supplierRows: number;
  products: number;
  profitPercent: number;
  changes: Change[];
  unchanged: number;
  unsure: { name: string; maybe: string; score: number }[];
  notFound: string[];
  notFoundCount: number;
  withVariants: string[];
};

const PROFIT_KEY = 'seller_supplier_profit_v1';
const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');
const findCol = (headers: string[], good: RegExp, bad?: RegExp) => headers.findIndex((h) => good.test(norm(h)) && !(bad && bad.test(norm(h))));

// Which column holds what: the supplier's price is the one the seller pays (dropship / wholesale /
// cost / sale price), never the "retail" or crossed-out price when another price column exists
const guessColumns = (headers: string[]): Col => {
  let cost = findCol(headers, /dropship|reseller|wholesale|cost|trade|purchase|resale|dealer|b2b/);
  if (cost === -1) cost = findCol(headers, /sale|special|discount|offer/, /compare|old|before/);
  if (cost === -1) cost = findCol(headers, /price|rate|amount/, /compare|old|before|retail|regular|mrp|list|original|suggest|recommend/);
  if (cost === -1) cost = findCol(headers, /price|rate/);
  return {
    name: findCol(headers, /^(name|title|productname|producttitle|itemname|product)$/) !== -1
      ? findCol(headers, /^(name|title|productname|producttitle|itemname|product)$/)
      : findCol(headers, /name|title/, /category|brand|seller|vendor|shop|image|supplier|store/),
    cost,
    sku: findCol(headers, /sku|productcode|itemcode|^code$|productid|itemid|^id$/),
    link: findCol(headers, /link|url|permalink/, /image|img|photo|picture|thumb/),
    image: findCol(headers, /image|img|photo|picture|thumb/),
  };
};

const sourceFromFileName = (name: string) => {
  const s = normalizeSource(name.replace(/\.[a-z]+$/i, ''));
  return SOURCE_APPS.includes(s) ? s : '';
};

export const SupplierPriceSync: React.FC<{
  call: <T = any>(path: string, init?: RequestInit) => Promise<T>;
  onChanged: () => void;
  onClose: () => void;
}> = ({ call, onChanged, onClose }) => {
  const [files, setFiles] = useState<SupplierFile[]>([]);
  const [profit, setProfit] = useState(() => {
    try {
      return Number(localStorage.getItem(PROFIT_KEY)) || 30;
    } catch {
      return 30;
    }
  });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [result, setResult] = useState('');
  const [showAll, setShowAll] = useState(false);

  const addFiles = async (list: File[]) => {
    setError('');
    const next = [...files];
    for (const f of list) {
      if (/\.(xlsx?|ods)$/i.test(f.name)) {
        setError(`"${f.name}" is an Excel file. Open it in Excel and use File → Save As → CSV, then choose the CSV here.`);
        continue;
      }
      const { rows } = parseCsvRFC4180(await f.text());
      const body = rows.filter((r) => r.some((c) => c.trim()));
      if (body.length < 2) {
        setError(`"${f.name}" has no products (it needs column names on the first line).`);
        continue;
      }
      const headers = body[0].map((h) => h.trim());
      next.push({ id: `${Date.now()}-${Math.random()}`, fileName: f.name, source: sourceFromFileName(f.name), headers, rows: body.slice(1), col: guessColumns(headers) });
    }
    setFiles(next);
    setPreview(null);
    setResult('');
  };
  const setFile = (id: string, patch: Partial<SupplierFile>) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const rowsOut = useMemo(
    () =>
      files.flatMap((f) =>
        f.rows.map((cells) => {
          const cell = (i: number) => (i === -1 ? '' : String(cells[i] ?? '').trim());
          const cost = parseNumericPrice(cell(f.col.cost));
          return {
            name: cell(f.col.name).slice(0, 200),
            sku: cell(f.col.sku).slice(0, 80),
            link: (cell(f.col.link).match(/https?:\/\/\S+/) || [''])[0],
            images: allImageLinks(cell(f.col.image)).slice(0, 3),
            cost: isNaN(cost) ? 0 : cost,
            source: f.source,
          };
        })
      ),
    [files]
  );

  const check = async () => {
    setError('');
    setResult('');
    setPreview(null);
    const usable = rowsOut.filter((r) => r.cost > 0 && (r.name || r.sku || r.link));
    if (!usable.length) return setError('No prices found. Check that the "Supplier price" column is the right one.');
    try {
      localStorage.setItem(PROFIT_KEY, String(profit));
    } catch {}
    setBusy('check');
    try {
      const PART = 3000;
      let p: Preview | null = null;
      for (let i = 0, part = 0; i < usable.length; i += PART, part++) {
        const last = i + PART >= usable.length;
        const r = await call<any>('/api/seller/ai/supplier-prices', {
          method: 'POST',
          body: JSON.stringify({ part, last, rows: usable.slice(i, i + PART), profitPercent: profit }),
        });
        if (last) p = r;
      }
      setPreview(p);
      setSkip(new Set((p?.changes || []).filter((c) => c.big).map((c) => c.id)));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  const apply = async () => {
    if (!preview) return;
    setBusy('apply');
    setError('');
    try {
      const r = await call<{ updated: number; skipped: { name?: string; reason: string }[]; costsSaved: number }>('/api/seller/ai/supplier-prices/apply', {
        method: 'POST',
        body: JSON.stringify({ actionId: preview.actionId, skip: [...skip] }),
      });
      setResult(
        `✓ ${r.updated} price(s) changed. Supplier price saved for ${r.costsSaved} product(s).${r.skipped.length ? ` ${r.skipped.length} skipped: ${r.skipped.slice(0, 3).map((s) => `${s.name || ''} (${s.reason})`).join('; ')}` : ''}`
      );
      setPreview(null);
      onChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  const chosen = preview ? preview.changes.filter((c) => !skip.has(c.id)).length : 0;
  const colSelect = (f: SupplierFile, key: keyof Col, label: string) => (
    <label className="flex flex-col gap-0.5 text-[11px] text-[#575653] min-w-0">
      {label}
      <select
        value={f.col[key]}
        onChange={(e) => setFile(f.id, { col: { ...f.col, [key]: Number(e.target.value) } })}
        className="px-2 py-1 rounded border border-[#DCD9D2] text-xs text-[#141413] bg-white min-w-0"
      >
        <option value={-1}>— none —</option>
        {f.headers.map((h, i) => (
          <option key={i} value={i}>
            {h || `Column ${i + 1}`}
            {f.rows[0]?.[i] ? ` (e.g. ${String(f.rows[0][i]).slice(0, 24)})` : ''}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-bold">Supplier prices → my prices</div>
          <p className="text-xs text-[#575653] mt-0.5">
            Upload the price list (CSV) from HHC, Oshi, YourMart or any supplier. Each of your products is found in it, and its price becomes the supplier's price + your profit. You see everything before it changes.
          </p>
        </div>
        <button type="button" onClick={onClose} className="p-1 rounded hover:bg-black/5 cursor-pointer" aria-label="Close">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 1. files */}
      <div className="space-y-2">
        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[#0E7A43] text-[#0E7A43] font-semibold text-xs cursor-pointer hover:bg-emerald-50">
          <Upload className="w-4 h-4" /> Choose supplier file(s) (CSV)
          <input
            type="file"
            multiple
            accept=".csv,.tsv,.txt,text/csv,text/plain,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              addFiles(Array.from(e.target.files || []));
              e.target.value = '';
            }}
          />
        </label>
        {files.map((f) => (
          <div key={f.id} className="border border-[#E7E5DF] rounded-lg p-3 space-y-2 bg-[#FBFBF9]">
            <div className="flex items-center gap-2 justify-between">
              <div className="flex items-center gap-1.5 min-w-0 text-xs font-semibold">
                <FileText className="w-4 h-4 shrink-0" />
                <span className="truncate">{f.fileName}</span>
                <span className="text-[#575653] font-normal shrink-0">· {f.rows.length} rows</span>
              </div>
              <button type="button" onClick={() => setFiles((fs) => fs.filter((x) => x.id !== f.id))} className="text-[#575653] hover:text-black cursor-pointer" aria-label="Remove file">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-[11px] text-[#575653]">
                Supplier
                <select value={f.source} onChange={(e) => setFile(f.id, { source: e.target.value })} className="px-2 py-1 rounded border border-[#DCD9D2] text-xs text-[#141413] bg-white">
                  <option value="">Not sure</option>
                  {SOURCE_APPS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              {colSelect(f, 'cost', 'Supplier price (what you pay) *')}
              {colSelect(f, 'name', 'Product name')}
              {colSelect(f, 'sku', 'SKU / code')}
              {colSelect(f, 'link', 'Product link')}
              {colSelect(f, 'image', 'Picture link')}
            </div>
            {f.col.cost === -1 && <p className="text-[11px] text-rose-700">Choose the column with the price you pay the supplier.</p>}
          </div>
        ))}
      </div>

      {/* 2. profit */}
      {files.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-0.5 text-[11px] text-[#575653]">
            My profit (%)
            <input
              type="number"
              min={0}
              max={300}
              value={profit}
              onChange={(e) => setProfit(Math.max(0, Math.min(300, Number(e.target.value) || 0)))}
              className="w-24 px-2 py-1.5 rounded border border-[#DCD9D2] text-sm text-[#141413]"
            />
          </label>
          <p className="text-xs text-[#575653] pb-1.5">
            Supplier Rs 100 → your price Rs {Math.round(100 * (1 + profit / 100))}
          </p>
          <button
            type="button"
            disabled={!!busy || files.some((f) => f.col.cost === -1)}
            onClick={check}
            className="ml-auto px-4 py-2 bg-[#141413] text-white rounded-lg font-bold text-xs flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            {busy === 'check' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Check my products
          </button>
        </div>
      )}

      {error && <p className="text-xs text-rose-700">{error}</p>}
      {result && <p className="text-xs text-emerald-700 font-semibold">{result}</p>}

      {/* 3. preview */}
      {preview && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              ['Price changes', preview.changes.length],
              ['Already right', preview.unchanged],
              ['Not sure', preview.unsure.length],
              ['Not in the file(s)', preview.notFoundCount],
            ].map(([l, n]) => (
              <div key={l as string} className="border border-[#E7E5DF] rounded-lg p-2">
                <div className="text-lg font-black">{n}</div>
                <div className="text-[11px] text-[#575653]">{l}</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[#575653]">
            {preview.supplierRows} supplier rows checked against your {preview.products} products · profit {preview.profitPercent}%. Products marked ⚠ change by more than half; they are unticked, so tick them only if the new price is right.
          </p>

          {preview.changes.length > 0 && (
            <div className="border border-[#E7E5DF] rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 bg-[#F4F3EF] text-xs font-semibold">
                <span>
                  {chosen} of {preview.changes.length} ticked
                </span>
                <span className="flex gap-3">
                  <button type="button" className="underline cursor-pointer" onClick={() => setSkip(new Set())}>
                    Tick all
                  </button>
                  <button type="button" className="underline cursor-pointer" onClick={() => setSkip(new Set(preview.changes.map((c) => c.id)))}>
                    Untick all
                  </button>
                </span>
              </div>
              <ul className="divide-y divide-[#EEECE7] max-h-80 overflow-y-auto">
                {(showAll ? preview.changes : preview.changes.slice(0, 150)).map((c) => (
                  <li key={c.id} className="px-3 py-2 flex items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={!skip.has(c.id)}
                      onChange={(e) =>
                        setSkip((s) => {
                          const n = new Set(s);
                          if (e.target.checked) n.delete(c.id);
                          else n.add(c.id);
                          return n;
                        })
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate">
                        {c.big && <AlertTriangle className="inline w-3.5 h-3.5 text-amber-600 mr-1 -mt-0.5" />}
                        {c.name}
                      </div>
                      <div className="text-[#575653]">
                        Rs {c.old.toLocaleString()} → <strong className="text-[#141413]">Rs {c.price.toLocaleString()}</strong> · supplier Rs {c.cost.toLocaleString()} · found by {c.how}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              {!showAll && preview.changes.length > 150 && (
                <button type="button" className="w-full py-2 text-xs underline cursor-pointer" onClick={() => setShowAll(true)}>
                  Show all {preview.changes.length}
                </button>
              )}
            </div>
          )}

          {preview.unsure.length > 0 && (
            <details className="border border-amber-200 bg-amber-50 rounded-lg p-3 text-xs">
              <summary className="font-semibold cursor-pointer">Not sure ({preview.unsure.length}): left as they are</summary>
              <ul className="mt-2 space-y-1 max-h-48 overflow-y-auto">
                {preview.unsure.map((u, i) => (
                  <li key={i}>
                    <strong>{u.name}</strong> — maybe “{u.maybe}” ({u.score}% alike)
                  </li>
                ))}
              </ul>
            </details>
          )}
          {preview.notFoundCount > 0 && (
            <details className="border border-[#E7E5DF] rounded-lg p-3 text-xs">
              <summary className="font-semibold cursor-pointer">Not in the file(s) ({preview.notFoundCount}): left as they are</summary>
              <ul className="mt-2 space-y-0.5 max-h-48 overflow-y-auto text-[#454441]">
                {preview.notFound.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
                {preview.notFoundCount > preview.notFound.length && <li>…and {preview.notFoundCount - preview.notFound.length} more</li>}
              </ul>
            </details>
          )}
          {preview.withVariants.length > 0 && (
            <p className="text-[11px] text-[#575653]">
              {preview.withVariants.length} product(s) have colours / sizes with their own prices; change those in the product form: {preview.withVariants.slice(0, 5).join(', ')}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={!!busy || (!chosen && !preview.changes.length && !preview.unchanged)}
              onClick={apply}
              className="px-4 py-2 bg-[#0E7A43] text-white rounded-lg font-bold text-xs flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              {busy === 'apply' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Apply {chosen} new price(s)
            </button>
            <button type="button" onClick={() => setPreview(null)} className="px-4 py-2 rounded-lg border border-[#DCD9D2] text-xs cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
