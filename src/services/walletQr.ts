// JazzCash / Easypaisa QR payment (no gateway, no company needed): the store shows its own
// JazzCash Business / Easypaisa QR picture and wallet numbers at checkout, the customer pays from
// any bank or wallet app and enters the Transaction ID (TID). The order then waits in
// PENDING_VERIFICATION until the admin sees the money and marks it paid (same as NayaPay / Raast).

type WalletQrSettings = {
  walletQrEnabled?: boolean;
  walletQrImage?: string;
  walletJazzcashNumber?: string;
  walletEasypaisaNumber?: string;
} | null | undefined;

/** Offered at checkout only when switched on AND the customer has somewhere to send the money */
export function walletQrReady(s: WalletQrSettings): boolean {
  if (!s || s.walletQrEnabled !== true) return false;
  return Boolean(String(s.walletQrImage || '').trim() || String(s.walletJazzcashNumber || '').trim() || String(s.walletEasypaisaNumber || '').trim());
}
