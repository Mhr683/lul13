// The e-mail a seller gets about a new order of their shop. server.ts sends it when the order is placed, or once
// a card order is paid. It never holds the customer's name, phone, e-mail, address, notes or typed-in options:
// a seller sees of these only what Seller Center shows, and when it shows it (sellerSafeOrder in marketplace.ts).
//
// email_logs/seller-order-<order id> is both the record and the claim: created before anything is sent, so one order
// is told once, also after a restart or when the payment is reported twice. Its status says what happened:
// SENDING -> SENT / FAILED / SKIPPED (with the reason). The day's limit is in src/services/mailBudget.ts.

const ITEMS_SHOWN = 20;

const rs = (n: unknown) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const line = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Where the e-mail goes, or why not; null = not an order to tell about (yet) */
export function newOrderMailTo(order: any, seller: any, storeOwnerEmail: string): { to: string } | { skip: string } | null {
  if (['CANCELLED', 'QUOTE_REQUESTED'].includes(order?.status)) return null;
  if (order?.paymentMethod === 'CARD' && order?.paymentStatus !== 'PAID') return null;
  const to = String(seller?.ownerEmail || '').trim();
  if (!to.includes('@')) return { skip: 'The shop has no e-mail address' };
  if (seller.orderEmailsOff === true) return { skip: 'Switched off by the seller' };
  if (to.toLowerCase() === String(storeOwnerEmail || '').trim().toLowerCase()) return { skip: 'Same address as the store owner, who gets the full order e-mail' };
  return { to };
}

export function newOrderMail(order: any, storeName: string) {
  const items: any[] = Array.isArray(order.items) ? order.items : [];
  const pieces = items.reduce((n, i) => n + (Number(i.quantity) || 0), 0);
  const bullets = items
    .slice(0, ITEMS_SHOWN)
    .map((i) => `${line(i.name, 140)}${i.variant ? ` (${line(i.variant, 60)})` : ''}: ${Number(i.quantity) || 1} × ${rs(i.price)}`);
  if (items.length > ITEMS_SHOWN) bullets.push(`aur ${items.length - ITEMS_SHOWN} cheezein`);
  const payment =
    order.paymentStatus === 'PAID'
      ? 'Payment: customer online de chuka hai.'
      : order.paymentStatus === 'PENDING_VERIFICATION'
        ? 'Payment: customer ne online bheji hai, store abhi usay check kar raha hai.'
        : order.paymentMethod === 'COD'
          ? 'Payment: cash on delivery (parcel milne par).'
          : 'Payment: abhi baqi hai.';
  const next = ['PENDING_CONFIRMATION', 'PENDING'].includes(order.status) ? '"✓ Accept order" dabayein' : 'agla qadam dabayein';
  return {
    subject: `🛍️ Naya order ${line(order.orderNumber, 30)}: ${pieces} piece, ${rs(order.total)} | ${storeName}`,
    title: 'Aap ki dukaan par naya order aaya hai',
    color: 'emerald' as const,
    paragraphs: [
      `Order number: ${line(order.orderNumber, 30)}. Customer ka kul bill ${rs(order.total)} hai${Number(order.shippingFee) > 0 ? ` (delivery ${rs(order.shippingFee)} shamil)` : ''}.`,
      payment,
      `Seller Center mein "Orders" khol kar ${next}. Customer ki delivery ki maloomat bhi wahin hain.`,
      'Yeh e-mail har naye order par aati hai. Band karni ho to Seller Center ke "Orders" mein "E-mail me about every new order" ka tick hata dein.',
    ],
    bullets,
    button: 'Order kholein',
  };
}

export type NewOrderMail = ReturnType<typeof newOrderMail>;

export function createSellerOrderMailer(d: {
  adminDb: FirebaseFirestore.Firestore;
  /** The store's own goods have no seller to tell */
  houseSellerId: () => string;
  sellerOf: (uid: string) => Promise<any>;
  storeName: () => string;
  /** The address the store owner's order e-mails go to */
  storeOwnerEmail: () => string;
  /** Sends and writes the result into email_logs/<logId> */
  send: (to: string, seller: any, mail: NewOrderMail, order: any, logId: string) => Promise<{ success: boolean; error?: string }>;
}) {
  return async (order: any): Promise<void> => {
    const sellerId = String(order?.sellerId || '');
    if (!sellerId || sellerId === d.houseSellerId() || !order.id) return;
    try {
      const seller = await d.sellerOf(sellerId);
      const who = newOrderMailTo(order, seller, d.storeOwnerEmail());
      if (!who) return;
      const mail = newOrderMail(order, d.storeName());
      const logId = `seller-order-${order.id}`;
      const now = new Date().toISOString();
      const entry = { type: 'ORDER_PLACED_SELLER', orderId: String(order.id), recipient: 'to' in who ? who.to : '', subject: mail.subject, createdAt: now, timestamp: now };
      try {
        await d.adminDb
          .collection('email_logs')
          .doc(logId)
          .create('skip' in who ? { ...entry, status: 'SKIPPED', errorMessage: who.skip } : { ...entry, status: 'SENDING' });
      } catch (err: any) {
        // 6 = already there: this order was told (or skipped) before
        if (err?.code === 6) return;
        // Not written, so the claim is missing; the same key at the e-mail service still stops a second e-mail for a day
        console.warn('[order mail] log entry not written:', err?.message);
      }
      if ('skip' in who) return;
      const r = await d.send(who.to, seller, mail, order, logId);
      if (!r.success) console.warn('[order mail] not sent to the seller:', order.orderNumber, r.error);
    } catch (err: any) {
      console.error('[order mail] not sent to the seller:', order?.orderNumber, err?.message);
    }
  };
}
