// Who may still send an e-mail today. The free plan of Resend has 100 e-mails a day (UTC day) and 3,000 a month for
// everything together, so the last part is kept for sign-in codes: without them nobody gets into Admin, Seller Center
// or the checkout. Resend tells the used numbers with every answer (x-resend-daily-quota / x-resend-monthly-quota,
// other programs with the same account included); until the first answer the day's email_logs are counted.

export const MAILS_A_DAY = 100;
export const MAILS_A_MONTH = 3000;
/** Sellers' new-order e-mails: at most this many a day over the whole store (Seller Center rings for every order anyway) */
export const SELLER_ORDER_MAILS_A_DAY = 30;

const CODES = new Set(['LOGIN_CHECK', 'SIGN_IN_CODE', 'SIGN_IN_USE_PASSWORD', 'CHECKOUT_EMAIL_CODE', 'SELLER_PAYOUT_CODE']);
const CAN_DO_WITHOUT = new Set(['ABANDONED_CART', 'FOLLOWED_SHOP_NEW_PRODUCTS', 'ORDER_PLACED_SELLER']);
/** Part of the quota that may be used up before e-mails of this kind stop; codes are never stopped here */
export const shareOf = (type: string) => (CODES.has(type) ? Infinity : CAN_DO_WITHOUT.has(type) ? 0.6 : 0.85);
export const isCode = (type: string) => CODES.has(type);
/** When an e-mail that was held back may be tried again: ten minutes into the next UTC day */
export const nextMailDay = (now = Date.now()) => new Date((Math.floor(now / 86_400_000) + 1) * 86_400_000 + 10 * 60_000).toISOString();

export function createMailBudget(now: () => number = Date.now) {
  const today = () => new Date(now()).toISOString().slice(0, 10);
  let day = '';
  let used = 0;
  let month = 0;
  let sellerOrders = 0;
  let skipped = 0;
  let failed = 0;
  let told = false;
  /** Resend names a daily number only on the free plan; a paid plan has no daily limit */
  let paid = false;
  const roll = () => {
    if (today() === day) return;
    day = today();
    // The month's number comes again with the first answer of the day
    used = month = sellerOrders = skipped = failed = 0;
    told = false;
  };
  return {
    /** The day so far from email_logs, after a restart of the server */
    startWith: (logs: Array<{ status?: string; type?: string; limitReached?: boolean }>) => {
      roll();
      const sent = logs.filter((l) => l.status === 'SENT');
      used = Math.max(used, sent.length);
      sellerOrders = Math.max(sellerOrders, sent.filter((l) => l.type === 'ORDER_PLACED_SELLER').length);
      skipped = Math.max(skipped, logs.filter((l) => l.limitReached === true).length);
      failed = Math.max(failed, logs.filter((l) => l.status === 'FAILED').length);
    },
    /** null = send it (and it is counted at once); otherwise the reason it is not sent */
    take: (type: string): string | null => {
      roll();
      const share = shareOf(type);
      let why: string | null = null;
      if (!paid && used >= MAILS_A_DAY * share) why = `${used} of ${MAILS_A_DAY} e-mails of today are used; the rest is kept for ${share < 0.85 ? 'codes and customers' : 'sign-in codes'}`;
      else if (!paid && month >= MAILS_A_MONTH * share) why = `${month} of ${MAILS_A_MONTH} e-mails of this month are used; the rest is kept for ${share < 0.85 ? 'codes and customers' : 'sign-in codes'}`;
      else if (type === 'ORDER_PLACED_SELLER' && sellerOrders >= SELLER_ORDER_MAILS_A_DAY) why = `${SELLER_ORDER_MAILS_A_DAY} order e-mails to sellers went out today, the most in one day`;
      if (why) {
        skipped++;
        return why;
      }
      used++;
      if (type === 'ORDER_PLACED_SELLER') sellerOrders++;
      return null;
    },
    /** What Resend answered; the higher of its number and ours counts */
    answered: (type: string, ok: boolean, headers: Record<string, string> | null | undefined, errorName = '') => {
      roll();
      if (!ok) {
        used = Math.max(0, used - 1);
        failed++;
        if (type === 'ORDER_PLACED_SELLER') sellerOrders = Math.max(0, sellerOrders - 1);
        if (errorName === 'daily_quota_exceeded') {
          used = Math.max(used, MAILS_A_DAY);
          paid = false;
        }
        if (errorName === 'monthly_quota_exceeded') month = Math.max(month, MAILS_A_MONTH);
      }
      const d = Number(headers?.['x-resend-daily-quota']);
      const m = Number(headers?.['x-resend-monthly-quota']);
      if (Number.isFinite(d) && d > 0) {
        used = Math.max(used, d);
        told = true;
        paid = false;
      }
      if (Number.isFinite(m) && m > 0) {
        month = m;
        if (ok && !(d > 0)) paid = true;
      }
    },
    state: () => {
      roll();
      return { day, used, month, sellerOrders, skipped, failed, paid, fromResend: told };
    },
  };
}

/** One budget for the whole server */
export const mailBudget = createMailBudget();
