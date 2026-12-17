// The page head (title, description, canonical address, share preview, robots, structured data) of the
// screen the store app shows. Public pages (/, /p/<id>, /c/<slug>, /s/<id>, the policy pages, /catalog)
// get exactly the values the server writes into that page (/api/page-head), so the head never stays
// on the home page's values after the app moves to another page. The page the visitor landed on
// already has its head from the server (meta "anokha-head"), so it is not asked for again.

type Head = {
  path: string;
  title: string;
  description?: string;
  canonical?: string;
  image?: string;
  type?: string;
  robots?: string;
  ld?: unknown[];
};

let landedWith = typeof document !== 'undefined' ? document.querySelector('meta[name="anokha-head"]')?.getAttribute('content') || '' : '';
let shown = '';
const cache = new Map<string, Head>();

const meta = (attr: 'name' | 'property', key: string, content: string | undefined) => {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!content) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

const apply = (h: Head) => {
  const url = h.canonical || `${window.location.origin}${h.path}`;
  document.title = h.title;
  // (a stand-in head without a description keeps the one shown until the page's own arrives)
  if (h.description !== undefined) meta('name', 'description', h.description);
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = url;
  meta('property', 'og:type', h.type || 'website');
  meta('property', 'og:title', h.title);
  if (h.description !== undefined) {
    meta('property', 'og:description', h.description);
    meta('name', 'twitter:description', h.description);
  }
  meta('property', 'og:url', url);
  meta('name', 'twitter:title', h.title);
  if (h.image) {
    meta('property', 'og:image', h.image);
    meta('name', 'twitter:image', h.image);
    // the size / alt text of the store's own share picture do not fit a product picture
    if (!/\/og-image\.jpg$/.test(h.image)) ['width', 'height', 'alt'].forEach((k) => meta('property', `og:image:${k}`, undefined));
  }
  meta('name', 'robots', h.robots);
  document.head.querySelectorAll('script[data-page-ld]').forEach((s) => s.remove());
  for (const x of h.ld || []) {
    const s = document.createElement('script');
    s.type = 'application/ld+json';
    s.setAttribute('data-page-ld', '');
    s.textContent = JSON.stringify(x);
    document.head.appendChild(s);
  }
};

/**
 * Shows the head of the page at `path`. `fallback` is used at once (and for screens that are not
 * public pages, only it); a public page's own head follows from the server a moment later.
 */
export function showPageHead(path: string, fallback: { title: string; description?: string; robots?: string; local?: boolean }) {
  const key = fallback.local ? `local|${fallback.title}` : path;
  if (key === shown) return;
  shown = key;
  // the landing page: the server already wrote its head
  if (landedWith && landedWith === path && !fallback.local) {
    landedWith = '';
    return;
  }
  landedWith = '';
  const cached = !fallback.local && cache.get(path);
  if (cached) return apply(cached);
  apply({ path, ...fallback });
  if (fallback.local) return;
  fetch(`/api/page-head?path=${encodeURIComponent(path)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((h: Head | null) => {
      if (!h || typeof h.title !== 'string') return;
      cache.set(path, h);
      if (shown === key) apply(h);
    })
    .catch(() => {});
}
