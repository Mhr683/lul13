// Account settings of a seller: payout account, business details, shop holiday (src/services/vendorRules.ts,
// src/services/shopBreak.ts, server/shopBreak.ts). Asks nobody.
//   npx tsx scripts/seller-settings-test.ts
import { checkPayout, idNumberProblem, lastFour, legacyBankOf, maskedPayout } from '../src/services/vendorRules';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { asSeen, breakOf, createShopBreaks } from '../server/shopBreak';
import { addDays, breakState, checkBreak, dayText, isDay, pkDay, soldOutText } from '../src/services/shopBreak';

let faults = 0;
const check = (name: string, ok: boolean, seen: unknown = '') => {
  if (!ok) faults++;
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${name}${ok ? '' : `  (${JSON.stringify(seen)})`}`);
};

const good = checkPayout({ method: 'PK_BANK', accountHolder: 'Test Owner', bankName: 'MCB', accountNumber: 'pk36 scbl 0000 0011 2345 6702' }, true, 'Test Owner');
check('a Pakistani IBAN with spaces is taken and cleaned', !good.problems.length && good.payout.accountNumber === 'PK36SCBL0000001123456702', good);
check('a wrong digit is found', checkPayout({ method: 'PK_BANK', accountHolder: 'Test Owner', bankName: 'MCB', accountNumber: 'PK36SCBL0000001123456703' }, true, 'Test Owner').problems.length > 0);
check('without a bank or a number nothing is taken', checkPayout({ method: 'PK_BANK', accountHolder: 'Test Owner' }, true, 'Test Owner').problems.length >= 2);
check('a made-up method is refused', checkPayout({ method: 'CASH_IN_HAND', accountHolder: 'x' }, true, 'Test Owner').problems.length > 0);
check('nothing at all is refused, not a crash', checkPayout(undefined, true).problems.length > 0 && checkPayout('x', false).problems.length > 0);
check('the older fields follow the new account', (() => { const b = legacyBankOf(good.payout); return b.accountNumber === 'PK36SCBL0000001123456702' && b.accountTitle === 'Test Owner' && b.bankName === 'MCB'; })(), legacyBankOf(good.payout));
const m = maskedPayout(good.payout);
check('the account is shown with its last four signs only', Boolean(m) && m!.number.endsWith('6702') && !JSON.stringify(m).includes('00000011'), m);
check('an old shop without a payout record shows its old fields', maskedPayout(undefined, { bankName: 'HBL', accountTitle: 'Old Owner', accountNumber: '01234567890123' })?.number.endsWith('0123') === true);
check('no account = nothing', maskedPayout(undefined, {}) === null && lastFour('') === '', [maskedPayout(undefined, {}), lastFour('')]);
check('ID number: 13 digits in Pakistan', !idNumberProblem('35202-1234567-1', true) && Boolean(idNumberProblem('35202-123', true)));
check('ID number elsewhere: 5 to 30 letters, digits and dashes', !idNumberProblem('AB-12345', false) && !idNumberProblem('A'.repeat(30), false) && ['AB12', 'A'.repeat(31), 'AB 12345', 'ab12345', 'AB12345!', 'ÄB12345', ''].every((id) => Boolean(idNumberProblem(id, false))));

const t = '2027-01-05';
check('today is the day in Pakistan, not in London', pkDay(Date.parse('2027-01-04T19:30:00Z')) === '2027-01-05' && pkDay(Date.parse('2027-01-04T18:59:00Z')) === '2027-01-04');
check('days that do not exist', !isDay('2027-02-30') && !isDay('2027-2-3') && !isDay('') && !isDay(null) && isDay('2028-02-29'));
check('over the end of a year', addDays('2026-12-30', 3) === '2027-01-02');
check('closed from the first day, open on the day it comes back', breakState({ from: t, backOn: '2027-01-08' }, '2027-01-04') === 'PLANNED' && breakState({ from: t, backOn: '2027-01-08' }, t) === 'NOW' && breakState({ from: t, backOn: '2027-01-08' }, '2027-01-07') === 'NOW' && breakState({ from: t, backOn: '2027-01-08' }, '2027-01-08') === 'NONE');
check('broken data is no break', breakState({ from: 'x', backOn: 'y' } as any, t) === 'NONE' && breakState(null, t) === 'NONE');
const fail = (b: unknown) => 'error' in checkBreak(b, t);
check('yesterday, no end, end before the start, too long, too far ahead', fail({ from: '2027-01-04', backOn: '2027-01-08' }) && fail({ from: t }) && fail({ from: t, backOn: t }) && fail({ from: t, backOn: addDays(t, 61) }) && fail({ from: addDays(t, 91), backOn: addDays(t, 95) }));
const longest = checkBreak({ from: t, backOn: addDays(t, 60), note: '  a   b  ' }, t);
check('60 days are fine, the line is tidied', 'value' in longest && longest.value.note === 'a b', longest);
check('no first day = from today', (() => { const x = checkBreak({ backOn: '2027-01-08' }, t); return 'value' in x && x.value.from === t; })());
check('what the button says', soldOutText({}) === 'Sold out' && soldOutText({ shopBackOn: '2027-01-08' }) === 'Back on 8 January' && dayText('rubbish') === '');

// The break begins and ends by itself (made-up database and clock)
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-break-'));
  const day = (d: string, h = '03:00:00') => Date.parse(`${d}T${h}Z`);
  const realNow = Date.now;
  let now = day('2027-01-04');
  Date.now = () => now;
  const shops: Record<string, any> = { a: { shopName: 'Shop A', shopBreak: { from: t, backOn: '2027-01-08', note: 'Eid' } }, b: { shopName: 'Shop B' } };
  let reads = 0, writes = 0, down = false, wait = false;
  const seen: string[] = [];
  const list = { select: () => list, limit: () => list, get: async () => { reads++; return { docs: Object.entries(shops).filter(([, s]) => s.shopBreak).map(([id, s]) => ({ id, data: () => structuredClone(s) })) }; } };
  const adminDb: any = { collection: () => ({ where: () => list, doc: (id: string) => ({ update: async () => { if (down) throw new Error('no database'); writes++; delete shops[id].shopBreak; } }) }) };
  const make = () => createShopBreaks({
    adminDb, dir, requireSeller: () => undefined, forgetSeller: () => undefined, onChange: () => void seen.push('change'), onOpen: (id) => void seen.push(`open ${id}`),
    notice: async (id, _name, title) => void seen.push(`${id}: ${title}`), audit: () => undefined, contactReason: () => null, mustWait: () => wait,
  });
  const goods = { id: 'p', sellerId: 'a', stock: 7, variants: [{ name: 'Red', stock: 7 }] } as any;
  const s = make();
  await s.look();
  check('before the first day customers can buy', asSeen(goods) === goods && !breakOf('a') && !seen.length, seen);
  now = day(t, '00:00:00') - 5 * 3_600_000;
  await s.look();
  const shut = asSeen(goods);
  check('it closes at midnight in Pakistan: no stock, no option, the day to come back', shut.stock === 0 && shut.variants[0].stock === 0 && shut.shopBackOn === '2027-01-08' && seen.join() === 'change', [shut, seen]);
  check('the real stock and other shops stay as they are', goods.stock === 7 && goods.variants[0].stock === 7 && asSeen({ ...goods, sellerId: 'b' }).stock === 7);
  for (let i = 0; i < 5; i++) await s.look();
  check('the look every minute costs nothing', reads === 1 && writes === 0 && seen.length === 1, [reads, writes, seen]);
  wait = true;
  make();
  check('a start without the database knows the break from the disk', asSeen(goods).stock === 0 && reads === 1);
  wait = false;
  now = day('2027-01-08', '00:00:00') - 5 * 3_600_000;
  down = true;
  const warn = console.warn;
  console.warn = () => undefined;
  await s.look();
  console.warn = warn;
  check('on its day the shop is open, even when the database does not answer', asSeen(goods).stock === 7 && Boolean(shops.a.shopBreak) && seen.join() === 'change,change', seen);
  down = false;
  await s.look();
  await s.look();
  check('then it is taken off the record once, and the seller hears about it once', !shops.a.shopBreak && writes === 1 && seen.join() === 'change,change,open a,a: Your shop is open again', [writes, seen]);
  Date.now = realNow;
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(faults ? `\n${faults} WRONG` : '\nALL OK');
process.exit(faults ? 1 : 0);
