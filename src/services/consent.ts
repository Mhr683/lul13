// The shopper's cookie choices on the customer store, kept on this device:
//   analytics  Google Analytics 4 (src/services/ga4.ts)
//   marketing  Meta (Facebook / Instagram) Pixel in the browser and the server's Conversions API
// Nothing of either kind is sent before the matching choice is "granted". Choosing "No thanks" later
// (footer → "Cookie settings") stops both again and removes their cookies from this browser.
// The store's own anonymous visit counter (/api/track/events: random device id, no cookie, no third
// party) is not part of this choice.

export type Choice = 'granted' | 'denied' | '';

const A_KEY = 'consent_v1'; // analytics (same key as before, so an earlier choice is kept)
const M_KEY = 'consent_mkt_v1'; // marketing (new: never assumed from the analytics choice)

const read = (k: string): Choice => {
  try {
    const v = localStorage.getItem(k) || '';
    return v === 'granted' || v === 'denied' ? v : '';
  } catch {
    return '';
  }
};

/** Removes this site's cookies whose name matches (on the host and on the parent domain) */
export const dropCookies = (name: RegExp) => {
  try {
    const host = window.location.hostname;
    const parts = host.split('.');
    const domains = ['', host, ...parts.map((_, i) => '.' + parts.slice(i).join('.')).filter((d) => d.split('.').length > 2)];
    for (const c of document.cookie.split(';')) {
      const n = c.split('=')[0].trim();
      if (!n || !name.test(n)) continue;
      for (const d of domains) document.cookie = `${n}=; Max-Age=0; path=/${d ? `; domain=${d}` : ''}`;
    }
  } catch {}
};

// Which tools the store has switched on (set when they start); the notice asks only about those and
// names them (analytics: Google Analytics, Microsoft Clarity; marketing: Meta Pixel, TikTok Pixel)
const active = { analytics: false, marketing: false };
const names = { analytics: [] as string[], marketing: [] as string[] };

export const consent = {
  analytics: (): Choice => read(A_KEY),
  marketing: (): Choice => read(M_KEY),
  setActive: (kind: 'analytics' | 'marketing', name?: string) => {
    active[kind] = true;
    if (name && !names[kind].includes(name)) names[kind].push(name);
    window.dispatchEvent(new Event('consent-changed'));
  },
  isActive: (kind: 'analytics' | 'marketing') => active[kind],
  /** "Google Analytics and Microsoft Clarity" — the tools of one kind that are on */
  toolNames: (kind: 'analytics' | 'marketing') => {
    const n = names[kind];
    return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0] || '';
  },
  /** true when the notice should be shown (a tool is on and its choice was not made yet) */
  needsChoice: () => (active.analytics && !read(A_KEY)) || (active.marketing && !read(M_KEY)),
  set: (c: { analytics: 'granted' | 'denied'; marketing: 'granted' | 'denied' }) => {
    try {
      localStorage.setItem(A_KEY, c.analytics);
      localStorage.setItem(M_KEY, c.marketing);
    } catch {}
    window.dispatchEvent(new Event('consent-changed'));
  },
};
