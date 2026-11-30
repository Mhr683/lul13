import React, { useRef, useState } from 'react';
import { Copy, Check, Upload, Trash2, Download } from 'lucide-react';
import type { StoreSettings } from '../types/store';
import { useStore } from '../context/StoreContext';
import { getAuthHeaders } from '../lib/firebase';
import { walletQrReady } from '../services/walletQr';
import { HelpDot } from './HelpDot';

// JazzCash / Easypaisa QR payment (src/services/walletQr.ts):
//  - WalletQrPanel: checkout. Shows the store's QR picture and wallet numbers, the amount, and asks for the TID.
//  - WalletQrSettings: Admin → Payments. The owner uploads the QR picture from the JazzCash Business /
//    Easypaisa app and writes the numbers. Nothing here talks to JazzCash: the admin checks each payment
//    in the wallet app and marks the order paid, like NayaPay / Raast.

const CopyNumber: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center justify-between gap-2 p-2.5 bg-white border border-black/10 rounded">
      <div className="min-w-0">
        <span className="block text-[10px] text-[#787774]">{label}</span>
        <strong className="font-mono text-sm text-[#141413] select-all">{value}</strong>
      </div>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(value.replace(/[^\d+]/g, '')).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          });
        }}
        className="shrink-0 px-2.5 py-1.5 border border-black/20 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer hover:bg-[#F7F6F2]"
      >
        {done ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
        {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
};

export const WalletQrPanel: React.FC<{
  settings: StoreSettings;
  amount: string;
  tid: string;
  onTid: (v: string) => void;
  senderNumber: string;
  onSenderNumber: (v: string) => void;
}> = ({ settings, amount, tid, onTid, senderNumber, onSenderNumber }) => {
  const title = settings.walletQrTitle || settings.storeName || 'Store account';
  const qr = String(settings.walletQrImage || '').trim();
  const jazz = String(settings.walletJazzcashNumber || '').trim();
  const easy = String(settings.walletEasypaisaNumber || '').trim();
  return (
    <div className="p-5 bg-white border border-[#B91C1C]/30 rounded space-y-4 text-xs">
      <div className="flex items-center justify-between pb-1 border-b border-black/[0.06]">
        <strong className="text-xs text-[#141413]">Pay with JazzCash / Easypaisa / any bank app</strong>
        <span className="px-2 py-0.5 bg-red-100 text-red-800 font-bold text-[10px] rounded">SCAN &amp; PAY</span>
      </div>

      <div className="p-3 bg-red-50 border border-red-200 rounded text-[11px] text-red-950 flex items-center justify-between">
        <span>Amount to pay:</span>
        <strong className="font-mono text-base text-[#B91C1C] font-bold">{amount}</strong>
      </div>

      <div className={`grid gap-4 ${qr ? 'sm:grid-cols-[200px_1fr]' : ''}`}>
        {qr && (
          <div className="flex flex-col items-center gap-2">
            <img src={qr} alt={`QR code to pay ${title}`} className="w-48 h-48 object-contain bg-white border border-black/15 rounded p-1" />
            <a href={qr} download="payment-qr" target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-[#141413] flex items-center gap-1 hover:underline">
              <Download className="w-3.5 h-3.5" /> Save QR picture
            </a>
          </div>
        )}
        <div className="space-y-2">
          <div>
            <span className="text-[#787774] block text-[10px]">Account title:</span>
            <strong className="text-[#141413]">{title}</strong>
          </div>
          {jazz && <CopyNumber label="JazzCash number" value={jazz} />}
          {easy && <CopyNumber label="Easypaisa number" value={easy} />}
          <ol className="list-decimal pl-4 space-y-1 text-[11px] text-[#333333] leading-relaxed">
            {qr && <li>Open JazzCash, Easypaisa or your bank app and scan the QR code{(jazz || easy) && ', or send to the number above'}.</li>}
            {!qr && <li>Open JazzCash, Easypaisa or your bank app and send to the number above.</li>}
            <li>
              Pay exactly <strong>{amount}</strong>.
            </li>
            <li>Copy the Transaction ID (TID) from the payment message and write it below.</li>
          </ol>
          {settings.walletQrInstructions && <p className="text-[10.5px] text-[#666666]">{settings.walletQrInstructions}</p>}
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-[#141413] mb-1">
            Transaction ID (TID) <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={tid}
            onChange={(e) => onTid(e.target.value.toUpperCase())}
            placeholder="e.g. 012345678901"
            className="w-full px-3.5 py-2.5 bg-white border border-black/20 rounded font-mono text-xs focus:border-[#B91C1C] focus:ring-1 focus:ring-[#B91C1C] outline-hidden uppercase"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#141413] mb-1">Number you paid from (optional, helps us find your payment)</label>
          <input
            type="tel"
            value={senderNumber}
            onChange={(e) => onSenderNumber(e.target.value)}
            placeholder="03XX-XXXXXXX"
            className="w-full px-3.5 py-2 bg-white border border-black/20 rounded font-mono text-xs outline-hidden"
          />
        </div>
      </div>

      <div className="p-3 bg-amber-50/80 border border-amber-300 rounded text-[11px] text-amber-950 leading-relaxed">
        <strong>After you place the order:</strong> we check the payment in our account, then confirm your order. You will see it in "Track an order".
      </div>
    </div>
  );
};

// QR pictures stay sharp: at most 900 px, PNG
async function shrinkQr(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('This file is not a picture.'));
      el.src = url;
    });
    const scale = Math.min(1, 900 / img.naturalWidth, 900 / img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const field = 'w-full px-3.5 py-2.5 bg-white border-2 border-black/30 text-[#141413] font-bold focus:border-black focus:outline-none';

export const WalletQrSettings: React.FC = () => {
  const { settings, updateStoreSettings, showToast } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const ready = walletQrReady({ ...settings, walletQrEnabled: true });

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return showToast('Please choose a PNG, JPG or WebP picture (a screenshot of the QR is fine).');
    setBusy(true);
    try {
      const dataUrl = await shrinkQr(file);
      const res = await fetch('/api/media/upload', {
        method: 'POST',
        headers: { ...(await getAuthHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, filename: 'payment-qr' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || 'Could not upload the QR picture.');
      await updateStoreSettings({ walletQrImage: data.url });
      showToast('QR picture saved.');
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 bg-[#F9F9F7] border-2 border-black/20 space-y-3 rounded-xs">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold text-[#141413]">
            JazzCash / Easypaisa QR <HelpDot id="admin.settings.walletQr" />
          </span>
          <p className="text-xs text-[#141413] font-semibold mt-0.5">
            Customers scan your QR or send to your number, then enter the TID. You check the money in your app and mark the order paid.
          </p>
        </div>
        <label className="flex items-center gap-2 cursor-pointer text-xs font-bold shrink-0">
          <input
            type="checkbox"
            checked={settings.walletQrEnabled === true}
            onChange={(e) => {
              if (e.target.checked && !ready) showToast('Add the QR picture or a JazzCash / Easypaisa number first, so customers know where to pay.');
              updateStoreSettings({ walletQrEnabled: e.target.checked });
            }}
            className="rounded accent-black w-4 h-4"
          />
          <span className={settings.walletQrEnabled && ready ? 'text-emerald-700 font-bold' : 'text-[#575653]'}>
            {settings.walletQrEnabled ? (ready ? 'Active' : 'On, details missing') : 'Inactive'}
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-4 text-xs pt-2 border-t-2 border-black/10">
        <div className="flex flex-col items-center gap-2">
          {settings.walletQrImage ? (
            <img src={settings.walletQrImage} alt="Payment QR" className="w-36 h-36 object-contain bg-white border-2 border-black/15 p-1" />
          ) : (
            <div className="w-36 h-36 bg-white border-2 border-dashed border-black/25 flex items-center justify-center text-center text-[11px] text-[#575653] p-2">
              No QR picture yet
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="px-3 py-2 bg-[#141413] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" /> {busy ? 'Uploading...' : settings.walletQrImage ? 'Change QR' : 'Upload QR'}
          </button>
          {settings.walletQrImage && (
            <button
              type="button"
              disabled={busy}
              onClick={() => updateStoreSettings({ walletQrImage: '' })}
              className="text-[11px] font-semibold text-red-700 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove
            </button>
          )}
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
          <div className="sm:col-span-2">
            <label className="block text-[#141413] font-bold text-xs mb-1.5">Account title (name shown when paying)</label>
            <input type="text" value={settings.walletQrTitle || ''} onChange={(e) => updateStoreSettings({ walletQrTitle: e.target.value })} placeholder="Name on your JazzCash / Easypaisa account" className={field} />
          </div>
          <div>
            <label className="block text-[#141413] font-bold text-xs mb-1.5">JazzCash number (optional)</label>
            <input type="tel" value={settings.walletJazzcashNumber || ''} onChange={(e) => updateStoreSettings({ walletJazzcashNumber: e.target.value })} placeholder="03XXXXXXXXX" className={`${field} font-mono`} />
          </div>
          <div>
            <label className="block text-[#141413] font-bold text-xs mb-1.5">Easypaisa number (optional)</label>
            <input type="tel" value={settings.walletEasypaisaNumber || ''} onChange={(e) => updateStoreSettings({ walletEasypaisaNumber: e.target.value })} placeholder="03XXXXXXXXX" className={`${field} font-mono`} />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[#141413] font-bold text-xs mb-1.5">Extra note at checkout (optional)</label>
            <input type="text" value={settings.walletQrInstructions || ''} onChange={(e) => updateStoreSettings({ walletQrInstructions: e.target.value })} placeholder="e.g. Orders are confirmed within 2 hours after the payment is checked" className={`${field} font-semibold`} />
          </div>
        </div>
      </div>
      <p className="text-[11px] text-[#575653]">
        Shown only to customers in Pakistan, and only when it is Active and has a QR picture or a number. Orders paid this way wait in Orders under payment verification until you approve the payment.
      </p>
    </div>
  );
};
