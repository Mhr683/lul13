// Who may see or act on a customer's order (tracking, chat, cancel, returns, rating, quotes):
// only the signed-in account that placed it. Nobody is let in with an order number and phone
// number alone, and a link token alone is not enough either. Orders from before login was required
// (no userId) still need a signed-in customer plus the private token from that order's e-mail.
// Store staff are checked separately by each route.

// Until 18 Dec 2026 the e-mail link's token could reach analytics and ad tags in the page address
// (src/services/linkSecrets.ts now removes it first). So a token is no longer accepted once such an
// order is closed: every order without a userId was cancelled by then, and their old tokens open nothing.
const CLOSED = new Set(['CANCELLED', 'REFUNDED', 'RETURNED']);

export function buyerOwns(order: any, uid: string | null | undefined, token?: string | null): boolean {
  if (!order || !uid) return false;
  if (order.userId) return order.userId === uid;
  if (CLOSED.has(String(order.status || ''))) return false;
  return Boolean(token && order.orderAccessToken && token === order.orderAccessToken);
}
