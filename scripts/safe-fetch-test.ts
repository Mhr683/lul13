// Regression test: server/safeFetch.ts refuses private / internal addresses (SSRF).
// Run: node --import tsx scripts/safe-fetch-test.ts
import { assertPublicUrl, isPrivateAddress } from '../server/safeFetch';

let failed = 0;
const check = (name: string, pass: boolean) => {
  if (!pass) failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
};
const refused = async (url: string) => assertPublicUrl(url).then(() => false, () => true);

for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.3.4', '172.31.255.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1', '224.0.0.1']) {
  check(`private address ${ip}`, isPrivateAddress(ip));
}
for (const ip of ['8.8.8.8', '104.16.1.1', '172.32.0.1', '2606:4700::1111']) check(`public address ${ip}`, !isPrivateAddress(ip));

check('cloud metadata URL refused', await refused('http://169.254.169.254/opc/v2/instance/'));
check('localhost refused', await refused('http://localhost:3000/api/health'));
check('loopback IP refused', await refused('http://127.0.0.1:3000/'));
check('IPv6 loopback refused', await refused('http://[::1]/'));
check('*.internal refused', await refused('http://metadata.google.internal/'));
check('file: refused', await refused('file:///etc/passwd'));
check('user:pass@ refused', await refused('https://a:b@example.com/x.jpg'));
check('not a URL refused', await refused('nonsense'));
check('public IP literal allowed', !(await refused('https://8.8.8.8/x.jpg')));

console.log(failed ? `\n${failed} safe-fetch test(s) failed.` : '\nAll safe-fetch tests passed.');
process.exit(failed ? 1 : 0);
