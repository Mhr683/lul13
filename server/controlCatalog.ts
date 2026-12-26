import type { AdminTab } from '../src/services/adminRoles';

// Every function of the four programs that the owner can switch in Admin → Control, what happens when it is off, and the
// server routes that then refuse. Only data; the switches are in server/functionSwitches.ts, the rules in controlCenter.ts.
//
// A new function gets a line here in the same commit. scripts/control-switches-test.ts checks that every route written
// here exists and that every changing route of customers and sellers is either here or in NOT_SWITCHED with a reason.

export type Program = 'store' | 'seller' | 'marketing' | 'auto';
export type Route = [method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string];
export interface Fn {
  id: string;
  program: Program;
  name: string;
  /** what happens when it is off (shown before and after switching) */
  off: string;
  /** what a customer or seller reads when they try it */
  say?: string;
  /** the word OFF has to be typed: orders or money depend on it */
  careful?: true;
  /** can be different for one shop */
  shops?: true;
  routes?: Route[];
}

const store = (id: string, name: string, off: string, more: Partial<Fn> = {}): Fn => ({ id: `store.${id}`, program: 'store', name, off, ...more });
const seller = (id: string, name: string, off: string, more: Partial<Fn> = {}): Fn => ({ id: `seller.${id}`, program: 'seller', name, off, shops: true, ...more });
const auto = (id: string, name: string, off: string): Fn => ({ id: `auto.${id}`, program: 'auto', name, off });
const marketing = (id: string, name: string, off: string, more: Partial<Fn> = {}): Fn => ({ id: `marketing.${id}`, program: 'marketing', name, off, ...more });

export const FUNCTIONS: Fn[] = [
  // ------------------------------------------------------------------ customer website
  store('orders', 'New orders (checkout)', 'Nobody can place a new order. Products and prices stay visible, bags are kept, and orders already placed go on as usual.', {
    careful: true,
    say: 'The store is not taking new orders at the moment. Your bag is kept; please try again later.',
  }),
  store('emailLogin', 'Login with a code by e-mail', 'Customers log in with Google or a password only; no codes are sent for login.', {
    careful: true,
    say: 'Login with an e-mail code is switched off for now. Please use Google or your password.',
    routes: [['POST', '/api/auth/email-code']],
  }),
  store('codes', 'Discount codes in the bag', 'No code can be used: store codes, sellers’ codes and the welcome code.', { say: 'Discount codes are switched off for now.', routes: [['POST', '/api/codes/check']] }),
  store('bundles', 'Bundles (products together at one price)', 'Bundle offers are not shown and not counted in new orders. Sellers keep their bundles.'),
  store('cancel', 'Customers cancel their own order', 'Customers cannot cancel an order themselves; you and the seller still can.', { careful: true, say: 'Orders cannot be cancelled here for now. Please contact us with the help button.' }),
  store('returns', 'New return requests', 'Customers cannot send a new return request on the website. Requests already sent go on.', {
    careful: true,
    say: 'Return requests cannot be sent here for now. Please contact us with the help button.',
    routes: [['POST', '/api/returns'], ['POST', '/api/returns/upload']],
  }),
  store('reviews', 'Writing reviews', 'Customers cannot write new reviews. Reviews already there stay visible.', { say: 'Reviews are closed for now.', routes: [['POST', '/api/feedback'], ['POST', '/api/feedback/upload']] }),
  store('likes', 'Like and dislike on products', 'The two buttons are not shown.', { routes: [['POST', '/api/products/:id/react']] }),
  store('questions', 'Questions on products', 'Customers cannot ask new questions. Answered questions stay visible.', { say: 'Questions are closed for now.', routes: [['POST', '/api/products/:id/questions']] }),
  store('follow', 'Follow a shop', 'The follow button is not shown. Followers are kept.', { routes: [['POST', '/api/shops/:id/follow']] }),
  store('stockAlerts', '"Tell me when it is back"', 'The form on sold-out products is not shown. Who already asked still gets the e-mail.', { routes: [['POST', '/api/products/:id/stock-alert']] }),
  store('orderChat', 'Customer writes to the seller (order chat)', 'Customers cannot write in the chat of an order.', { say: 'The order chat is closed for now. Please contact us with the help button.', routes: [['POST', '/api/order-chat/send']] }),
  store('helpChat', 'AI help chat and voice', 'The AI chat is not shown; WhatsApp, e-mail form, phone and FAQs stay.', {
    say: 'The AI chat is switched off for now. Please use WhatsApp or the e-mail form.',
    routes: [['POST', '/api/ai/customer-support'], ['POST', '/api/helpline/voice']],
  }),
  store('contactForm', 'E-mail form in the help window', 'Customers cannot send the form; WhatsApp and phone stay.', { careful: true, say: 'The form is closed for now. Please use WhatsApp or phone.', routes: [['POST', '/api/helpline/contact-ticket']] }),
  store('phoneAlerts', 'Notifications on the customer’s device', 'No notifications are sent to customers’ phones and the switch for them is not shown. E-mails stay.', { say: 'Notifications are switched off for now.' }),
  store('addressFinder', 'Find my address on the map', 'The map is not shown at checkout; customers type their address.', { routes: [['POST', '/api/maps/reverse-geocode']] }),
  store('profilePhoto', 'Profile picture of customers', 'Customers cannot upload a new picture.', { say: 'Pictures cannot be uploaded for now.', routes: [['POST', '/api/me/photo']] }),
  store('currency', 'Prices in other currencies', 'Everybody sees prices in PKR only.'),
  store('wishlist', 'Wishlist (hearts)', 'The hearts and the wishlist page are not shown. Saved products come back when it is on again.'),
  store('share', 'Share buttons', 'The share buttons on products are not shown.'),
  store('installApp', 'Install the app', 'The "Install app" buttons are not shown. Installed apps keep working.'),
  store('slider', 'Big pictures on the home page', 'The moving pictures at the top of the home page are not shown.'),
  store('trending', 'Trending line on the home page', 'The line with trending products is not shown.'),
  store('categoriesBar', '"Shop by category" on the home page', 'The category pictures are not shown there; the menu stays.'),
  store('topSellers', 'Top sellers on the home page', 'The strip with the best shops is not shown.', { routes: [['GET', '/api/top-sellers']] }),
  store('boughtTogether', '"Often bought together"', 'The suggestions on the product page are not shown.', { routes: [['GET', '/api/products/:id/bought-together']] }),
  store('recentlyViewed', '"Recently viewed"', 'The strip with products looked at before is not shown.'),

  // ------------------------------------------------------------------ Seller Center
  { id: 'seller.apply', program: 'seller', name: 'New shops (seller applications)', off: 'Nobody can apply for a new shop. Shops already there are not touched.', say: 'New shops are not accepted at the moment.', routes: [['POST', '/api/seller/apply']] },
  seller('addProducts', 'Add new products', 'Sellers cannot add products (one by one or from a file). Products already there stay on sale and can be changed.', { say: 'The store has stopped new products for now. You can still change the ones you have.', routes: [['POST', '/api/seller/products/bulk']] }),
  seller('editProducts', 'Change products (price, stock, text)', 'Sellers cannot change prices, stock or texts. They can still take a product off sale.', {
    careful: true,
    say: 'The store has stopped product changes for now. You can still take a product off sale.',
    routes: [['POST', '/api/seller/products/:id/quick']],
  }),
  seller('deals', 'Flash deals', 'Sellers cannot start or change a flash deal. Deals already running go on to their end.', { routes: [['POST', '/api/seller/products/:id/flash']] }),
  seller('bundles', 'Bundles', 'Sellers cannot make or change bundles. To take the offers off the website, switch off "Bundles" under Customer website.', { routes: [['POST', '/api/seller/bundles'], ['POST', '/api/seller/bundles/:id/active'], ['POST', '/api/seller/bundles/:id/delete']] }),
  seller('codes', 'Own discount codes', 'Sellers cannot make or change codes. Codes already made still work.', { routes: [['POST', '/api/seller/codes'], ['POST', '/api/seller/codes/:code/active']] }),
  seller('design', 'Own shop look', 'Sellers cannot change the look of their shop. Looks already made stay.', { routes: [['POST', '/api/seller/shop-design']] }),
  seller('orders', 'Work on orders (status, packing, delivery)', 'Sellers can only look at their orders; you change them in Admin.', {
    careful: true,
    say: 'The store has taken over the orders for now. Please contact the store.',
    routes: [['POST', '/api/seller/orders/status'], ['POST', '/api/seller/orders/step'], ['POST', '/api/seller/orders/delivery'], ['POST', '/api/seller/orders/event'], ['POST', '/api/seller/orders/cancel-request/decline']],
  }),
  seller('couriers', 'Book couriers', 'Sellers cannot book a courier or choose their couriers. Labels already made can still be printed.', { careful: true, routes: [['POST', '/api/seller/couriers/book'], ['POST', '/api/seller/couriers/choose']] }),
  seller('returns', 'Answer return requests', 'Only you decide about returns; sellers can read them.', { careful: true, routes: [['POST', '/api/seller/returns/:id/respond']] }),
  seller('customerRecord', 'See a customer’s earlier orders', 'Sellers do not see how many parcels a phone number took or refused before.', { routes: [['GET', '/api/seller/orders/:id/customer-record']] }),
  seller('chat', 'Write to customers (order chat)', 'Sellers can read the chat of an order but not write.', { routes: [['POST', '/api/seller/order-chat/:orderId']] }),
  seller('chatAi', 'AI answers customers for the seller', 'The AI does not answer in the order chat any more; sellers answer themselves.', { routes: [['POST', '/api/seller/order-chat-ai']] }),
  seller('questions', 'Answer product questions', 'Sellers cannot answer questions; you can in Admin → Product Questions.', { routes: [['POST', '/api/seller/questions/:id/answer']] }),
  seller('reviews', 'Answer reviews', 'Sellers cannot answer reviews.', { routes: [['POST', '/api/seller/feedback/:id/reply']] }),
  seller('messages', 'Write to the store', 'Sellers cannot write new messages to you; they still read yours.', { routes: [['POST', '/api/seller/threads'], ['POST', '/api/seller/threads/:id/reply']] }),
  seller('assistant', 'AI assistant', 'The AI assistant of Seller Center is closed, and the supplier prices inside it.', { routes: [['POST', '/api/seller/ai/command'], ['POST', '/api/seller/ai/apply']] }),
  seller('aiTexts', 'AI writes product texts', 'No AI texts, no "write all again", no "Self fix it". Sellers write themselves.', {
    routes: [['POST', '/api/ai/generate-product-content'], ['POST', '/api/ai/enrich-csv-rows'], ['POST', '/api/seller/coach/rewrite-all'], ['POST', '/api/seller/coach/fix-brands'], ['POST', '/api/seller/coach/autofix']],
  }),
  seller('aiVideo', 'AI product videos and voice', 'Sellers cannot make AI videos. Videos already made stay.', {
    routes: [['POST', '/api/seller/coach/video-plan'], ['POST', '/api/seller/coach/voiceover'], ['POST', '/api/seller/coach/pro-video'], ['POST', '/api/seller/coach/video-save']],
  }),
  seller('whiteBackground', 'White background for pictures', 'The button gives a message instead of a new picture.', { routes: [['POST', '/api/seller/media/white-background']] }),
  seller('supplierPrices', 'Prices from the supplier', 'Sellers cannot compare or take over supplier prices.', { routes: [['POST', '/api/seller/ai/supplier-prices'], ['POST', '/api/seller/ai/supplier-prices/apply']] }),
  seller('coach', 'Shop Coach (score and advice)', 'The report with the score and the advice is not shown.', { routes: [['GET', '/api/seller/coach'], ['POST', '/api/seller/coach/hide']] }),
  seller('aiKeys', 'Own AI key', 'Sellers cannot save or remove an own AI key. Keys already saved go on.', { routes: [['POST', '/api/seller/ai-keys'], ['POST', '/api/seller/ai-keys/remove'], ['POST', '/api/seller/ai-keys/check-projects']] }),
  seller('traffic', 'Traffic (visits of the shop)', 'Sellers do not see the visits of their shop.', { routes: [['GET', '/api/seller/traffic']] }),
  seller('topSellers', 'Place among the top sellers', 'Sellers do not see their place.', { routes: [['GET', '/api/seller/top-sellers']] }),
  seller('profit', 'Profit and own costs', 'Sellers do not see the profit page and cannot enter costs. Earnings and payouts stay visible.', { routes: [['GET', '/api/seller/profit'], ['POST', '/api/seller/products/costs']] }),
  seller('wallet', 'Pay into the wallet', 'Sellers cannot send a new deposit. The balance stays visible.', { careful: true, routes: [['POST', '/api/seller/wallet/deposits'], ['POST', '/api/seller/wallet/upload']] }),
  seller('profile', 'Change profile and payout account', 'Sellers cannot change the shop name, contact or the account their money goes to.', { careful: true, routes: [['PUT', '/api/seller/profile'], ['POST', '/api/seller/payout-account'], ['POST', '/api/seller/payout-account/code'], ['POST', '/api/seller/business']] }),
  seller('shopBreak', 'Holiday (close the shop for some days)', 'Sellers cannot start a new break. A break that runs goes on until its day; the seller can still open the shop again.', { routes: [['POST', '/api/seller/break']] }),
  seller('helpers', 'Helpers (extra logins of a shop)', 'Helpers cannot work in the shop and nobody new can be invited. The owner of the shop can still remove helpers.', {
    say: 'Helpers are switched off for now. Please ask the owner of the shop.',
    routes: [['POST', '/api/seller/helpers'], ['POST', '/api/seller/helpers/:id/areas']],
  }),
  seller('phoneAlerts', 'Notifications on the seller’s device', 'No notifications for new orders and messages on sellers’ devices. E-mails stay.', { say: 'Notifications are switched off for now.' }),

  // ------------------------------------------------------------------ AI Marketing app (checked there: ai-marketing/server/control.ts)
  marketing('publish', 'Posts go out', 'Nothing is posted anywhere. Posts already planned wait and go out when you switch it on again; Autopilot makes no new ones meanwhile.', { careful: true }),
  marketing('autopilot', 'Autopilot', 'No automatic posts are made: no product posts and no daily video. Posts by hand stay possible.'),
  marketing('productPosts', 'Autopilot: product posts', 'Autopilot makes no product posts; the daily video stays.'),
  marketing('dailyVideo', 'Autopilot: post the daily video', 'The daily video is not posted; product posts stay.'),
  marketing('byHand', 'Write, change and approve posts by hand', 'Nobody can make, change, plan or approve posts in the app.'),
  marketing('aiTexts', 'AI writes captions', 'Autopilot takes the plain product text; the AI button gives a message.'),
  marketing('aiPictures', 'AI makes pictures', 'No new AI pictures.'),
  marketing('upload', 'Upload own pictures and videos', 'Nobody can upload files.'),
  marketing('accounts', 'Connect and remove social accounts', 'Accounts can be neither added nor removed. Connected accounts stay.', { careful: true }),
  marketing('team', 'Invite people and clients', 'Nobody new can be invited and no client added.'),
  marketing('members', 'Other people may open the app', 'Only you (super admin) can open the app; Autopilot goes on.'),
  marketing('numbers', 'Likes, comments and views of posts', 'The numbers are not read from the platforms any more.'),

  // ------------------------------------------------------------------ jobs that run by themselves
  auto('dailyVideo', 'Daily product video (3 pm)', 'The server makes no daily video, so there is none to post.'),
  auto('sellerMails', 'Advice e-mails to sellers', 'No welcome, start, account-health and low-stock messages to sellers.'),
  auto('lateDispatch', 'Warning to sellers for late parcels', 'Sellers get no warning when a parcel is not handed over in time.'),
  auto('aiTexts', 'AI writes missing product texts', 'The server does not write texts for products by itself any more.'),
  auto('seoReports', 'Google (SEO) reports by schedule', 'No reports are made by themselves; you can still make one in SEO & Google.'),
];

const BY_ID = new Map(FUNCTIONS.map((f) => [f.id, f]));
export const functionById = (id: string): Fn | undefined => BY_ID.get(id);

/** Functions that already have a switch of their own: Control shows their state and opens the place */
export interface Elsewhere {
  program: Program;
  name: string;
  where: string;
  tab: AdminTab;
  /** null = nothing to say about on or off (many settings) */
  state: (s: any) => boolean | null;
}
export const ELSEWHERE: Elsewhere[] = [
  { program: 'store', name: 'Cash on Delivery and its highest amount', where: 'Store & AI Settings', tab: 'SETTINGS', state: (s) => s.codEnabled !== false },
  { program: 'store', name: 'Bank transfer / Raast', where: 'Store & AI Settings', tab: 'SETTINGS', state: (s) => s.raastEnabled !== false },
  { program: 'store', name: 'NayaPay', where: 'Store & AI Settings', tab: 'SETTINGS', state: (s) => s.nayapayEnabled !== false },
  { program: 'store', name: 'JazzCash / Easypaisa QR', where: 'Store & AI Settings', tab: 'SETTINGS', state: (s) => s.walletQrEnabled === true },
  { program: 'store', name: 'Orders from other countries by quote', where: 'Store & AI Settings', tab: 'SETTINGS', state: (s) => s.allowInternationalManualQuotes !== false },
  { program: 'store', name: 'Delivery prices, taxes, store texts and policies', where: 'Store & AI Settings', tab: 'SETTINGS', state: () => null },
  { program: 'store', name: 'Welcome offer', where: 'Marketing & Growth', tab: 'GROWTH', state: (s) => s.welcomeOffer?.enabled === true },
  { program: 'store', name: 'Refer a friend', where: 'Marketing & Growth', tab: 'GROWTH', state: (s) => s.referral?.enabled === true },
  { program: 'store', name: '"Somebody just bought"', where: 'Marketing & Growth', tab: 'GROWTH', state: (s) => s.socialProofEnabled !== false },
  { program: 'store', name: 'Reminder e-mail for a bag left behind', where: 'Marketing & Growth', tab: 'GROWTH', state: (s) => s.abandonedCartEmailEnabled !== false },
  { program: 'store', name: 'Sales and flash deals', where: 'Marketing & Growth', tab: 'GROWTH', state: () => null },
  { program: 'store', name: 'Store discount codes, one by one', where: 'Promotions & Coupons', tab: 'COUPONS', state: () => null },
  { program: 'store', name: 'Google Analytics, pixels, Clarity, WhatsApp, couriers and all other outside services', where: 'Integrations', tab: 'INTEGRATIONS', state: () => null },
  { program: 'store', name: 'Buying guides and Google pages', where: 'SEO & Google', tab: 'SEO', state: () => null },
  { program: 'seller', name: 'Approve, stop or bring back a shop; its commission and payouts', where: 'Sellers & Payouts', tab: 'SELLERS', state: () => null },
  { program: 'seller', name: 'Banner "Become a seller"', where: 'Store & AI Settings', tab: 'SETTINGS', state: (s) => s.sellerBannerHidden !== true },
  { program: 'seller', name: 'Hide or lock one product', where: 'Products (all sellers)', tab: 'CATALOG', state: () => null },
  { program: 'seller', name: 'Stop one seller code or bundle', where: 'Promotions & Coupons', tab: 'COUPONS', state: () => null },
];

/** Not to be switched off, and why */
export const ALWAYS_ON: { program: Program; name: string; why: string }[] = [
  { program: 'store', name: 'Login with Google or password, and logout', why: 'Customers must always reach their account and orders.' },
  { program: 'store', name: 'Order tracking and "My orders"', why: 'Who paid or waits for a parcel must see the order.' },
  { program: 'store', name: 'Deleting the own account', why: 'Every customer has this right; Google and Apple ask for it.' },
  { program: 'store', name: 'Unsubscribe links', why: 'Every e-mail that advertises must have one that works.' },
  { program: 'store', name: 'Sitemap, robots.txt and policies', why: 'Google and the payment services need them.' },
  { program: 'seller', name: 'Earnings, payouts and wallet balance (reading)', why: 'Sellers must see their own money.' },
  { program: 'seller', name: 'Take a product off sale', why: 'A seller must be able to stop selling something at once.' },
  { program: 'seller', name: 'Sign out on all devices', why: 'A seller whose login was stolen must be able to stop it at once.' },
  { program: 'seller', name: 'Seller rules', why: 'Nobody sells without accepting them.' },
  { program: 'auto', name: 'Night backup, database and server watch', why: 'They protect the store’s data.' },
  { program: 'auto', name: 'Orders waiting in the queue, parcel tracking, wallet entries', why: 'Orders and money already on the way depend on them.' },
  { program: 'marketing', name: 'Reading posts, plan and history', why: 'So that you always see what was posted.' },
];

/** Routes of customers and sellers that change something and have no switch, with the reason (read by the test) */
export const NOT_SWITCHED: Record<string, string> = {
  'POST /api/auth/sync': 'login',
  'POST /api/auth/email-code/verify': 'a code already sent may be used',
  'POST /api/auth/step-up/start': 'login check',
  'POST /api/auth/step-up/email': 'login check',
  'POST /api/auth/step-up/code': 'login check',
  'POST /api/auth/step-up/resend': 'login check',
  'POST /api/auth/step-up/logout': 'login check',
  'POST /api/orders/create': 'store.orders, checked in the route (the waiting queue goes on)',
  'POST /api/orders/waiting/answer': 'answer to an order already placed',
  'POST /api/orders/updates': 'reading many orders at once',
  'POST /api/orders/cancel': 'store.cancel, checked in the route (staff use it too)',
  'POST /api/orders/respond-quote': 'answer to an order already placed',
  'POST /api/orders/:orderId/respond-quote': 'answer to an order already placed',
  'POST /api/shipping/calculate': 'retired, only answers that it is gone',
  'POST /api/checkout/calculate': 'retired, only answers that it is gone',
  'POST /api/checkout/courier-rates': 'the delivery price itself (each courier has a switch in Integrations)',
  'POST /api/checkout/email-code': 'part of store.orders',
  'POST /api/checkout/email-verify': 'part of store.orders',
  'POST /api/client-error': 'reports of page errors',
  'POST /api/csp-report': 'reports of browsers',
  'POST /api/account/deletion': 'right of the customer',
  'POST /api/account/deletion/code': 'right of the customer',
  'POST /api/account/deletion/keep': 'right of the customer',
  'POST /api/track/events': 'counting of visits (own setting and consent)',
  'POST /api/payments/tazapay/webhook': 'message of the payment service',
  'POST /api/payments/verifone/ipn': 'message of the payment service',
  'POST /api/webhooks/whatsapp': 'message of WhatsApp (switch in Integrations)',
  'PUT /api/me/profile': 'own data of the customer',
  'POST /api/me/addresses': 'own data of the customer',
  'DELETE /api/me/addresses/:id': 'own data of the customer',
  'POST /api/me/addresses/:id/default': 'own data of the customer',
  'POST /api/seller/security/sign-out-all': 'protects the login',
  'POST /api/seller/break/end': 'opens the shop again',
  'POST /api/seller/kyc/upload': 'a document alone does nothing: part of seller.apply and seller.profile',
  'POST /api/seller/business/cancel': 'takes the own request back',
  'POST /api/seller/close-request': 'only asks the store, which decides',
  'POST /api/seller/close-request/cancel': 'takes the own request back',
  'POST /api/feedback/check': 'only looks',
  'POST /api/shops/:id/unfollow': 'stopping is always possible',
  'POST /api/carts/save': 'own switch in Marketing & Growth',
  'POST /api/order-chat': 'only reads the chat',
  'POST /api/returns/status': 'only looks',
  'POST /api/push/on': 'store.phoneAlerts / seller.phoneAlerts, checked in the route',
  'POST /api/push/off': 'stopping is always possible',
  'POST /api/daily-video/render/:id': 'inner route with a signature',
  'POST /api/daily-video/make-now': 'test by hand on the server, with its secret',
  'POST /daily-video/:id/decide': 'link in the owner’s e-mail',
  'POST /api/seller/products': 'seller.addProducts / seller.editProducts, checked in controlCenter.ts',
  'POST /api/seller/products/:id/archive': 'always possible',
  'POST /api/seller/media/upload': 'pictures for products and messages; saving the product is what counts',
  'POST /api/seller/media/archive': 'tidying up own pictures',
  'POST /api/seller/media/from-link': 'pictures for products, like an upload; saving the product is what counts',
  'POST /api/seller/conduct/accept': 'seller rules',
  'POST /api/seller/notices/read': 'only marks as read',
  'POST /api/seller/activity/read': 'only marks as read',
  'POST /api/seller/helpers/:id/remove': 'stopping is always possible',
  'POST /api/seller/helper-invites/:id': 'saying yes to an invitation gives no access while helpers are off',
  'POST /api/seller/helper-leave': 'stopping is always possible',
};
