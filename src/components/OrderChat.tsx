import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageCircle, Send, Lock, ShieldCheck, X, ArrowLeft, Check, CheckCheck } from 'lucide-react';
import { auth } from '../lib/firebase';
import { useOff } from '../services/functionSwitches';

// Chat between the customer and the seller of one order (server/orderChat.ts). Open while the order
// runs, read-only once it is finished. Phone numbers, e-mails and links are refused by the server.

type ChatMessage = { id: string; from: 'CUSTOMER' | 'SELLER'; text: string; at: string; mine: boolean; ai?: boolean };
type ChatView = { open: boolean; sellerName: string; customerName: string; messages: ChatMessage[]; unread?: number; available?: boolean; aiOn?: boolean; theyReadAt?: string | null };

type Props =
  | { mode: 'customer'; orderNumber: string; token: string }
  | { mode: 'seller'; orderId: string; customerName: string; unread?: number; onRead?: () => void };

const POLL_MS = 20_000;
/** Orders whose chat already opened by itself on this page load */
const autoOpenedOrders = new Set<string>();
const when = (iso: string) => new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

async function call(path: string, body?: unknown, method = body ? 'POST' : 'GET') {
  await auth.authStateReady();
  const t = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Could not reach the store. Please try again.'), { code: data?.code });
  return data;
}

export const OrderChat: React.FC<Props> = (p) => {
  // The store can close writing for customers or sellers, and the AI's answers (Admin → Control)
  const noWriting = useOff(p.mode === 'customer' ? 'store.orderChat' : 'seller.chat');
  const noAi = useOff('seller.chatAi');
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<ChatView | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (markRead: boolean) => {
      try {
        const d =
          p.mode === 'customer'
            ? await call('/api/order-chat', { orderNumber: p.orderNumber, token: p.token, markRead })
            : await call(`/api/seller/order-chat/${encodeURIComponent(p.orderId)}`);
        // The server counts what was unread before this look; once read here it is none
        setChat(p.mode === 'customer' && markRead ? { ...d, unread: 0 } : d);
        if (p.mode === 'seller' && markRead) p.onRead?.();
        // The bell drops the seller's message once it is read here
        if (p.mode === 'customer' && markRead && Number(d?.unread) > 0) window.dispatchEvent(new Event('my-orders-changed'));
      } catch {
        /* keep the last view */
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.mode, p.mode === 'customer' ? p.orderNumber : p.orderId]
  );

  // Customer: look once to know whether the order has a chat and unread replies
  useEffect(() => {
    if (p.mode === 'customer') load(false);
  }, [load, p.mode]);

  // The seller wrote and the customer has not read it: open the chat straight away
  const autoOpened = useRef(false);
  useEffect(() => {
    // Only one copy opens by itself when the same order shows twice (tracking page + modal)
    if (p.mode === 'customer' && !autoOpened.current && Number(chat?.unread) > 0 && !autoOpenedOrders.has(p.orderNumber)) {
      autoOpened.current = true;
      autoOpenedOrders.add(p.orderNumber);
      setOpen(true);
    }
  }, [chat?.unread, p.mode]);

  // While the chat is open: refresh now and then (only when the page is visible)
  useEffect(() => {
    if (!open) return;
    load(true);
    const t = setInterval(() => document.visibilityState === 'visible' && load(true), POLL_MS);
    return () => clearInterval(t);
  }, [open, load]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat?.messages.length, open]);

  if (p.mode === 'customer' && (!chat || chat.available === false)) return null;

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setError('');
    try {
      const d =
        p.mode === 'customer'
          ? await call('/api/order-chat/send', { orderNumber: p.orderNumber, token: p.token, text: t })
          : await call(`/api/seller/order-chat/${encodeURIComponent(p.orderId)}`, { text: t });
      setChat((c) => ({ ...(c || ({} as ChatView)), ...d }));
      setText('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const other = p.mode === 'customer' ? chat?.sellerName || 'the seller' : p.customerName.split(/\s+/)[0] || 'the customer';
  const unread = p.mode === 'customer' ? chat?.unread || 0 : p.unread || 0;

  // Customer: a clear button, and the chat opens as its own full panel (side drawer on big
  // screens, the whole screen on phones) like the big shops do
  if (p.mode === 'customer') {
    const last = chat?.messages[chat.messages.length - 1];
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full flex items-center gap-3 p-3.5 rounded-xl border border-line bg-white text-left cursor-pointer hover:border-emerald-600 hover:shadow-sm transition"
        >
          <span className="relative w-10 h-10 shrink-0 rounded-full bg-emerald-600 text-white flex items-center justify-center">
            <MessageCircle className="w-5 h-5" />
            {unread > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-3xs font-bold flex items-center justify-center ring-2 ring-white">{unread}</span>}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-ink truncate">Chat with {other}</span>
            <span className={`block text-xs truncate ${unread > 0 ? 'text-rose-700 font-semibold' : 'text-mute'}`}>
              {unread > 0
                ? `${unread} new message${unread > 1 ? 's' : ''}${last && !last.mine ? `: ${last.text}` : ''}`
                : last
                ? `${last.mine ? 'You: ' : ''}${last.text}`
                : chat?.open === false
                ? 'Chat closed for this order'
                : 'Ask about size, colour or delivery'}
            </span>
          </span>
          <span className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold">{unread > 0 ? 'Read' : 'Open'}</span>
        </button>
        {open && (
          <ChatPanel title={other} subtitle={`Order ${p.orderNumber}`} onClose={() => setOpen(false)}>
            <Notice who="customer" />
            <Messages listRef={listRef} chat={chat} mode="customer" tall />
            {noWriting ? <WritingClosed /> : <Composer chat={chat} text={text} setText={setText} send={send} busy={busy} error={error} big />}
          </ChatPanel>
        )}
      </>
    );
  }

  // Seller: stays inline in the order card of Seller Center
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-950 text-xs font-bold cursor-pointer hover:bg-emerald-100"
      >
        <MessageCircle className="w-4 h-4" />
        <span className="flex-1 text-left">Chat with {other}</span>
        {unread > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-3xs flex items-center justify-center">{unread} new</span>}
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-emerald-300 bg-white text-xs overflow-hidden">
      <div className="px-3 py-2 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2">
        <MessageCircle className="w-4 h-4 text-emerald-800" />
        <strong className="flex-1 text-emerald-950">Order chat with {other}</strong>
        <button type="button" onClick={() => setOpen(false)} className="text-emerald-900 font-semibold cursor-pointer">
          Close
        </button>
      </div>
      {chat && !noAi && (
        <label className="px-3 py-1.5 bg-violet-50 border-b border-violet-100 text-2xs text-violet-950 flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={chat.aiOn !== false}
            onChange={async (e) => {
              const on = e.target.checked;
              setChat((c) => (c ? { ...c, aiOn: on } : c));
              try {
                await call('/api/seller/order-chat-ai', { on });
              } catch {
                setChat((c) => (c ? { ...c, aiOn: !on } : c));
              }
            }}
            className="accent-violet-700"
          />
          <span>
            <strong>🤖 AI replies when I am away</strong> (order status, tracking, how to cancel; never bank details, never cancels). It waits 30 min after you write.
          </span>
        </label>
      )}
      <Notice who="seller" />
      <Messages listRef={listRef} chat={chat} mode="seller" />
      {noWriting ? <WritingClosed /> : <Composer chat={chat} text={text} setText={setText} send={send} busy={busy} error={error} />}
    </div>
  );
};

/* ---------- pieces shared by the customer panel and the seller box ---------- */

const WritingClosed: React.FC = () => (
  <div className="px-3 sm:px-4 py-3 border-t border-line text-xs text-mute flex items-center gap-1.5 shrink-0 bg-white">
    <Lock className="w-3.5 h-3.5 shrink-0" /> The order chat is closed for now. Please contact the store with the help button.
  </div>
);

const Notice: React.FC<{ who: 'customer' | 'seller' }> = ({ who }) => (
  <div className="px-3 sm:px-4 py-2 bg-page border-b border-line text-2xs text-mute flex items-start gap-1.5 shrink-0">
    <ShieldCheck className="w-3.5 h-3.5 mt-px shrink-0 text-emerald-700" />
    <span>
      Phone numbers, e-mails and links are not allowed here. Keep the deal on Anokha so your {who === 'customer' ? 'order and money stay' : 'order and payout stay'} protected.
    </span>
  </div>
);

const seenAt = (chat: ChatView, at: string) => Boolean(chat.theyReadAt && Date.parse(chat.theyReadAt) >= Date.parse(at));

/** ✓ sent, ✓✓ seen; the last of my messages also says it in words */
const Ticks: React.FC<{ seen: boolean; last: boolean }> = ({ seen, last }) => (
  <span className={`inline-flex items-center gap-0.5 font-semibold ${seen ? 'text-sky-200' : 'text-emerald-100/80'}`} title={seen ? 'Seen' : 'Sent'}>
    {seen ? <CheckCheck className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
    {last && <span>{seen ? 'Seen' : 'Sent'}</span>}
  </span>
);

const Messages: React.FC<{ listRef: React.RefObject<HTMLDivElement | null>; chat: ChatView | null; mode: 'customer' | 'seller'; tall?: boolean }> = ({ listRef, chat, mode, tall }) => {
  const lastMine = chat ? chat.messages.map((x) => x.mine).lastIndexOf(true) : -1;
  return (
    <div ref={listRef} className={`${tall ? 'flex-1 min-h-0 p-4 space-y-3' : 'max-h-72 p-3 space-y-2'} overflow-y-auto bg-mist text-xs`}>
      {!chat ? (
        <p className="text-mute">Loading...</p>
      ) : chat.messages.length === 0 ? (
        <div className={tall ? 'h-full flex flex-col items-center justify-center text-center gap-2 text-mute px-6' : 'text-mute'}>
          {tall && <MessageCircle className="w-10 h-10 text-emerald-600/40" />}
          <p className={tall ? 'text-sm' : ''}>
            {mode === 'customer' ? 'Ask the seller anything about this order: size, colour, when it ships...' : 'No messages yet. Say hello or ask the customer to confirm the order details.'}
          </p>
        </div>
      ) : (
        chat.messages.map((m, i) => (
          <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] sm:max-w-[80%] px-3 py-2 rounded-2xl whitespace-pre-line break-words ${tall ? 'text-[13.5px] leading-snug' : ''} ${m.mine ? 'bg-emerald-700 text-white rounded-br-sm' : 'bg-white border border-line rounded-bl-sm text-ink'}`}>
              {m.ai && (
                <div className={`mb-0.5 text-3xs font-bold ${m.mine ? 'text-emerald-100' : 'text-violet-700'}`}>
                  {mode === 'seller' ? '🤖 AI replied for you' : `🤖 Auto-reply from ${chat.sellerName}`}
                </div>
              )}
              {m.text}
              <div className={`mt-0.5 text-3xs flex items-center gap-1.5 ${m.mine ? 'text-emerald-100 justify-end' : 'text-mute'}`}>
                {when(m.at)}
                {m.mine && <Ticks seen={seenAt(chat, m.at)} last={i === lastMine} />}
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
};

const Composer: React.FC<{
  chat: ChatView | null;
  text: string;
  setText: (t: string) => void;
  send: () => void;
  busy: boolean;
  error: string;
  big?: boolean;
}> = ({ chat, text, setText, send, busy, error, big }) =>
  chat && !chat.open ? (
    <div className="px-3 sm:px-4 py-3 border-t border-line text-xs text-mute flex items-center gap-1.5 shrink-0 bg-white">
      <Lock className="w-3.5 h-3.5" /> This order is finished, so the chat is closed.
    </div>
  ) : (
    <div className={`${big ? 'p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]' : 'p-2'} border-t border-line space-y-1.5 shrink-0 bg-white text-xs`}>
      {error && <p className="px-1 text-rose-700 font-semibold">{error}</p>}
      <div className="flex gap-2 items-end">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={big ? 2 : 1}
          maxLength={500}
          placeholder="Write a message..."
          className={`flex-1 px-3 py-2 border border-line-2 resize-none focus:outline-none focus:border-emerald-600 ${big ? 'rounded-xl text-[15px] sm:text-sm' : 'rounded-lg text-[13px]'}`}
        />
        <button
          type="button"
          onClick={send}
          disabled={busy || !text.trim()}
          aria-label="Send"
          className={`${big ? 'h-11 px-4 rounded-xl gap-1.5 text-sm font-semibold' : 'px-3 self-stretch rounded-lg'} bg-emerald-700 text-white disabled:opacity-50 cursor-pointer flex items-center`}
        >
          <Send className="w-4 h-4" />
          {big && <span className="hidden sm:inline">Send</span>}
        </button>
      </div>
    </div>
  );

/** The customer's chat as its own panel: full screen on phones, a drawer on the right on bigger screens */
const ChatPanel: React.FC<{ title: string; subtitle: string; onClose: () => void; children: React.ReactNode }> = ({ title, subtitle, onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={`Chat with ${title}`}>
      <div className="absolute inset-0 bg-black/40 hidden sm:block" onClick={onClose} />
      <div className="absolute inset-y-0 right-0 w-full sm:w-[420px] lg:w-[460px] h-[100dvh] bg-white shadow-2xl flex flex-col">
        <div className="px-3 sm:px-4 py-3 border-b border-line flex items-center gap-3 shrink-0 bg-white">
          <button type="button" onClick={onClose} aria-label="Back" className="sm:hidden p-1.5 -ml-1 rounded-full hover:bg-black/5 cursor-pointer">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="w-10 h-10 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0">
            {(title.trim()[0] || 'S').toUpperCase()}
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-ink truncate">{title}</div>
            <div className="text-2xs text-mute truncate">{subtitle}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close chat" className="hidden sm:flex p-2 rounded-full hover:bg-black/5 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
};
