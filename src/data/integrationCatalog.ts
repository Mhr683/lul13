// Every outside platform the store works with or can be connected to. Admin → Integrations shows this list
// (src/components/AdminIntegrationsPanel.tsx) and the server takes the switches from it
// (server/integrations.ts). No key, account name or other secret belongs in here: the server reads the
// account from the live connection, and the owner's own note is kept in the database.
import type { AdminTab } from '../services/adminRoles';

/**
 * Who does the switching:
 *  store   = the store itself stops loading / calling it (server/integrationSwitches.ts)
 *  courier = the courier's account in Admin → Orders → Couriers
 *  api     = the platform works with the store through its own API key: the key and its webhooks pause
 *  none    = it cannot be switched here; `switchNote` says why
 */
export type SwitchKind = 'store' | 'courier' | 'api' | 'none';
export const GROUPS = [
  'Google ecosystem', 'Social media and advertising', 'SEO and analytics', 'Automation platforms', 'Marketplaces', 'Couriers', 'Payments',
  'Customer communication', 'CRM and ERP', 'AI agents and MCP', 'Hosting and infrastructure',
] as const;
export type PlatformGroup = (typeof GROUPS)[number];
export type PlatformStatus = 'LIVE' | 'CONNECTED' | 'SANDBOX' | 'SWITCHED_OFF' | 'PENDING_APPROVAL' | 'OFF' | 'ERROR' | 'NOT_ELIGIBLE';
export interface Platform {
  id: string;
  name: string;
  group: PlatformGroup;
  /** What it does for this store */
  does: string[];
  /** Official page to sign in */
  site?: string;
  /** Official page with its settings */
  setup?: { label: string; url: string };
  /** Price and plan */
  cost: string;
  /** Limits of the plan or of the store */
  limits?: string;
  switch: SwitchKind;
  /** What stops when it is switched off, or why there is no switch */
  switchNote: string;
  /** Needed after switching on again? Is the time in between made up? */
  backOn?: string;
  /** Switching it off can hurt customers: the owner has to type OFF */
  careful?: boolean;
  /** The store cannot work without it: never switched here */
  essential?: boolean;
  /** Its public id can be entered and removed here */
  idField?: { label: string; example: string };
  /** How it is connected or disconnected when there is no button for it here */
  manage?: string;
  /** A button that does something now (an existing admin route) */
  run?: { label: string; path: string; body?: Record<string, string> }[];
  /** The admin section with its own settings */
  tab?: { id: AdminTab; label: string };
  /** Nothing to check by the server: this is simply how it is */
  fixed?: { status: PlatformStatus; detail: string; action?: string; /** When a person last saw it work */ okAt?: string };
  /** Where it was tried with made-up data before any key existed on the live store */
  tested?: string;
  /** The "?" guide and the steps when something is wrong, in simple Roman Urdu like the other guides */
  help: string[];
  fix: string[];
  tips?: string[];
}

const PAUSE = 'Its key is refused at once and no event is sent to it. Nothing is deleted.';
const BACK_API = 'No new key is needed: the same key and webhook work again. Events from the time it was off are not sent by themselves; "Send missed events" sends those of the last 30 days.';
const BACK_TAG = 'Nothing new is needed. What shoppers did while it was off is not counted later.';
const KEY_STEPS = (name: string) => [
  `"Connect" dabayein: ${name} ke liye key ka form khulta hai. Pehle "Test data only" wali key banayein; woh sirf farzi orders aur products dekhti hai.`,
  `Key ek hi dafa nazar aati hai. "Copy" kar ke sirf ${name} ke key wale khane mein paste karein, kahin aur nahi.`,
  'Test theek chale to live key banayein aur test key "Revoke" kar dein.',
  'ON/OFF: OFF karte hi key ruk jati hai aur koi khabar nahi jati. Kuch delete nahi hota; ON karne par wahi key dobara chalti hai, nayi key nahi chahiye.',
  'Band rehne ke dauran ki khabrein khud nahi jatin. ON karne ke baad "Send missed events" dabayein to pichle 30 din ki rahi hui khabrein chali jati hain, har ek sirf ek dafa.',
  '"Disconnect" key ko hamesha ke liye khatam karta hai; dobara jorne ke liye nayi key banani hoti hai.',
];
const KEY_FIX = (name: string) => [
  '"KEY_REVOKED" ya "KEY_EXPIRED": purani key khatam hai. "Reconnect" se nayi key bana kar us program mein lagayein.',
  '"KEY_PAUSED": yahan se OFF hai. ON kar dein.',
  '"SCOPE_MISSING" ya 403: key ko us kaam ki ijazat nahi. Zaroorat ho to us ijazat wali nayi key banayein.',
  `Khabar "failed" ho: ${name} kholein aur dekhein ke wahan ka scenario / Zap / workflow chal raha hai, phir "Test connection" dabayein.`,
];
const TAG_FIX = (where: string) => [
  'ERROR "does not know this ID": ID ghalat hai ya wahan se delete ho gayi. Platform par ja kar sahi ID copy karein aur "Change ID" se lagayein.',
  `Numbers na aayein: ${where} 24 ghante tak der kar sakta hai, aur sirf un customers ka data jata hai jo cookie notice mein ijazat dein.`,
  'Apne browser mein ad blocker band kar ke dukaan khol kar dekhein.',
];

export const PLATFORMS: Platform[] = [
  // ---------------------------------------------------------------- Google ecosystem
  {
    id: 'google_search_console', name: 'Google Search Console', group: 'Google ecosystem', site: 'https://search.google.com/search-console', setup: { label: 'Users and permissions', url: 'https://search.google.com/search-console/users' }, switch: 'store', tab: { id: 'SEO', label: 'Open SEO & Google' },
    switchNote: 'The store stops reading clicks and searches from Google. Your pages stay in Google; only the numbers in Admin stop changing.',
    backOn: 'Nothing new is needed. The numbers of the off time come back too, because Google keeps them for 16 months.',
    manage: 'The store reads through its own Google service account. To disconnect it for good, remove that user in Search Console → Settings → Users and permissions.',
    does: ['Shows clicks, searches and pages from Google Search', 'Checks whether a page is in Google'],
    run: [{ label: 'Read new numbers', path: '/api/admin/seo/gsc/refresh' }],
    cost: 'Free.', limits: 'New numbers every 10 minutes at most; 30 page checks a day.',
    help: ['Yeh batata hai ke log Google par kya likh kar dukaan tak aate hain, kitni dafa dukaan nazar aayi aur kitne click hue.', '"Read new numbers" se abhi naye numbers aate hain (10 minute mein ek dafa). Khud roz ek dafa update hota hai.', 'Poori report "Open SEO & Google" mein hai.', 'OFF: sirf numbers parhna rukta hai. Google mein dukaan ke pages par koi asar nahi.'],
    fix: ['"Permission" wala error: Search Console → Settings → Users mein dukaan ka service account dobara "Full" user banayein.', 'Numbers purane lagein: Google khud 2 se 3 din der se deta hai, yeh normal hai.'],
  },
  {
    id: 'google_merchant_center', name: 'Google Merchant Center', group: 'Google ecosystem', site: 'https://merchants.google.com/', setup: { label: 'People and access', url: 'https://merchants.google.com/mc/settings/users' }, switch: 'store', tab: { id: 'SEO', label: 'Open SEO & Google' },
    switchNote: 'The store stops reading the product status from Google. Google still fetches the product feed by itself; to stop that, pause the feed inside Merchant Center.',
    backOn: 'Nothing new is needed. The newest product status is read again at once.',
    manage: 'The store reads through its own Google service account. To disconnect it for good, remove that user in Merchant Center → People and access.',
    does: ['Shows products in the free listings of Google Shopping', 'Reads which products are approved, waiting or refused and why'],
    run: [{ label: 'Read product status', path: '/api/admin/seo/merchant-api/refresh' }],
    cost: 'Free listings are free. Ads cost money and are not switched on.', limits: 'The status is read every 5 minutes at most. Google decides about each product itself.',
    help: ['Yahan se products Google Shopping ki muft listing mein jate hain. Google khud roz dukaan ki product feed uthata hai.', '"Read product status": kitne products approved, kitne intezar mein, kitne refuse (5 minute mein ek dafa).', 'Refuse product ki wajah "Open SEO & Google" mein likhi hoti hai; aksar tasveer par likhai (offer, number) wajah hoti hai.', 'OFF: sirf status parhna rukta hai. Feed rokni ho to Merchant Center ke andar rokein.'],
    fix: ['"PENDING APPROVAL": Google ka pehla jaiza chal raha hai; kuch din lagte hain, intezar karein.', '"Not approved" products: wajah parhein, tasveer saaf lagayein, phir Google khud dobara dekhta hai.', '"Permission" wala error: Merchant Center → People and access mein dukaan ka service account dobara shamil karein.'],
  },
  {
    id: 'ga4', name: 'Google Analytics 4', group: 'Google ecosystem', site: 'https://analytics.google.com/', setup: { label: 'Find the ID: Admin → Data streams', url: 'https://analytics.google.com/analytics/web/#/admin' }, switch: 'store', tab: { id: 'TRAFFIC', label: 'Open traffic' },
    switchNote: 'The store stops loading Google Analytics: visits and sales are not counted there while it is off. Pages that are already open stop after a reload.', backOn: BACK_TAG,
    idField: { label: 'Measurement ID', example: 'G-XXXXXXXXXX' },
    does: ['Counts visits, product views, carts, checkouts and sales', 'Only after the shopper agrees in the cookie notice'],
    cost: 'Free.', limits: 'No limit that a store of this size reaches.',
    help: ['Kitne log aaye, kahan se aaye, kya dekha, kitne ne khareeda: sab Google Analytics mein.', 'Sirf us customer ka data jata hai jo cookie wale notice mein ijazat de.', '"Test connection" Google se poochta hai ke yeh ID waqai mojood hai.', '"Change ID" se doosra account lagta hai; "Disconnect" se ID hat jati hai aur dukaan Google Analytics load nahi karti.', 'OFF: ID yaad rehti hai, sirf load hona rukta hai. Jitni der band rahe us waqt ka data baad mein wapas nahi aata.'],
    fix: TAG_FIX('Google Analytics'),
  },
  {
    id: 'google_ads', name: 'Google Ads', group: 'Google ecosystem', site: 'https://ads.google.com/', switch: 'store', tab: { id: 'TRAFFIC', label: 'Open traffic' },
    switchNote: 'The store stops reading campaign numbers. Running ads are stopped only in Google Ads itself.', backOn: 'Nothing new is needed. The numbers of the off time are read again from Google.',
    manage: 'It needs an account with your own payment card and a developer token from Google; both are set on the server.',
    does: ['Reads what your ads cost and what they sold (no ad is made here)'],
    cost: 'Ads are paid to Google. Nothing is switched on.',
    help: ['Agar aap Google par ishtihar chalayein to un ka kharcha aur sale yahan nazar aa sakti hai.', 'Account khud banana hota hai kyun ke Google card maangta hai.', 'Yahan se koi ishtihar nahi banta aur koi paisa nahi katta.'],
    fix: ['"NOT CONNECTED" theek hai jab tak aap Google par ishtihar nahi chalate.'],
  },
  {
    id: 'google_maps', name: 'Google Maps (address lookup)', group: 'Google ecosystem', site: 'https://console.cloud.google.com/google/maps-apis', switch: 'none', tab: { id: 'SETTINGS', label: 'Open settings' },
    switchNote: 'Not needed: without a key the store uses the free OpenStreetMap lookup.',
    manage: 'The key is entered and removed in Settings → Payment gateways & API credentials.',
    does: ['Turns "use my location" at checkout into an address'],
    cost: 'Google asks for a payment card. OpenStreetMap is free and is used now.',
    help: ['Checkout par "use my location" se customer ka pata khud bhar jata hai.', 'Abhi yeh muft OpenStreetMap se chalta hai; Google ki key ki zaroorat nahi.'],
    fix: ['Pata ghalat aaye to customer khud theek likh sakta hai; order par asar nahi.'],
  },
  {
    id: 'google_business', name: 'Google Business Profile', group: 'Google ecosystem', site: 'https://business.google.com/', switch: 'none',
    switchNote: 'The profile lives at Google; the store does not read or change it. It is edited, hidden or closed on the official page.',
    fixed: { status: 'CONNECTED', detail: 'The store’s profile exists and Google shows it as verified. This was looked up by hand; the store does not check it by itself.', okAt: '2026-12-19T13:00:00Z' },
    manage: 'Sign in on the official page with the Google login that owns the profile.',
    does: ['Shows the shop in Google Maps and Search with address, hours, phone and reviews'], cost: 'Free.',
    limits: 'Google allows it only for a place that customers can visit during the given hours. Posting to it from a program needs a separate permission from Google.',
    help: ['Yeh Google Maps aur Google Search mein dukaan ka card hai: pata, waqt, phone, tasveerein aur reviews.', 'Dukaan ki profile bani hui hai aur Google ne "Verified" ki hui hai. Pata, waqt ya tasveer badalne ke liye "Sign in" dabayein.', 'Jo pata aur waqt likha ho wahan customer ko us waqt koi milna chahiye. Sirf online dukaan ko Google yeh profile nahi deta aur ghalat maloomat par band kar sakta hai.'],
    fix: ['"Suspended" likha aaye: pata, naam aur waqt asal ke mutabiq theek karein, phir wahin "Appeal" dabayein.', 'Profile nazar na aaye: aap doosre Google login mein hain; us login se kholein jis ne profile banayi thi.', 'Google khud pata ya waqt badalne ka mashwara de ("Google updates"): parh kar sahi ho to manzoor karein, warna wapas apna likhein.'],
  },
  // ---------------------------------------------------------------- Social media and advertising
  {
    id: 'facebook_page', name: 'Facebook Page and Instagram', group: 'Social media and advertising', site: 'https://business.facebook.com/', setup: { label: 'Page settings', url: 'https://business.facebook.com/settings/pages' }, switch: 'none',
    switchNote: 'Posts are made in the AI Marketing app; its own buttons start and stop them.',
    manage: 'The Page key is set on the server. To disconnect it, remove the store app in Facebook → Settings → Business integrations.',
    does: ['Posts of the store go to the Page and to Instagram', 'This page checks that the link works'],
    cost: 'Free. Boosting a post costs money.',
    help: ['Dukaan ka Facebook Page aur us se juda Instagram. "Test connection" Facebook se poochta hai ke rabta theek hai.', 'Post banana, rokna ya schedule karna "AI Marketing app" mein hota hai.'],
    fix: ['ERROR aaye to aksar Facebook ka token khatam ho chuka hota hai (password badalne se bhi). Claude ko kahein ke Page dobara jor de; login aap khud karenge.', '"Instagram not linked": Page settings → Linked accounts mein Instagram dobara jorein.'],
  },
  {
    id: 'ai_marketing', name: 'AI Marketing app (social posts)', group: 'Social media and advertising', switch: 'none',
    switchNote: 'A separate app with its own buttons for every account.',
    manage: 'Social accounts are connected and disconnected inside the app.',
    does: ['Makes and schedules posts for Facebook, Instagram, YouTube, Pinterest and others'],
    cost: 'The app is free. Posting to TikTok would need a paid plan.',
    help: ['Alag app hai (marketing.…): posts banana, dekhna, manzoor karna aur schedule karna wahin hota hai.', 'Har social account ko jorna aur band karna bhi usi app mein hai.'],
    fix: ['ERROR: app band hai. Computer par "AI Marketing" chalu karein ya computer restart karein; yeh khud start hoti hai.'],
  },
  {
    id: 'meta_pixel', name: 'Meta Pixel and Conversions API', group: 'Social media and advertising', site: 'https://business.facebook.com/events_manager2', switch: 'store',
    switchNote: 'The store stops loading the Pixel and the server stops sending purchases to Meta. Ads can then not be measured.', backOn: BACK_TAG,
    manage: 'The Pixel and its server key belong together, so both are changed in the server settings only.',
    does: ['Tells Meta about product views, carts and sales, so ads can be measured', 'Only after the shopper agrees in the cookie notice'],
    cost: 'Free.',
    help: ['Pixel Facebook aur Instagram ke ishtihar ka nateeja naapta hai: kis ne dekha, cart mein dala, khareeda.', 'Purchase browser aur server dono se jati hai, ek hi number ke sath, taake Meta usay ek ginay.', '"Test connection" Meta se poochta hai ke Pixel mojood hai aur server ki key chalti hai.', 'OFF: dono raaste band. Ishtihar chal raha ho to band na karein, warna us ka nateeja nahi ginaa jayega.'],
    fix: ['"token" wala error: Events Manager → Settings → Conversions API mein naya token banta hai; Claude ko kahein, token aap khud paste karenge.', ...TAG_FIX('Meta').slice(1)],
  },
  {
    id: 'meta_domain', name: 'Meta domain check', group: 'Social media and advertising', site: 'https://business.facebook.com/settings/owned-domains', switch: 'none',
    switchNote: 'Only a line on the home page that proves the website is yours.',
    does: ['Proves to Meta that the website belongs to the store'], cost: 'Free.',
    help: ['Home page par aik chhupi line jo Meta ko batati hai ke website aap ki hai. Is ko chherna nahi chahiye.'],
    fix: ['"Tag missing": website ka naya version theek se nahi laga. Claude ko batayein.'],
  },
  {
    id: 'meta_catalog', name: 'Meta Commerce Manager (catalog)', group: 'Social media and advertising', site: 'https://business.facebook.com/commerce', switch: 'none',
    switchNote: 'Not connected. The product feed for it is ready.',
    fixed: { status: 'OFF', detail: 'Not connected. The store’s product feed /feeds/products.xml is ready for it.', action: 'Only if you want catalog ads: in Commerce Manager add a data feed with the address /feeds/products.xml (daily).' },
    does: ['Products for catalog ads on Facebook and Instagram'], cost: 'The catalog is free. Catalog ads cost money.',
    help: ['Catalog sirf product wale ishtihar ke liye chahiye. Facebook/Instagram ki "Shop" Pakistan mein nahi milti.', 'Zaroorat ho to Commerce Manager mein data feed ka address /feeds/products.xml lagayein (roz).', 'Sehat, adult aur mana shuda products is feed se khud hat jate hain.'],
    fix: ['Meta kisi product ko refuse kare to us ki wajah Commerce Manager → Issues mein likhi hoti hai.'],
  },
  {
    id: 'meta_shops', name: 'Facebook and Instagram Shops', group: 'Social media and advertising', switch: 'none',
    switchNote: 'Meta does not offer it in Pakistan.', fixed: { status: 'NOT_ELIGIBLE', detail: 'Meta does not offer Shops to businesses in Pakistan.' },
    does: ['Buying inside Facebook and Instagram'], cost: 'Not offered in Pakistan.',
    help: ['Facebook/Instagram ke andar khareedari wali dukaan Meta Pakistan ke liye nahi deta. Post aur ishtihar ka link website par hi aata hai.'],
    fix: ['Is ka koi jaiz hal nahi; ghalat mulk likh kar banana account band karwa sakta hai.'],
  },
  {
    id: 'tiktok_pixel', name: 'TikTok Pixel', group: 'Social media and advertising', site: 'https://ads.tiktok.com/', setup: { label: 'Events Manager', url: 'https://ads.tiktok.com/i18n/events_manager' }, switch: 'store',
    switchNote: 'The store stops loading the TikTok Pixel. TikTok ads can then not be measured.', backOn: BACK_TAG,
    idField: { label: 'Pixel ID', example: 'CXXXXXXXXXXXXXXXXXXX' },
    does: ['Tells TikTok about product views, carts and sales, so ads can be measured', 'Only after the shopper agrees in the cookie notice'],
    cost: 'The Pixel is free. Ads cost money and are not switched on.',
    help: ['TikTok ke ishtihar ka nateeja naapta hai. Ishtihar na chal raha ho to bhi muft chalta rehta hai.', 'TikTok bahar se ID ki tasdeeq nahi karne deta, is liye yahan sirf "CONNECTED" likha aata hai. Pakki tasdeeq Events Manager mein hoti hai.', 'OFF: dukaan par TikTok ka code load nahi hota.'],
    fix: ['Events Manager mein "No activity": dukaan khol kar cookie notice mein "Accept all" karein, ek product dekhein, phir 20 minute baad dobara dekhein.', ...TAG_FIX('TikTok').slice(1)],
  },
  {
    id: 'pinterest_domain', name: 'Pinterest website claim', group: 'Social media and advertising', site: 'https://www.pinterest.com/settings/claim', switch: 'none',
    switchNote: 'Only a line on the home page that proves the website is yours.',
    does: ['Pins from the website carry the store’s name'], cost: 'Free.',
    help: ['Is se Pinterest par website ke products ke sath dukaan ka naam aata hai.'],
    fix: ['Pinterest mein dobara "Claim" likha aaye to Settings → Claimed accounts mein "Claim" dabayein.'],
  },
  {
    id: 'pinterest_ads', name: 'Pinterest ads and catalog', group: 'Social media and advertising', switch: 'none',
    switchNote: 'Pinterest does not offer it in Pakistan.', fixed: { status: 'NOT_ELIGIBLE', detail: 'Pinterest does not offer ads and catalogs to accounts in Pakistan.' },
    does: ['Product ads on Pinterest'], cost: 'Not offered in Pakistan.',
    help: ['Pinterest ke ishtihar aur catalog Pakistan ke account ko nahi milte. Aam pins muft lagti hain.'],
    fix: ['Is ka koi jaiz hal nahi; aam pins jari rakhein.'],
  },
  // ---------------------------------------------------------------- SEO and analytics
  {
    id: 'sitemap', name: 'Sitemap (sitemap.xml)', group: 'SEO and analytics', switch: 'none', essential: true,
    switchNote: 'Always on: without it Google and Bing find new products much later.',
    does: ['Gives Google and Bing the list of all pages'], cost: 'Free.',
    help: ['Dukaan ke tamam pages ki list jo Google aur Bing khud parhte hain. Naya product khud shamil ho jata hai.', 'Is ko band nahi kiya jata, warna naye products Google mein bohat der se aayenge.'],
    fix: ['ERROR: dukaan ka server ruk gaya ya products abhi load ho rahe hain. 2 minute baad "Test connection" dabayein.'],
  },
  {
    id: 'indexnow', name: 'Bing and IndexNow', group: 'SEO and analytics', site: 'https://www.bing.com/webmasters', switch: 'store',
    switchNote: 'New and changed products are not reported to Bing.', backOn: 'Nothing new is needed. Products that changed in between are reported then, so nothing is lost.',
    does: ['Tells Bing, Yandex and others within 30 minutes that a product is new or changed'],
    run: [{ label: 'Report changes now', path: '/api/admin/integrations/run', body: { id: 'indexnow' } }],
    cost: 'Free.', limits: 'Up to 10,000 addresses in one report.',
    help: ['Naya product ya badli hui qeemat ki khabar Bing aur Yandex ko khud 30 minute ke andar jati hai.', '"Report changes now" se abhi bhejein. Kuch badla na ho to kuch nahi jata.', 'OFF: khabar rukti hai. ON karne par darmiyan mein badle products bhi bhej diye jate hain.'],
    fix: ['"HTTP 429": Bing ne kaha thori der baad; agli dafa khud ho jata hai.', '"HTTP 403": dukaan ki chhoti key wali file nahi khul rahi; Claude ko batayein.'],
  },
  {
    id: 'clarity', name: 'Microsoft Clarity', group: 'SEO and analytics', site: 'https://clarity.microsoft.com/', switch: 'store',
    switchNote: 'The store stops loading Clarity: no new recordings or heat maps while it is off.', backOn: BACK_TAG,
    idField: { label: 'Project ID', example: 'abcde12345' },
    does: ['Recordings and heat maps: where shoppers tap, scroll and leave', 'Only after the shopper agrees in the cookie notice'],
    cost: 'Free.', limits: 'Recordings are kept for 30 days by Microsoft.',
    help: ['Clarity dikhata hai ke customer page par kahan click karta hai, kahan tak scroll karta hai aur kahan se chala jata hai.', 'Recordings dekhne ke liye "Sign in" dabayein.', 'Sirf ijazat dene wale customer ki recording banti hai.', '"Test connection" Microsoft se poochta hai ke yeh project mojood hai.'],
    fix: TAG_FIX('Clarity'),
  },
  // ---------------------------------------------------------------- Automation platforms
  {
    id: 'make', name: 'Make.com', group: 'Automation platforms', site: 'https://www.make.com/en/login', setup: { label: 'Usage and plan', url: 'https://www.make.com/en/pricing' }, switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    does: ['Writes every new order and status change into a Google Sheet', 'Can pass events on to Gmail, Slack, Telegram and other apps'],
    cost: 'Free plan.', limits: 'Free plan: 1,000 credits a month (an order uses about 2) and 2 active scenarios.',
    help: ['Make naye order ki khabar khud Google Sheet mein likhta hai: waqt, order number, raqam, product, shehar. Customer ka naam, phone ya address us mein nahi jata.', ...KEY_STEPS('Make'), '"Test connection" se ek farzi khabar jati hai: sheet mein ek namoona line aani chahiye, usay baad mein mita dein.'],
    fix: [...KEY_FIX('Make'), 'Make ke andar scenario ka apna ON button bhi hota hai; dono ON hone chahiye.'],
    tips: ['Make mein scenario ya us ka webhook delete na karein; warna naya banana parega.', 'Free plan ke credits khatam hon to khabrein Make mein ruk jati hain, dukaan par asar nahi hota.'],
  },
  {
    id: 'zapier', name: 'Zapier', group: 'Automation platforms', site: 'https://zapier.com/app/home', setup: { label: 'Private app', url: 'https://developer.zapier.com/' }, switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    does: ['Starts a Zap on a new order, a status change or a stock change', 'Can change an order status or the stock from another app'],
    cost: 'Free plan.', limits: 'Free plan: 100 tasks a month, Zaps with 2 steps.',
    help: ['Zapier mein hamari apni private app "Anokha Shopping Hub" hai: naya order, status aur stock badalne par Zap chalta hai.', ...KEY_STEPS('Zapier'), 'Zap banate waqt app ka naam "Anokha Shopping Hub" talash karein, phir "Sign in" par key paste karein.'],
    fix: [...KEY_FIX('Zapier'), 'Zapier mein Zap band karne se us ka webhook dukaan se khud hat jata hai; Zap dobara ON karne par khud wapas lagta hai.'],
    tips: ['Zapier ko order ka status badalne ki ijazat (orders:write) tab hi dein jab waqai zaroorat ho.'],
  },
  {
    id: 'n8n', name: 'n8n', group: 'Automation platforms', site: 'https://n8n.io/', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    tested: 'December 2026, on a test computer with made-up orders: new orders, signed events and the WooCommerce stock.',
    does: ['The same as Make and Zapier, on your own computer or server', 'Three ready workflows are in the docs/api folder'],
    cost: 'Free on your own computer.', limits: 'It needs a computer that is always on and about 1 GB of free memory.',
    help: ['n8n Make aur Zapier jaisa hai magar apne computer ya server par chalta hai, is liye mahana fees nahi.', ...KEY_STEPS('n8n'), 'Tayyar namoone (naye orders, dastakhat-shuda events, WooCommerce ka stock) GitHub ke docs/api folder mein hain.'],
    fix: KEY_FIX('n8n'),
    tips: ['Dukaan ke server ki memory (2 GB) n8n ko dukaan ke saath chalane ke liye kam hai; alag server par lagayein.'],
  },
  {
    id: 'other', name: 'Another program (own API key)', group: 'Automation platforms', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    does: ['Any program that can call a web API: an app, a script, a warehouse system'],
    cost: 'The store API is free.', limits: 'Each key has its own limit of requests a minute.',
    help: ['Jis program ka naam is list mein nahi, us ke liye yahan se key banayein.', ...KEY_STEPS('us program'), '"API & webhooks" mein "Documentation" har kaam ka tareeqa batati hai.'],
    fix: KEY_FIX('woh program'),
  },
  {
    id: 'public_api', name: 'Store API', group: 'Automation platforms', switch: 'none',
    switchNote: 'Each program has its own switch; keys are in "API & webhooks".',
    does: ['The door through which Make, Zapier, n8n, an ERP or an AI agent works with the store'], cost: 'Free.',
    help: ['Dukaan ka apna darwaza jis se doosre programs kaam karte hain. Har program ki apni key aur apna switch hai.', 'Keys aur documentation "API & webhooks" mein hain.'],
    fix: ['"The API did not start": dukaan chalti rehti hai, sirf doosre programs rukte hain. Server restart karein ya Claude ko batayein.'],
  },
  {
    id: 'public_api_webhooks', name: 'Store webhooks (events)', group: 'Automation platforms', switch: 'none',
    switchNote: 'Each program has its own switch.',
    does: ['Sends "new order", "status changed" and "stock changed" to the connected programs'], cost: 'Free.', limits: 'Events are kept for 30 days; each one is tried 8 times within about 2 days.',
    help: ['Naya order ya status badalte hi jude hue programs ko khabar jati hai. Jawab na mile to taqreeban 2 din tak 7 dafa dobara koshish hoti hai.', 'Customer ka naam, phone, e-mail ya address khabar mein nahi hota.'],
    fix: ['"Switched off because the receiver did not answer": jis program ko khabar jati thi woh band tha. Usay chalu karein, phir "API & webhooks" mein "Switch on", phir "Send missed events".'],
  },
  // ---------------------------------------------------------------- Marketplaces
  {
    id: 'daraz', name: 'Daraz', group: 'Marketplaces', site: 'https://sellercenter.daraz.pk/', setup: { label: 'Daraz Open Platform', url: 'https://open.daraz.com/' }, switch: 'none',
    switchNote: 'Not connected yet.', fixed: { status: 'OFF', detail: 'Not connected.', action: 'It needs your Daraz seller account and an app that Daraz approves on its Open Platform.' },
    does: ['Could bring Daraz orders and stock together with the store'], cost: 'Daraz takes a commission on sales.',
    help: ['Daraz ke orders aur stock ko dukaan se jorna mumkin hai, magar pehle aap ka Daraz seller account chahiye.', 'Phir Daraz Open Platform par app ki manzoori leni hoti hai; yeh Daraz deta hai.'],
    fix: ['Pehle Daraz Seller Center mein login kar ke dekhein ke account chalu hai.'],
  },
  {
    id: 'shopify', name: 'Shopify', group: 'Marketplaces', site: 'https://accounts.shopify.com/', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    does: ['Keeps the stock of a Shopify shop and this store the same (through Make, Zapier or n8n)', 'Shopify product files can be imported in Seller Center'],
    cost: 'Shopify is a paid monthly plan. Shopify Payments is not offered in Pakistan.',
    help: ['Sirf tab kaam ka hai jab aap ki ya kisi seller ki Shopify dukaan ho. Is dukaan ko Shopify ki zaroorat nahi.', 'Products laane ke liye: Seller Center → Import mein Shopify ki CSV file.', ...KEY_STEPS('Shopify wale program')],
    fix: KEY_FIX('Shopify wala program'),
  },
  {
    id: 'woocommerce', name: 'WooCommerce', group: 'Marketplaces', site: 'https://woocommerce.com/', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    tested: 'December 2026, on a test computer: a stock change in WooCommerce changed the stock of a made-up product here.',
    does: ['A WordPress shop can send its stock to this store (through n8n)', 'WooCommerce product files can be imported in Seller Center'],
    cost: 'The plugin is free. The WordPress hosting costs money.', limits: 'Stock goes one way (WooCommerce to here), simple products only.',
    help: ['Agar kisi seller ki WordPress dukaan hai to us ka stock khud yahan aa sakta hai. Rasta: WooCommerce → n8n → dukaan ki API.', ...KEY_STEPS('WooCommerce wale program')],
    fix: KEY_FIX('WooCommerce wala program'),
  },
  // ---------------------------------------------------------------- Couriers
  ...([['postex', 'POSTEX', 'PostEx', 'https://merchant.postex.pk/'], ['leopards', 'LEOPARDS', 'Leopards', 'https://merchantapi.leopardscourier.com/'], ['trax', 'TRAX', 'Trax (Sonic)', 'https://sonic.pk/']] as const).map(
    ([id, account, name, site]): Platform => ({
      id: `courier_${id}`, name, group: 'Couriers', site, switch: 'courier', careful: true, tab: { id: 'ORDERS', label: 'Open couriers' },
      switchNote: `No new parcel can be booked with ${name}, and parcels already on the way are no longer followed by themselves.`,
      backOn: 'No new key is needed. Parcels that were on the way are followed again and catch up at the next check.',
      does: ['Books parcels and prints labels', 'Follows parcels and moves the order by itself'],
      run: [{ label: 'Update tracking now', path: '/api/couriers/sync' }],
      cost: 'The link is free. The courier charges for each parcel.', limits: 'Parcels on the way are checked by themselves every 2 hours.',
      help: [`${name} ka account jurne ke baad parcel yahin se book hota hai aur label nikalta hai.`, 'Key "Open couriers" mein lagti hai (Orders ke upar "Couriers").', '"Test connection" sirf rabta dekhta hai; koi booking nahi hoti.', '"Update tracking now" raaste wale parcels ka haal abhi mangwata hai.', 'OFF ke liye "OFF" likh kar tasdeeq karni hoti hai, kyun ke nayi booking band ho jati hai aur raaste wale parcels ka haal khud nahi badalta. Pehle raaste wale parcels pohanchne dein.', '"Disconnect" saved key mita deta hai. Parcel raaste mein ho to dukaan ijazat nahi deti.'],
      fix: ['"Invalid token" ya "unauthorized": courier ke portal se nayi API key lein aur "Open couriers" mein paste karein.', '"Could not reach the courier ... Nothing was sent": courier ke server ne us waqt connection nahi khola. Dukaan khud 3 dafa koshish karti hai, aur khudkar check 30 second baad dobara dekhta hai; yeh tab hi nazar aata hai jab server kuch der band rahe. Courier ko kuch nahi bheja gaya: thori der baad "Test connection" ya booking dobara dabayein.', 'Ghanton tak yahi rahe to courier ki support ko batayein ke un ka API server jawab nahi de raha.'],
    })
  ),
  ...([['tcs', 'TCS', 'https://www.tcsexpress.com/'], ['mnp', 'M&P', 'https://www.mulphilog.com/']] as const).map(
    ([id, name, site]): Platform => ({
      id: `courier_${id}`, name, group: 'Couriers', site, switch: 'none', tab: { id: 'ORDERS', label: 'Open orders' },
      switchNote: 'No automatic booking. You can write the tracking number on the order by hand.',
      fixed: { status: 'OFF', detail: 'No automatic booking; booking by hand with a tracking number works.', action: `Only if you have a ${name} business account: ask ${name} for API access and its documentation.` },
      does: ['Parcels booked by hand, with the tracking number on the order'], cost: 'The courier charges for each parcel.',
      help: [`${name} se parcel khud book karein aur tracking number order par likh dein; customer ko tracking link mil jata hai.`, `Khud-kaar booking ke liye ${name} se business account aur API ki ijazat leni hoti hai.`],
      fix: ['Tracking link na khule to number mein space ya ghalti dekhein.'],
    })
  ),
  // ---------------------------------------------------------------- Payments
  {
    id: 'payments_local', name: 'Cash on delivery, bank, Easypaisa, JazzCash…', group: 'Payments', switch: 'none', essential: true, tab: { id: 'SETTINGS', label: 'Open payment settings' },
    switchNote: 'Protected: each method has its own switch in Settings, so that checkout is never closed by accident.',
    does: ['Payment methods the customer sees at checkout'], cost: 'No fee from the store.',
    help: ['Checkout par jo tareeqe nazar aate hain: COD, bank, Raast, Easypaisa, JazzCash, NayaPay, SadaPay.', 'Har tareeqa "Open payment settings" mein alag se on ya off hota hai.', 'In mein paisa aap ke account mein seedha aata hai aur aap khud tasdeeq karte hain.'],
    fix: ['"No method switched on": foran "Open payment settings" mein kam az kam COD on karein, warna koi order nahi de sakega.'],
  },
  {
    id: 'payments_gateway', name: 'Online payments (cards, JazzCash and Easypaisa merchant API)', group: 'Payments', switch: 'none',
    switchNote: 'Not connected: it needs a merchant account in your name.', manage: 'The keys come from the payment company after its agreement with you; they are set on the server.',
    does: ['Customers pay by card or wallet and the order is marked as paid by itself'], cost: 'The provider takes a fee on each payment.',
    help: ['Card se payment ke liye gateway company ke sath aap ke naam ka merchant account aur agreement chahiye.', 'Dukaan ka hissa tayyar hai; company ki keys milne par jorte hain.'],
    fix: ['Merchant account ke liye CNIC, bank account aur website maangi jati hai; company khud rabta karti hai.'],
  },
  // ---------------------------------------------------------------- Customer communication
  {
    id: 'resend', name: 'E-mail (Resend)', group: 'Customer communication', site: 'https://resend.com/emails', setup: { label: 'Domains', url: 'https://resend.com/domains' }, switch: 'none', essential: true,
    switchNote: 'Protected: login codes and order e-mails go through it.',
    does: ['Sends order e-mails, login codes and your alerts'],
    run: [{ label: 'Send me a test e-mail', path: '/api/admin/integrations/run', body: { id: 'resend' } }],
    cost: 'Free plan.', limits: 'Free plan: 3,000 e-mails a month and 100 a day.',
    help: ['Order ki e-mail, login code aur aap ke alerts isi se jate hain.', '"Send me a test e-mail" sirf aap ko (dukaan ke malik ko) ek e-mail bhejta hai.', 'Free plan mein roz 100 e-mail hain (din Pakistan ke waqt subah 5 baje badalta hai). Pehle login codes: yaad-dehani aur sellers ki order e-mails 60 par, baqi e-mails 85 par ruk jati hain, codes kabhi nahi rokay jate.', '"Use" mein aaj ki ginti hai. "held back" = had ki wajah se nahi bheji gayin, "failed" = bhejne par bhi nahi gayin.', 'Is ko yahan se band nahi kar sakte, warna admin ka login code bhi nahi aayega.'],
    fix: ['"DKIM missing" ya "SPF missing": Cloudflare → DNS se Resend wali line hat gayi hai. Resend → Domains mein sahi line likhi hoti hai, wahi dobara lagayein.', 'E-mail na aaye to pehle Spam dekhein, phir Resend → Emails mein us ka haal.'],
  },
  {
    id: 'whatsapp', name: 'WhatsApp Business (Cloud API)', group: 'Customer communication', site: 'https://business.facebook.com/wa/manage/home/', setup: { label: 'Phone numbers', url: 'https://business.facebook.com/wa/manage/phone-numbers/' }, switch: 'store', careful: true,
    switchNote: 'The store sends no WhatsApp message through the API. The normal WhatsApp buttons on the website keep working.', backOn: 'Nothing new is needed. Messages of the off time are not sent later.',
    manage: 'The number and its key are set on the server after you add the number at Meta.',
    does: ['Sends you the daily video for a yes or no', 'Customer messages need the store’s own number first'],
    cost: 'Messages you start are paid; billing is not switched on.', limits: 'Replies to customers: 1,000 a month free. Meta’s test number reaches only 5 chosen numbers.',
    help: ['Yeh WhatsApp ki business wali API hai, aap ke phone wali WhatsApp app nahi.', 'Abhi Meta ka test number laga hai. Asli kaam ke liye aisa number chahiye jo kisi WhatsApp app par na chal raha ho.', 'Number lagane ka code aap ke phone par aata hai; woh sirf Meta ke page par likhein.', 'OFF: API se koi message nahi jata. Website ke WhatsApp buttons chalte rehte hain.'],
    fix: ['"SANDBOX" ka matlab test number hai. WhatsApp Manager → Phone numbers → Add number se apna number lagayein.', '"Token" wala error: Meta ki key khatam hui; Claude ko kahein, login aap khud karenge.'],
    tips: ['Paise wala hissa (billing) aap ki ijazat ke baghair on nahi hota.'],
  },
  {
    id: 'whatsapp_webhook', name: 'WhatsApp delivery reports', group: 'Customer communication', site: 'https://business.facebook.com/wa/manage/home/', switch: 'none',
    switchNote: 'Off until the store has its own WhatsApp number.', manage: 'Two values go into the server settings after the number is added at Meta.',
    does: ['Shows whether a WhatsApp message was delivered and read'], cost: 'Free.',
    help: ['Message pohancha, parha gaya ya fail hua: yeh khabar Meta dukaan ko deta hai.', 'Apna WhatsApp number lagne ke baad server ki settings mein do values daalni hoti hain, phir khud chalta hai.'],
    fix: ['Pehle WhatsApp ka apna number lagayein; us ke baghair is ka kaam nahi.'],
  },
  // ---------------------------------------------------------------- CRM and ERP
  {
    id: 'hubspot', name: 'HubSpot (CRM)', group: 'CRM and ERP', site: 'https://app.hubspot.com/', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    does: ['Orders as deals in a free customer list (through Make or Zapier)'], cost: 'Free CRM plan.', limits: 'The free plan has its own limits on users and contacts; see HubSpot.',
    help: ['CRM ka matlab: customers aur orders ka register jahan team follow-up karti hai. Shuru ke liye HubSpot sab se asaan hai.', 'Order ki khabar mein customer ka naam ya phone nahi hota; woh sirf us key ko milta hai jis ko "customers:contact" ki ijazat di ho.', ...KEY_STEPS('HubSpot wale program')],
    fix: KEY_FIX('HubSpot wala program'),
  },
  {
    id: 'zoho', name: 'Zoho CRM', group: 'CRM and ERP', site: 'https://www.zoho.com/crm/', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    does: ['Orders as deals in Zoho (through Make or Zapier)'], cost: 'Free plan.', limits: 'The free plan has a daily limit of API calls.',
    help: ['HubSpot jaisa CRM. Dono mein se ek hi chunein.', ...KEY_STEPS('Zoho wale program')], fix: KEY_FIX('Zoho wala program'),
  },
  {
    id: 'odoo', name: 'Odoo (ERP)', group: 'CRM and ERP', site: 'https://www.odoo.com/web/login', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    does: ['Accounts, stock and orders in one business system'], cost: 'Connecting from outside needs the paid Custom plan.',
    help: ['ERP ka matlab: hisab, stock aur orders ek hi business software mein. Chhoti dukaan ko abhi zaroorat nahi.', ...KEY_STEPS('Odoo')], fix: KEY_FIX('Odoo'),
  },
  {
    id: 'erpnext', name: 'ERPNext', group: 'CRM and ERP', site: 'https://frappecloud.com/', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    does: ['Accounts, stock and orders in one open-source business system'], cost: 'Free on your own server; their cloud is paid.', limits: 'It needs a server that is always on.',
    help: ['Odoo jaisa, magar apne server par muft. Hamesha on rehne wala server chahiye.', ...KEY_STEPS('ERPNext')], fix: KEY_FIX('ERPNext'),
  },
  // ---------------------------------------------------------------- AI agents and MCP
  {
    id: 'ai_agent', name: 'AI agents through MCP (Claude and others)', group: 'AI agents and MCP', site: 'https://claude.ai/', switch: 'api', switchNote: PAUSE, backOn: BACK_API,
    tested: '18 December 2026 on the live store with a made-up shop: the agent saw only what its key allowed.',
    does: ['An AI assistant can look up products, stock and orders in plain language', 'It sees only what its key allows'],
    cost: 'The store side is free. The AI app has its own price.', limits: 'Reading orders and customers has a daily limit, so the free database is never used up.',
    help: ['AI assistant (jaise Claude) dukaan se sawal pooch sakta hai: "aaj ke orders", "kis product ka stock kam hai".', ...KEY_STEPS('AI agent'), 'Agent ka address "API & webhooks" ke upar likha hai (…/api/v1/mcp).'],
    fix: KEY_FIX('AI agent wala program'),
    tips: ['Agent ko sirf "Read" wali permissions dein. "CAREFUL" wali se woh orders ya stock badal sakta hai.'],
  },
  {
    id: 'gemini', name: 'Google Gemini (the store’s own AI)', group: 'AI agents and MCP', site: 'https://aistudio.google.com/apikey', switch: 'none', tab: { id: 'SETTINGS', label: 'Open AI keys' },
    switchNote: 'Keys are added and removed in Settings → AI keys.', manage: 'Connect or disconnect a key in Settings → AI keys.',
    does: ['Writes product texts, answers customer messages and helps sellers'], cost: 'Free keys from Google AI Studio.', limits: 'Each Google account has its own free daily limit; when one key is used up the next one takes over.',
    help: ['Dukaan ka apna AI: product ki likhai, customer ke jawab aur seller ki madad.', 'Muft key Google AI Studio se milti hai; "Open AI keys" mein paste karein. Har doosre Google account ki key apni alag muft had rakhti hai.'],
    fix: ['"All keys are resting": aaj ki muft had khatam; dopahar 12 se 1 baje ke baad khud chalta hai, ya doosre Google account ki key shamil karein.', '"API key not valid": woh key Google ne band kar di; "Open AI keys" mein hata kar nayi lagayein.'],
  },
  // ---------------------------------------------------------------- Hosting and infrastructure
  {
    id: 'hosting', name: 'Store server', group: 'Hosting and infrastructure', switch: 'none', essential: true,
    switchNote: 'Protected: the website, Admin and Seller Center run on it.',
    does: ['Runs the website, Admin, Seller Center and the API'], cost: 'See "Cloud server" below.', limits: '2 GB of memory; free memory and disk are shown above.',
    help: ['Website, Admin aur Seller Center ek cloud server par chalte hain jo 24 ghante on rehta hai. Aap ka laptop band ho to bhi dukaan chalti hai.', 'Server har minute khud dekhta hai ke dukaan jawab de rahi hai; na de to khud dobara chala deta hai.'],
    fix: ['Memory ya disk kam likhi ho: Claude ko kahein ke server dekhe.', 'Dukaan na khule: 5 minute intezar karein; phir Desktop wale control panel se server dobara chalayein.'],
  },
  {
    id: 'cloudflare', name: 'Cloudflare (website address and protection)', group: 'Hosting and infrastructure', site: 'https://dash.cloudflare.com/', switch: 'none', essential: true,
    switchNote: 'Protected: without it nobody can open the website.',
    does: ['Brings visitors to the store and keeps attacks away'], cost: 'Free plan.',
    help: ['Cloudflare website ke address ko dukaan ke server se jorta hai aur hamlon se bachata hai.', '"Test connection" website ko bahar se khol kar dekhta hai, jaise customer dekhta hai.'],
    fix: ['ERROR: server par Cloudflare ka chhota program (tunnel) band hai. Woh khud dobara chalta hai; 5 minute mein theek na ho to Desktop wale control panel se server dobara chalayein.'],
  },
  {
    id: 'turnstile', name: 'Cloudflare Turnstile (bot check)', group: 'Hosting and infrastructure', site: 'https://dash.cloudflare.com/?to=/:account/turnstile', switch: 'none', essential: true,
    switchNote: 'Protected: it keeps robots out of login and sign-up.',
    does: ['Stops robots at login and sign-up'], cost: 'Free.',
    help: ['Login aur account banane par robots ko rokta hai. Yeh hifazat ka hissa hai, is liye yahan band karne ka button nahi.'],
    fix: ['"The secret is refused": Turnstile ki key badal gayi; Cloudflare → Turnstile mein sahi key dekhein aur Claude ko kahein.'],
  },
  {
    id: 'firebase', name: 'Firebase (database and customer login)', group: 'Hosting and infrastructure', site: 'https://console.firebase.google.com/', switch: 'none', essential: true,
    switchNote: 'Protected: products, orders and accounts are kept there.',
    does: ['Keeps products, orders and accounts', 'Customer login with Google or e-mail'], cost: 'Free plan (Spark).', limits: 'Free plan: 50,000 reads and 40,000 writes a day (counted in parts of 4 KB and 1 KB); it starts again between noon and 1 pm Pakistan time.',
    help: ['Dukaan ka database: products, orders, customers. Login bhi isi se hota hai.', 'Muft plan ki roz ki had hai; khatam ho jaye to dukaan apni copy se chalti rehti hai aur naye orders qataar mein rakhti hai.', '"Use" mein aaj ka andaza likha hota hai: dukaan khud ginti hai, thora zyada ginti hai, kam nahi. Google apna asal number sirf apni website par dikhata hai: Google Cloud Console → APIs & Services → Cloud Firestore API → Quotas → "Free daily read units".', 'Had ke qareeb: 60 % par aap ko e-mail aati hai. 75 % par woh kaam ruk jate hain jin ka koi intezar nahi karta (yaad-dihani ki e-mails, khud wale checks), taake login, checkout aur orders ke liye jagah bachi rahe.', 'Database ka backup roz khud banta hai aur dukaan ke server par rakha jata hai (aakhri 7); laptop on ho to us ki ek copy wahan bhi aati hai. "Last backup" mein us ka waqt likha hota hai; teen din na bane to e-mail aati hai.'],
    fix: ['"Daily free limit reached": kuch karne ki zaroorat nahi, dopahar 12 se 1 baje ke darmiyan had khud nayi hoti hai. Bar bar ho to Claude ko batayein.', '"Jobs that can wait are resting": dukaan theek chal rahi hai, sirf be-zaroori kaam naye din tak ruke hain.'],
  },
  {
    id: 'github', name: 'GitHub (code and security checks)', group: 'Hosting and infrastructure', site: 'https://github.com/', switch: 'none',
    switchNote: 'Only for new versions of the store; visitors never touch it.',
    does: ['Keeps the code and runs the security checks before each new version'], cost: 'Free.',
    help: ['Dukaan ka code yahan mehfooz rehta hai aur har naye version se pehle khud security checks chalte hain.', 'Yahan laal nishan aaye to naya version tab tak nahi lagta jab tak theek na ho; chalti dukaan par asar nahi.'],
    fix: ['"A check fails": naya version na lagayein; Claude ko kahein ke wajah dekhe.'],
  },
  {
    id: 'cloud_server', name: 'Cloud server (store on 24 hours)', group: 'Hosting and infrastructure', site: 'https://console.aws.amazon.com/', setup: { label: 'Bill and credits', url: 'https://console.aws.amazon.com/billing/home' }, switch: 'none',
    switchNote: 'Protected: the store runs on it.', fixed: { status: 'LIVE', detail: 'In use since 25 December 2026 (AWS). The store does not read the bill by itself; free memory and disk are shown at "Store server".', okAt: '2026-12-25T17:05:50.000Z' },
    does: ['Keeps the store online when your own computer is off'], cost: 'Nothing to pay while the AWS credits last (until 22 December 2027).', limits: 'After the credits end it costs about 22 US dollars a month: decide before December 2027.',
    help: ['Dukaan 25 December 2026 se AWS ke server par hai aur laptop band hone par bhi chalti hai.', 'Kharcha abhi AWS ke credits se katta hai. Bill "Bill and credits" ke button se dekha ja sakta hai.', 'Purana laptop wala nizam sirf hangami wapsi ke liye rakha hai; dono ek saath kabhi na chalayein.'],
    fix: ['AWS se bill ya credits ki e-mail aaye to Claude ko dikhayein, khud koi service band ya on na karein.'],
  },
];

export const platformById = (id: string) => PLATFORMS.find((p) => p.id === id);
/** Platforms that work with the store through an API key */
export const API_PLATFORMS = PLATFORMS.filter((p) => p.switch === 'api').map((p) => p.id);
export const STORE_SWITCHES = PLATFORMS.filter((p) => p.switch === 'store').map((p) => p.id);

const NAMES: [RegExp, string][] = [
  [/zapier/i, 'zapier'], [/\bmake\b|make\.com/i, 'make'], [/woo/i, 'woocommerce'], [/shopify/i, 'shopify'], [/hubspot/i, 'hubspot'], [/zoho/i, 'zoho'], [/odoo/i, 'odoo'],
  [/erpnext/i, 'erpnext'], [/n8n/i, 'n8n'], [/\b(ai|mcp|claude|agent|chatgpt)\b/i, 'ai_agent'],
];
/** The platform a key belongs to: as chosen when it was made, or (older keys) from its name */
export const platformOfKey = (platform: unknown, name: string) =>
  typeof platform === 'string' && API_PLATFORMS.includes(platform) ? platform : NAMES.find(([re]) => re.test(name))?.[1] || 'other';

/** The "?" guides of all platforms, in the form of src/data/helpGuides.ts */
export const PLATFORM_GUIDES = Object.fromEntries(
  PLATFORMS.map((p) => [
    `admin.integration.${p.id}`,
    {
      title: p.name,
      what: p.does.join('. ') + '.',
      steps: p.help,
      tips: [...p.fix.map((f) => `Masla ho to: ${f}`), ...(p.tips || []), `Kharcha: ${p.cost}${p.limits ? ` ${p.limits}` : ''}`],
    },
  ])
);
