// Regression test: picture links in CSV image cells (src/services/sellerCsv.ts). Nine live products got
// a picture link that does not exist because links were cut at the first comma or space.
// Run: node --import tsx scripts/csv-image-link-test.ts
import { allImageLinks, firstImageLink } from '../src/services/sellerCsv';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const pass = JSON.stringify(got) === JSON.stringify(want);
  if (!pass) failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `  —  got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};
const M = 'https://admin.example.pk/media/';

eq('comma inside an Amazon-style picture name is kept', firstImageLink(`${M}613X7HlqGwL._AC_UF1000,1000_QL80_.jpg`), `${M}613X7HlqGwL._AC_UF1000,1000_QL80_.jpg`);
eq('spaces inside a picture name become %20', firstImageLink(`${M}Screenshot 2024-11-22 at 10.27.55 AM.png`), `${M}Screenshot%202024-11-22%20at%2010.27.55%20AM.png`);
eq('two links separated by a comma', allImageLinks(`${M}a.jpg, ${M}b.png`), [`${M}a.jpg`, `${M}b.png`]);
eq('two links separated by a space', allImageLinks(`${M}a.jpg ${M}b.png`), [`${M}a.jpg`, `${M}b.png`]);
eq('links separated by | and ;', allImageLinks(`${M}a.jpg|${M}b.webp;${M}c.jpeg`), [`${M}a.jpg`, `${M}b.webp`, `${M}c.jpeg`]);
eq('query string after the picture ending is kept', firstImageLink(`${M}a.jpg?v=2,${M}b.jpg`), `${M}a.jpg?v=2`);
eq('link without a picture ending stops at the first space', firstImageLink('https://cdn.example.com/img/12345 other text'), 'https://cdn.example.com/img/12345');
eq('http becomes https', firstImageLink('http://example.com/a.jpg'), 'https://example.com/a.jpg');
eq('a file name only (no link) gives no link', firstImageLink('suit-01.jpg'), '');
eq('empty cell', allImageLinks(''), []);
eq('Google Drive share link becomes a direct picture link', firstImageLink('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing'), 'https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345');

console.log(failed ? `\n${failed} CSV picture link test(s) failed.` : '\nAll CSV picture link tests passed.');
process.exit(failed ? 1 : 0);
