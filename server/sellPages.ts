// The two public pages for people who want to sell, on the store's own address so that Google can show them:
//   /sell                open your own shop
//   /sell/dropshipping   sell without a stock of your own
// Seller Center itself (seller.*) is kept out of search engines. Everything said here is something the marketplace
// really does (offers and commission come from the live settings, pictures and numbers from the live catalog); nothing
// is made up. No scripts, no database reads: the server fills the page from what it already has in memory.

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rs = (n: number) => `PKR ${Math.round(n).toLocaleString('en-PK')}`;

// Shapes of the icons the store uses everywhere (lucide, ISC licence)
const ICONS: Record<string, string> = {
  'gift': '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
  'badge-percent': '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m15 9-6 6"/><path d="M9 9h.01"/><path d="M15 15h.01"/>',
  'banknote': '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  'truck': '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  'search': '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
  'trending-up': '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
  'trophy': '<path d="M10 14.66v1.626a2 2 0 0 1-.976 1.696A5 5 0 0 0 7 21.978"/><path d="M14 14.66v1.626a2 2 0 0 0 .976 1.696A5 5 0 0 1 17 21.978"/><path d="M18 9h1.5a1 1 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/><path d="M6 9H4.5a1 1 0 0 1 0-5H6"/>',
  'bot': '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
  'upload': '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>',
  'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
  'store': '<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5"/><path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244"/><path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05"/>',
  'package-plus': '<path d="M16 16h6"/><path d="M19 13v6"/><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" x2="12" y1="22" y2="12"/>',
  'wallet': '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  'copy': '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  'eye-off': '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
  'calculator': '<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
  'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  'boxes': '<path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z"/><path d="m7 16.5-4.74-2.85"/><path d="m7 16.5 5-3"/><path d="M7 16.5v5.17"/><path d="M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z"/><path d="m17 16.5-5-3"/><path d="m17 16.5 4.74-2.85"/><path d="M17 16.5v5.17"/><path d="M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z"/><path d="M12 8 7.26 5.15"/><path d="m12 8 4.74-2.85"/><path d="M12 13.5V8"/>',
  'send': '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
};
const icon = (name: string, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

export interface SellPageContext {
  origin: string;
  sellerUrl: string;
  store: string;
  /** Small copy of the store's logo, '' when there is none */
  logo: string;
  /** The logo already shows the store's name */
  nameInLogo: boolean;
  /** Picture for link previews */
  shareImage: string;
  freeDays: number;
  /** Commission in percent, null while the owner has not set one */
  commission: number | null;
  liveProducts: number;
  shops: number;
  categories: number;
  /** Four live products with a picture (small copies) */
  pictures: Array<{ src: string; name: string; price: number }>;
  /** The page's facts for search engines (<script type="application/ld+json">) */
  jsonLd: (data: unknown) => string;
}

type Card = [icon: string, title: string, text: string];
interface Page {
  path: string;
  title: string;
  description: string;
  h1: string;
  lead: string;
  button: string;
  side: string;
  why: string;
  benefits: Card[];
  stepsTitle: string;
  steps: Card[];
  middle?: string;
  faq: Array<[string, string]>;
  endTitle: string;
  endText: string;
  other: { href: string; title: string; text: string };
}

const sellPage = (c: SellPageContext): Page => ({
  path: '/sell',
  title: 'Sell Online in Pakistan – Open Your Free Online Shop',
  // about 155 characters, the length Google shows
  description: `Sell online in Pakistan for free. ${c.freeDays > 0 ? `0% commission for ${c.freeDays} days, ` : ''}Cash on Delivery collected for you, courier booking and payouts to your bank or wallet.`,
  h1: 'Sell online in Pakistan with your own free shop',
  lead: 'Start your online business today. We collect Cash on Delivery for you, help you book couriers and pay you to your bank or wallet. Aaj hi apni online dukaan muft kholein.',
  button: 'Open my free shop',
  side: c.pictures.length === 4
    ? `<div class="shots" aria-label="Products live on the store now">${c.pictures
        .map((p) => `<figure><img src="${esc(p.src)}" alt="${esc(p.name)}" width="320" height="320" loading="eager" decoding="async"><figcaption><span>${esc(p.name)}</span><b>${rs(p.price)}</b></figcaption></figure>`)
        .join('')}</div>`
    : '',
  why: `Why sell on ${c.store}`,
  benefits: [
    ['gift', 'Free to join', 'No sign-up, monthly or listing fee. You pay only when you sell.'],
    ...(c.freeDays > 0 ? [['badge-percent', `0% commission for ${c.freeDays} days`, 'Every new shop keeps 100% of its sales in its first days.'] as Card] : []),
    ['banknote', 'Cash on Delivery handled for you', 'The store collects COD from customers and pays you out to your bank or wallet.'],
    ['truck', 'Courier booking & tracking', 'Book the parcel, print the label and follow delivery from your orders.'],
    ['search', 'On Google for free', 'Your products get their own pages on Google Search and Google Shopping.'],
    ['trending-up', 'See your traffic', 'Visitors, product views, orders and sales per day, going up or down.'],
    ['trophy', 'Top Sellers rewards', 'The top 3 shops every month get the home page spot and lower commission.'],
    ['bot', 'Your own AI assistant', 'Writes product descriptions and tells you what to improve in your shop.'],
    ['upload', 'Hundreds of products at once', 'Upload a CSV from Excel, or add products one by one.'],
  ],
  stepsTitle: 'Start in 4 steps',
  steps: [
    ['user-plus', 'Create your account', 'With Google or email (1 minute).'],
    ['store', 'Tell us about your shop', 'Your shop name, CNIC and where you want to be paid.'],
    ['package-plus', 'Add your products', 'One by one or many at once.'],
    ['wallet', 'Ship and get paid', 'Ship your orders and get paid after delivery.'],
  ],
  faq: [
    ['How much does it cost to sell?', `Joining is free: no sign-up, monthly or listing fee. You pay only a commission${c.commission ? ` of ${c.commission}%` : ''} on each sale${c.freeDays > 0 ? `, and new shops pay 0% for their first ${c.freeDays} days` : ''}.`],
    ['When do I get my money?', 'After the order is delivered, your earning becomes ready for payout and is sent to the bank account or mobile wallet you give.'],
    ['Do I need my own stock?', 'No. You can sell your own stock or products you source from apps like Oshi, YourMart or Markaz. Customers never see where an item comes from.'],
    ['What do I need to sign up?', 'A mobile number, your CNIC (or business documents) and a bank account or wallet for payouts.'],
    ['Who delivers the parcel?', 'You hand the parcel to a courier or book one from your orders. Tracking is shared with the customer automatically.'],
    ['How do customers find my shop?', 'Your products appear in the store, in Google Search and Google Shopping, and on your own shop page and link that you can share on WhatsApp, Facebook and TikTok. Seller Center shows how many people visit your shop every day.'],
  ],
  endTitle: 'Ready to start your online business?',
  endText: 'Free to join. Takes about 5 minutes.',
  other: { href: '/sell/dropshipping', title: 'No stock of your own?', text: 'See how dropshipping works here: your supplier sends the parcel, you keep the difference.' },
});

const dropshippingPage = (c: SellPageContext): Page => {
  const price = 1500, cost = 900;
  const share = c.commission ? Math.round((price * c.commission) / 100) : 0;
  return {
    path: '/sell/dropshipping',
    title: 'Dropshipping in Pakistan – Sell Online Without Stock',
    description: `Start dropshipping in Pakistan with a free shop. No stock: your supplier sends the parcel, you keep the difference.${c.freeDays > 0 ? ` 0% commission for ${c.freeDays} days.` : ''} Cash on Delivery.`,
    h1: 'Dropshipping in Pakistan: sell without buying stock',
    lead: 'Choose products from your supplier, set your own price and sell from your own shop. When an order comes, your supplier sends the parcel and you keep the difference. Maal kharidne ki zaroorat nahi.',
    button: 'Start dropshipping free',
    side: `<div class="sum"><p class="sum-h">${icon('calculator', 18)} How one sale is counted <span>Example</span></p>
<dl><div><dt>Your customer pays for the product</dt><dd>${rs(price)}</dd></div>
<div><dt>Your supplier's price</dt><dd>− ${rs(cost)}</dd></div>
${c.freeDays > 0 ? `<div><dt>Store commission, first ${c.freeDays} days</dt><dd>PKR 0</dd></div>` : share ? `<div><dt>Store commission (${c.commission}%)</dt><dd>− ${rs(share)}</dd></div>` : ''}
<div class="sum-t"><dt>You keep</dt><dd>${rs(price - cost - (c.freeDays > 0 ? 0 : share))}</dd></div></dl>
<p class="sum-n">${c.freeDays > 0 && share ? `After the first ${c.freeDays} days the commission is ${c.commission}% (${rs(share)} here). ` : ''}The prices are only an example. You set your own, and Seller Center shows the profit of every order.</p></div>`,
    why: 'Made for sellers without stock',
    benefits: [
      ['boxes', 'Use the supplier you know', 'Oshi, YourMart, HHC, Markaz or any other supplier. You keep your own account with them.'],
      ['copy', 'Send the order in one tap', '"Copy order for supplier" gives you the item, the supplier\'s code and link, and the customer\'s address, ready to paste.'],
      ['calculator', 'See your real profit', 'Write down what you pay the supplier. Every order then shows your profit after commission.'],
      ['refresh-cw', 'Change prices together', 'Upload your supplier\'s price file, choose your profit in percent and check the new prices before you apply them.'],
      ['eye-off', 'Your source stays private', 'Customers never see where an item comes from. Supplier names, links and costs are only for you and the store.'],
      ['upload', 'Hundreds of products at once', 'Upload a CSV from Excel with the pictures, prices and supplier details.'],
    ],
    stepsTitle: 'From supplier to customer in 4 steps',
    steps: [
      ['store', 'Open your free shop', 'With Google or email. Shop name, CNIC and where you want to be paid.'],
      ['package-plus', 'Add products', 'Pictures, your price, and privately the supplier and what you pay.'],
      ['send', 'Pass on the order', 'Copy the order, place it with your supplier, press "Sent to supplier".'],
      ['truck', 'Add the tracking number', 'Your customer follows the parcel. After delivery the sale is yours.'],
    ],
    middle: `<section class="tint"><div class="wrap"><h2>Who does what</h2><div class="three">
<div class="card"><h3>You</h3><ul><li>Choose good products and set your price</li><li>Pass each order on to your supplier</li><li>Answer your customer and stand behind the product</li></ul></div>
<div class="card"><h3>Your supplier</h3><ul><li>Keeps the stock</li><li>Packs the parcel and sends it with their courier</li><li>Gives you the tracking number</li></ul></div>
<div class="card"><h3>${esc(c.store)}</h3><ul><li>Shows your products in the store and on your shop page</li><li>Takes the order and tells you at once</li><li>Shows the customer the tracking</li></ul></div>
</div><p class="note"><b>Good to know about Cash on Delivery:</b> when your supplier's courier collects the cash, it reaches you through your supplier. The store's commission is then taken from your commission balance in Seller Center. The 7-day return promise of the store counts for these orders too.</p></div></section>`,
    faq: [
      ['What is dropshipping?', 'You sell a product from your own shop, and a supplier who has it in stock sends it to your customer. You pay the supplier their price and keep the difference.'],
      ['Do I need money for stock?', 'No. You order from your supplier only after a customer has ordered from you.'],
      ['Which suppliers can I use?', 'Any supplier you trust, for example Oshi, YourMart, HHC or Markaz. You need your own account with them; they are separate companies.'],
      ['How much does it cost?', `Your shop is free: no sign-up, monthly or listing fee. You pay only a commission${c.commission ? ` of ${c.commission}%` : ''} on each sale${c.freeDays > 0 ? `, and new shops pay 0% for their first ${c.freeDays} days` : ''}.`],
      ['Will my customer see my supplier?', 'Not in the store. The supplier\'s name, link and price are kept private. Ask your supplier to send parcels without their own price slip.'],
      ['What if the customer returns the product?', 'Returns follow the store\'s return policy, as for every other order. Agree with your supplier how they take products back before you start.'],
    ],
    endTitle: 'Your shop can be ready today',
    endText: 'Free to join. No stock needed. Takes about 5 minutes.',
    other: { href: '/sell', title: 'Have your own products?', text: 'See everything a shop on this marketplace gets, from courier booking to free Google listings.' },
  };
};

const CSS = `*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;font-family:'Plus Jakarta Sans',system-ui,-apple-system,"Segoe UI",sans-serif;color:#12261c;background:#f7f9f8;line-height:1.55;-webkit-font-smoothing:antialiased}
h1,h2,h3,.big{font-family:'Anek Latin','Plus Jakarta Sans',system-ui,"Segoe UI",sans-serif;letter-spacing:-.012em;text-wrap:balance}
a{color:#0e7a43}a:focus-visible,summary:focus-visible{outline:2px solid #f0a81c;outline-offset:3px;border-radius:6px}.wrap{max-width:1160px;margin:0 auto;padding:0 24px}
header{background:#fff;border-bottom:1px solid #dfe7e2}header .wrap{display:flex;align-items:center;gap:18px;height:64px}
header .home{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:800;font-size:18px;color:#0a5c33;margin-right:auto;white-space:nowrap}header .home img{height:30px;width:auto}
header .shop{color:#42534a;text-decoration:none;font-size:14px;font-weight:600}header .in{border:1px solid #c5d1ca;border-radius:10px;padding:8px 14px;color:#12261c;text-decoration:none;font-size:14px;font-weight:700}
.hero{background:linear-gradient(112deg,#0a3a24 0 58%,#0a5c33 58% 76%,#0a3a24 76% 81%,#0e7a43 81%);color:#fff;padding:64px 0 88px}
.hero .wrap{display:grid;grid-template-columns:1.15fr .85fr;gap:56px;align-items:center}
.hero h1{font-size:clamp(32px,4.6vw,54px);font-weight:700;line-height:1.05;margin:0 0 16px}.hero p.lead{font-size:17px;max-width:560px;color:rgba(255,255,255,.88);margin:0 0 26px}
.badge{display:inline-flex;align-items:center;gap:6px;background:#f0a81c;color:#12261c;font-weight:700;font-size:13px;padding:6px 14px;border-radius:99px;margin-bottom:18px}
.acts{display:flex;flex-wrap:wrap;gap:12px;align-items:center}.btn{display:inline-flex;align-items:center;gap:8px;background:#f0a81c;color:#12261c;font-weight:800;padding:14px 26px;border-radius:12px;text-decoration:none;font-size:16px}.btn:hover{background:#ffbe3d}
.ghost{color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 20px;border:1px solid rgba(255,255,255,.4);border-radius:12px}.ghost:hover{background:rgba(255,255,255,.1)}
.shots{display:grid;grid-template-columns:1fr 1fr;gap:14px}.shots figure{margin:0;background:#fff;color:#12261c;border-radius:14px;overflow:hidden;box-shadow:0 18px 40px -18px rgba(0,0,0,.55)}.shots figure:nth-child(odd){transform:translateY(18px)}
.shots img{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:cover}.shots figcaption{padding:10px 12px;font-size:12px}.shots span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#42534a}.shots b{font-family:'Anek Latin',sans-serif;font-size:17px}
.sum{background:#fff;color:#12261c;border-radius:18px;padding:26px;box-shadow:0 24px 50px -22px rgba(0,0,0,.6)}.sum-h{display:flex;align-items:center;gap:8px;margin:0 0 14px;font-weight:700;color:#0a5c33}.sum-h span{margin-left:auto;background:#fdf1d6;color:#85560a;font-size:12px;border-radius:99px;padding:3px 10px}
.sum dl{margin:0}.sum dl div{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-top:1px solid #dfe7e2;font-size:15px}.sum dd{margin:0;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}.sum .sum-t{font-size:18px;font-weight:700;color:#0a5c33}.sum .sum-t dd{font-family:'Anek Latin',sans-serif;font-size:26px;line-height:1.1}.sum-n{margin:8px 0 0;font-size:13px;color:#5b6b62}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));background:#fff;border:1px solid #dfe7e2;border-radius:16px;margin-top:-38px;position:relative;box-shadow:0 14px 34px -22px rgba(10,58,36,.5)}.stats div{padding:20px 24px;font-size:14px;color:#5b6b62}.stats div+div{border-left:1px solid #dfe7e2}.stats b{display:block;font-family:'Anek Latin',sans-serif;font-size:28px;line-height:1.1;color:#0a5c33}
section{padding:64px 0 0}.tint{background:#eef3f0;padding:56px 0;margin-top:64px}h2{font-size:clamp(25px,3vw,34px);font-weight:700;line-height:1.15;margin:0 0 24px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:16px}.card{background:#fff;border:1px solid #dfe7e2;border-radius:14px;padding:22px}.card h3{margin:0 0 6px;font-size:18px;line-height:1.3}.card p{margin:0;color:#42534a;font-size:14.5px}
.ic{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:#e4f3ea;color:#0a5c33;margin-bottom:14px}
.steps{list-style:none;margin:0 0 28px;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.steps li{background:#fff;border:1px solid #dfe7e2;border-radius:14px;padding:22px;position:relative}.steps h3{margin:0 0 6px;font-size:18px}.steps p{margin:0;color:#42534a;font-size:14.5px}
.steps .n{position:absolute;right:18px;top:12px;font-family:'Anek Latin',sans-serif;font-size:44px;font-weight:700;line-height:1;color:#dfe7e2}
.three{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.three h3{color:#0a5c33;font-size:20px}.three ul{margin:0;padding:0;list-style:none}.three li{padding:9px 0;border-top:1px solid #eef3f0;font-size:14.5px;color:#42534a}.note{margin:20px 0 0;padding:16px 18px;border-radius:12px;background:#fdf1d6;color:#5c3b06;font-size:14.5px}
.faq{max-width:820px}details{background:#fff;border:1px solid #dfe7e2;border-radius:14px;margin:10px 0}summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:14px;font-weight:700;cursor:pointer;padding:16px 20px}summary::-webkit-details-marker{display:none}summary svg{flex:none;color:#0e7a43;transition:transform .2s}details[open] summary svg{transform:rotate(180deg)}details p{margin:0;padding:0 20px 18px;color:#42534a;font-size:15px}
.other{display:flex;align-items:center;gap:20px;background:#fff;border:1px solid #dfe7e2;border-radius:14px;padding:20px 24px;text-decoration:none;color:#12261c}.other:hover{border-color:#0e7a43}.other span{flex:1}.other b{display:block;font-size:17px}.other small{font-size:14.5px;color:#42534a}.other svg{flex:none;color:#0e7a43}
.cta{background:linear-gradient(112deg,#0a3a24 0 66%,#0a5c33 66% 80%,#0a3a24 80% 84%,#0e7a43 84%);color:#fff;border-radius:18px;padding:44px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px}.cta h2{margin:0 0 4px}.cta p{margin:0;color:rgba(255,255,255,.85)}
footer{margin-top:64px;padding:28px 0;background:#0a3a24;color:rgba(255,255,255,.7);font-size:14px}footer .wrap{display:flex;flex-wrap:wrap;gap:8px 22px}footer a{color:rgba(255,255,255,.85);text-decoration:none}footer a:hover{color:#fff;text-decoration:underline}
@media (max-width:960px){.hero .wrap{grid-template-columns:1fr;gap:40px}.steps{grid-template-columns:1fr 1fr}.shots{max-width:460px}}
@media (max-width:640px){.wrap{padding:0 16px}header .wrap{height:58px;gap:12px}header .home{font-size:16px}header .home img{height:26px}header .shop{display:none}.hero{padding:36px 0 70px;background:linear-gradient(112deg,#0a3a24 0 74%,#0a5c33 74% 90%,#0a3a24 90%)}.hero p.lead{font-size:16px}.btn{width:100%;justify-content:center}.ghost{width:100%;text-align:center}
.shots{gap:10px}.shots figure:nth-child(odd){transform:none}.shots figcaption{padding:8px 10px}.sum{padding:20px}.stats{grid-template-columns:repeat(auto-fit,minmax(78px,1fr))}.stats div{padding:14px 12px;font-size:12.5px}.stats b{font-size:22px}
section{padding-top:44px}.tint{margin-top:44px;padding:40px 0}.grid,.steps,.three{grid-template-columns:1fr;gap:12px}.card,.steps li{padding:18px}.cta{padding:28px 22px}.other{padding:16px 18px;gap:12px}}`;

const FONTS = 'https://fonts.googleapis.com/css2?family=Anek+Latin:wght@400..800&amp;family=Plus+Jakarta+Sans:wght@400..800&amp;display=swap';

export type SellPageKind = 'shop' | 'dropshipping';

export function sellPageHtml(kind: SellPageKind, c: SellPageContext): string {
  const p = kind === 'dropshipping' ? dropshippingPage(c) : sellPage(c);
  const url = esc(`${c.origin}${p.path}`);
  const btn = `<a class="btn" href="${esc(c.sellerUrl)}">${esc(p.button)} ${icon('arrow-right', 18)}</a>`;
  const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
  const card = ([i, t, d]: Card) => `<div class="card"><span class="ic">${icon(i)}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(c.store)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${url}">
${c.shareImage ? `<meta property="og:image" content="${esc(c.shareImage)}">` : ''}
<meta name="theme-color" content="#0a3a24">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="${FONTS}"></noscript>
${c.jsonLd(faqLd)}
<style>${CSS}</style>
</head><body>
<header><div class="wrap"><a class="home" href="/">${c.logo ? `<img src="${esc(c.logo)}" alt="${c.nameInLogo ? esc(c.store) : ''}" height="30">` : ''}${c.logo && c.nameInLogo ? '' : `<span>${esc(c.store)}</span>`}</a><a class="shop" href="/catalog">Shop products</a><a class="in" href="${esc(c.sellerUrl)}">Seller login</a></div></header>
<main>
<div class="hero"><div class="wrap"><div>
${c.freeDays > 0 ? `<span class="badge">0% commission for your first ${c.freeDays} days</span>` : ''}
<h1>${esc(p.h1)}</h1>
<p class="lead">${esc(p.lead)}</p>
<div class="acts">${btn}<a class="ghost" href="#how">How it works</a></div>
</div>${p.side ? `<div>${p.side}</div>` : ''}</div></div>
<div class="wrap"><div class="stats"><div><b>${c.liveProducts.toLocaleString('en-PK')}+</b>products live</div>${c.shops >= 10 ? `<div><b>${c.shops}</b>shops selling</div>` : ''}<div><b>${c.categories}</b>categories</div><div><b>COD</b>all over Pakistan</div></div></div>
<section><div class="wrap"><h2>${esc(p.why)}</h2><div class="grid">
${p.benefits.map(card).join('\n')}
</div></div></section>
<section id="how"><div class="wrap"><h2>${esc(p.stepsTitle)}</h2><ol class="steps">${p.steps.map(([i, t, d], n) => `<li><span class="n" aria-hidden="true">${n + 1}</span><span class="ic">${icon(i)}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></li>`).join('')}</ol>${btn}</div></section>
${p.middle || ''}
<section><div class="wrap"><h2>Questions</h2><div class="faq">
${p.faq.map(([q, a]) => `<details><summary>${esc(q)}${icon('chevron-down', 20)}</summary><p>${esc(a)}</p></details>`).join('\n')}
</div></div></section>
<section><div class="wrap"><a class="other" href="${p.other.href}"><span><b>${esc(p.other.title)}</b><small>${esc(p.other.text)}</small></span>${icon('arrow-right', 22)}</a></div></section>
<section><div class="wrap"><div class="cta"><div><h2>${esc(p.endTitle)}</h2><p>${esc(p.endText)}</p></div>${btn}</div></div></section>
</main>
<footer><div class="wrap"><a href="/">Shop at ${esc(c.store)}</a><a href="/catalog">Browse all products</a><a href="/sell">Sell online</a><a href="/sell/dropshipping">Dropshipping</a><a href="/contact">Contact</a><a href="/privacy-policy">Privacy Policy</a></div></footer>
</body></html>`;
}
