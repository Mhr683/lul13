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

/** The eight numbers of an IPv6 address, however it is written (::, dotted end, zone) */
function groupsV6(ip: string): number[] {
  let v = ip.toLowerCase().split('%')[0];
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (dotted) {
    const [w, x, y, z] = dotted.slice(2).map(Number);
    v = `${dotted[1]}${(w * 256 + x).toString(16)}:${(y * 256 + z).toString(16)}`;
  }
  const [head, tail] = v.split('::').map((s) => (s ? s.split(':') : []));
  const list = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return list.map((g) => parseInt(g, 16));
}

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return privateV4(ip);
  if (!net.isIPv6(ip)) return true;
  const g = groupsV6(ip);
  if (g.length !== 8 || g.some((n) => !Number.isInteger(n))) return true;
  const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  // An IPv4 address inside IPv6 counts as that IPv4 address: ::ffff:127.0.0.1 (= ::ffff:7f00:1) and 6to4
  if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return privateV4(v4(g[6], g[7]));
  if (g[0] === 0x2002) return privateV4(v4(g[1], g[2]));
  // Everything outside 2000::/3 is this computer, a local network, multicast or reserved (also NAT64);
  // 2001::/23 (Teredo and others) and 2001:db8::/32 are not ordinary public addresses
  return (g[0] & 0xe000) !== 0x2000 || (g[0] === 0x2001 && (g[1] < 0x200 || g[1] === 0xdb8));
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
