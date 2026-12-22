// Supplier names, links and cost prices never stay in the public product and order documents (customers can read those): what is
// found there is moved to product_private and order_private, which only the store team can read.
// Until 2026-12-21 every start of the server read all products and all orders for this. Now the products are looked through in the
// server's own copy (no question to the database), at the start and once a day; the orders are read once a week.
import { FieldValue } from 'firebase-admin/firestore';
import { hasProductPrivateFields, orderItemsHavePrivateFields, PRODUCT_PRIVATE_FIELDS, splitOrderItemsPrivate, splitProductPrivate } from '../src/services/privateData';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const WEEK = 7 * DAY;

export interface PrivateMoverDeps {
  adminDb: FirebaseFirestore.Firestore;
  /** The server's copy of the products as they are in the database */
  products: () => Record<string, any>[];
  ready: () => boolean;
  /** Most of the free day is used: reading all orders can wait */
  mustWait: () => boolean;
}

export function createPrivateMover(d: PrivateMoverDeps) {
  const note = () => d.adminDb.collection('counters').doc('private_mover');

  /** The copy only says where to look: what is moved comes from the document as it is now */
  const moveProducts = async () => {
    let moved = 0;
    for (const { id } of d.products().filter(hasProductPrivateFields)) {
      const ref = d.adminDb.collection('products').doc(String(id));
      moved += await d.adminDb.runTransaction(async (tx) => {
        const now = (await tx.get(ref)).data();
        if (!now || !hasProductPrivateFields(now)) return 0;
        const { privateData } = splitProductPrivate({ ...now, id: ref.id });
        tx.set(d.adminDb.collection('product_private').doc(ref.id), { ...privateData, updatedAt: new Date().toISOString() }, { merge: true });
        tx.update(ref, Object.fromEntries(PRODUCT_PRIVATE_FIELDS.map((k) => [k, FieldValue.delete()])));
        return 1;
      });
    }
    return moved;
  };

  const moveOrders = async () => {
    const last = Date.parse(String((await note().get()).data()?.ordersAt || '')) || 0;
    if (Date.now() - last < WEEK || d.mustWait()) return 0;
    let moved = 0;
    for (const { ref } of (await d.adminDb.collection('orders').get()).docs.filter((o) => orderItemsHavePrivateFields(o.data().items))) {
      moved += await d.adminDb.runTransaction(async (tx) => {
        const items = (await tx.get(ref)).data()?.items;
        if (!orderItemsHavePrivateFields(items)) return 0;
        const { publicItems, privateItems } = splitOrderItemsPrivate(items);
        tx.set(d.adminDb.collection('order_private').doc(ref.id), { orderId: ref.id, items: privateItems, updatedAt: new Date().toISOString() }, { merge: true });
        tx.update(ref, { items: publicItems });
        return 1;
      });
    }
    await note().set({ ordersAt: new Date().toISOString() }, { merge: true });
    return moved;
  };

  const look = async () => {
    const products = await moveProducts();
    const orders = await moveOrders();
    if (products || orders) console.log(`[private data] moved the supplier data of ${products} products and ${orders} orders out of the public documents`);
    return { products, orders };
  };

  return {
    look,
    /** One minute after the start (the copy has caught up with the database by then), then once a day */
    start: () => {
      const round = async () => {
        if (!d.ready()) return void setTimeout(round, 5 * MIN).unref?.();
        await look().catch((err: any) => console.error('[private data] failed:', err?.message));
      };
      setTimeout(round, MIN).unref?.();
      setInterval(round, DAY).unref?.();
    },
  };
}
