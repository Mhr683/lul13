// Regression test for the seller sign-up checks (src/services/vendorRules.ts): tax numbers, IBANs and
// SWIFT codes as sellers really type them. Run: node --import tsx scripts/seller-signup-test.ts
import { checkVendorApplication } from '../src/services/vendorRules';

const base = {
  sellerType: 'BUSINESS',
  countryCode: 'PK',
  shopName: 'Test Shop',
  ownerName: 'Test Owner',
  businessName: 'Test Business',
  phone: '03001234567',
  city: 'Lahore',
  address: 'Shop 1, Main Road, Lahore',
  idNumber: '35202-1234567-1',
  warehouseCity: 'Lahore',
};
const pkIban = (iban: string, swift = '') => ({ method: 'IBAN', accountHolder: 'Test Owner', iban, swift });
const pkBank = (accountNumber: string) => ({ method: 'PK_BANK', accountHolder: 'Test Owner', bankName: 'MCB', accountNumber });

let failed = 0;
const expect = (name: string, body: any, ok: boolean, problem?: RegExp) => {
  const r: any = checkVendorApplication({ ...base, ...body });
  const pass = r.ok === ok && (!problem || (!r.ok && r.problems.some((p: string) => problem.test(p))));
  if (!pass) failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `  —  ${JSON.stringify(r.ok ? r.app.payout : r.problems)}`}`);
};

expect('NTN with a colon and a dash is accepted', { taxId: 'NTN: 1234567-8', payout: pkBank('01234567890123') }, true);
expect('3-character tax number is accepted (same as the form)', { taxId: '123', payout: pkBank('01234567890123') }, true);
expect('business without a tax number is refused', { taxId: '', payout: pkBank('01234567890123') }, false, /required for businesses/);
expect('PK IBAN with spaces and dashes is accepted', { taxId: '1234567', payout: pkIban('PK36-SCBL 0000 0011 2345 6702') }, true);
expect('PK IBAN with a digit missing says how long it should be', { taxId: '1234567', payout: pkBank('PK36SCBL000000112345670') }, false, /PK \+ 22/);
expect('wrong SWIFT of a seller in Pakistan is left out, not an error', { taxId: '1234567', payout: pkIban('PK36SCBL0000001123456702', 'MCB-Lahore') }, true);
expect(
  'wrong SWIFT abroad is refused with an example',
  { countryCode: 'AE', phone: '501234567', idNumber: '784-1234-1234567-1', taxId: '100123456700003', payout: pkIban('AE070331234567890123456', 'XX') },
  false,
  /EBILAEAD/
);
expect('short local account number is refused', { taxId: '1234567', payout: pkBank('12345') }, false, /at least 8 digits/);

console.log(failed ? `\n${failed} seller sign-up test(s) failed.` : '\nAll seller sign-up tests passed.');
process.exit(failed ? 1 : 0);
