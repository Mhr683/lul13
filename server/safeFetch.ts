// Fetching a web address that a seller, an admin or an import file gave us (product pictures).
// The address, and every address it redirects to, must be a public internet server: never this
// computer, the home/office network, or a cloud server's private metadata address (169.254.169.254
// hands out the server's own credentials on Oracle, Google and AWS). Stops server-side request
// forgery (SSRF).
import dns from 'dns/promises';
import net from 'net';

function privateV4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast and reserved
  );
}

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return privateV4(ip);
  if (!net.isIPv6(ip)) return true;
  const v = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (mapped) return privateV4(mapped[1]);
  return (
    v === '::' || v === '::1' ||
    v.startsWith('fc') || v.startsWith('fd') || // unique local
    /^fe[89ab]/.test(v) || // link-local
    v.startsWith('ff') || // multicast
    v.startsWith('64:ff9b:') // NAT64 can reach IPv4 private ranges
  );
}

/** Throws unless the URL is http(s) and its host resolves only to public addresses. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('Bad address');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Only http and https addresses');
  if (u.username || u.password) throw new Error('Addresses with a user name are not allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error('Private address');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true, verbatim: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error('Private address');
  return u;
}

/** fetch() for outside addresses: checks the address and each redirect (at most 4). */
export async function safeFetch(raw: string, init: RequestInit = {}): Promise<Response> {
  let url = raw;
  for (let hop = 0; hop <= 4; hop++) {
    await assertPublicUrl(url);
    const res = await fetch(url, { ...init, redirect: 'manual' });
    if (res.status < 300 || res.status > 399) return res;
    const next = res.headers.get('location');
    if (!next) return res;
    url = new URL(next, url).toString();
  }
  throw new Error('Too many redirects');
}
