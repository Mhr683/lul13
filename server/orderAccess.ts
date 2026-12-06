// Who may see or act on a customer's order (tracking, chat, cancel, returns, rating, quotes):
// only the signed-in account that placed it. Nobody is let in with an order number and phone
// number alone, and a link token alone is not enough either. Orders from before login was required
// (no userId) still need a signed-in customer plus the private token from that order's e-mail.
// Store staff are checked separately by each route.

export function buyerOwns(order: any, uid: string | null | undefined, token?: string | null): boolean {
  if (!order || !uid) return false;
  if (order.userId) return order.userId === uid;
  return Boolean(token && order.orderAccessToken && token === order.orderAccessToken);
}
