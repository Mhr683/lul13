// The public API's operations, described once: server/apiHub.ts makes the routes from this list, and the
// OpenAPI document (/api/v1/openapi.json) and the documentation page (/api/v1/docs) are written from the
// same list, so they cannot say something else than the server does.
import type { Scope } from './apiKeys';
import { SCOPES } from './apiKeys';

export const API_VERSION = '1.0.0';

export interface Schema {
  type: 'object' | 'array' | 'string' | 'integer' | 'number' | 'boolean';
  description?: string;
  enum?: readonly string[];
  properties?: Record<string, Schema>;
  required?: readonly string[];
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  format?: string;
  nullable?: boolean;
  default?: string | number | boolean;
  example?: unknown;
}
export interface Operation {
  id: string;
  method: 'get' | 'post' | 'patch' | 'delete';
  /** Below /api/v1, e.g. /products/{product_id} */
  path: string;
  tag: string;
  summary: string;
  description?: string;
  /** null = any valid key; 'public' = no key */
  scope: Scope | null | 'public';
  query?: Record<string, Schema>;
  body?: Schema;
  /** The Idempotency-Key header must be sent (a repeat would change something twice) */
  needsIdempotencyKey?: boolean;
  /** The answer holds a secret, which is never kept: no Idempotency-Key here */
  secretAnswer?: boolean;
  status?: number;
  response: Schema;
}

// ---------------------------------------------------------------- checking a request against a schema

/** The first few things that are wrong ([] = fine). Unknown fields are refused, so a typing mistake is noticed */
export function schemaErrors(s: Schema, v: unknown, at = ''): string[] {
  const where = at || 'body';
  if (v === null && s.nullable) return [];
  switch (s.type) {
    case 'object': {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return [`${where} must be an object`];
      const errors: string[] = [];
      for (const k of s.required || []) if ((v as any)[k] === undefined) errors.push(`${at ? `${at}.` : ''}${k} is required`);
      for (const [k, x] of Object.entries(v)) {
        const name = `${at ? `${at}.` : ''}${k.slice(0, 60)}`;
        if (!s.properties || !Object.prototype.hasOwnProperty.call(s.properties, k)) errors.push(`${name} is not a known field`);
        else errors.push(...schemaErrors(s.properties[k], x, name));
      }
      return errors.slice(0, 10);
    }
    case 'array': {
      if (!Array.isArray(v)) return [`${where} must be a list`];
      if (v.length < (s.minItems ?? 0)) return [`${where} needs at least ${s.minItems} entries`];
      if (v.length > (s.maxItems ?? 1000)) return [`${where} may have at most ${s.maxItems ?? 1000} entries`];
      return v.flatMap((x, i) => (s.items ? schemaErrors(s.items, x, `${where}[${i}]`) : [])).slice(0, 10);
    }
    case 'boolean':
      return typeof v === 'boolean' ? [] : [`${where} must be true or false`];
    case 'integer':
    case 'number':
      if (typeof v !== 'number' || !Number.isFinite(v)) return [`${where} must be a number`];
      if (s.type === 'integer' && !Number.isInteger(v)) return [`${where} must be a whole number`];
      if (s.minimum !== undefined && v < s.minimum) return [`${where} must be at least ${s.minimum}`];
      if (s.maximum !== undefined && v > s.maximum) return [`${where} must be at most ${s.maximum}`];
      return [];
    default:
      if (typeof v !== 'string') return [`${where} must be text`];
      if (s.enum && !s.enum.includes(v)) return [`${where} must be one of: ${s.enum.join(', ')}`];
      if (s.minLength !== undefined && v.trim().length < s.minLength) return [`${where} must have at least ${s.minLength} characters`];
      if (v.length > (s.maxLength ?? 500)) return [`${where} may have at most ${s.maxLength ?? 500} characters`];
      if (s.format === 'date-time' && Number.isNaN(Date.parse(v))) return [`${where} must be a date and time like 2026-12-18T10:00:00Z`];
      return [];
  }
}

/** Address parameters arrive as text: numbers and true/false are turned into their type, defaults filled in */
export function readQuery(defs: Record<string, Schema> | undefined, query: Record<string, unknown>): { values: Record<string, any> } | { errors: string[] } {
  const values: Record<string, any> = {};
  const errors: string[] = [];
  for (const k of Object.keys(query)) if (!defs || !Object.prototype.hasOwnProperty.call(defs, k)) errors.push(`${k.slice(0, 60)} is not a known parameter`);
  for (const [k, s] of Object.entries(defs || {})) {
    const raw = query[k];
    if (raw === undefined || raw === '') {
      if (s.default !== undefined) values[k] = s.default;
      continue;
    }
    if (typeof raw !== 'string') {
      errors.push(`${k} may be given once`);
      continue;
    }
    const v = s.type === 'integer' || s.type === 'number' ? Number(raw) : s.type === 'boolean' ? (raw === 'true' ? true : raw === 'false' ? false : raw) : raw;
    errors.push(...schemaErrors(s, v, k));
    values[k] = v;
  }
  return errors.length ? { errors: errors.slice(0, 10) } : { values };
}

// ---------------------------------------------------------------- shapes

const text = (description: string, extra: Partial<Schema> = {}): Schema => ({ type: 'string', description, ...extra });
const int = (description: string, extra: Partial<Schema> = {}): Schema => ({ type: 'integer', description, ...extra });
const amount = (description: string, extra: Partial<Schema> = {}): Schema => ({ type: 'number', description, ...extra });
const yes = (description: string): Schema => ({ type: 'boolean', description });
const time = (description: string): Schema => ({ type: 'string', format: 'date-time', description });
const obj = (properties: Record<string, Schema>, description?: string): Schema => ({ type: 'object', properties, ...(description ? { description } : {}) });
const list = (items: Schema, description?: string): Schema => ({ type: 'array', items, ...(description ? { description } : {}) });

export const ORDER_STATUSES = [
  'PENDING_CONFIRMATION', 'PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED',
  'CANCELLED', 'REFUNDED', 'RETURNED', 'QUOTE_REQUESTED', 'QUOTE_READY', 'QUOTE_ACCEPTED', 'QUOTE_REJECTED', 'QUOTE_EXPIRED',
] as const;
/** Refunds and returns decide about money: only in the admin console, never through the API */
export const SETTABLE_ORDER_STATUSES = ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'] as const;

export const EVENT_TYPES = {
  'order.created': { scope: 'orders:read', label: 'A new order (card orders: once they are paid)' },
  'order.status_changed': { scope: 'orders:read', label: 'An order moved to another status' },
  'product.created': { scope: 'products:read', label: 'A product was added (see its status: drafts too)' },
  'product.updated': { scope: 'products:read', label: 'Name, price, texts, status or pictures of a product changed' },
  'product.deleted': { scope: 'products:read', label: 'A product was deleted' },
  'inventory.changed': { scope: 'inventory:read', label: 'The stock of a product changed' },
} as const satisfies Record<string, { scope: Scope; label: string }>;
export type EventType = keyof typeof EVENT_TYPES;
const EVENT_NAMES = Object.keys(EVENT_TYPES) as EventType[];

const Variant = obj({ name: text('Choice, e.g. "Red"'), stock: int('Pieces in stock'), price: amount('Price of this choice (PKR)', { nullable: true }) });
const Product = obj({
  id: text('Product id'),
  sku: text('Stock code'),
  name: text('Name'),
  url: text('Address of the product page'),
  status: text('ACTIVE = in the store', { enum: ['ACTIVE', 'DRAFT', 'ARCHIVED'] }),
  type: text('PHYSICAL, DIGITAL, SOFTWARE, SERVICE, ...'),
  category: text('Category'),
  subcategory: text('Subcategory'),
  brand: text('Brand'),
  short_description: text('Short text'),
  description: text('Full text'),
  currency: text('Always PKR'),
  price: amount('Normal price'),
  current_price: amount('Price right now (a running flash deal included)'),
  compare_at_price: amount('Old price shown crossed out (0 = none)'),
  stock: int('Pieces in stock'),
  variants: list(Variant, 'Colour / size choices ([] = none)'),
  images: list(text('Picture address')),
  weight_kg: amount('Weight'),
  seller: obj({ id: text('Shop id'), name: text('Shop name') }),
  rating: amount('Average rating'),
  review_count: int('Number of reviews'),
  created_at: time('Created'),
  updated_at: time('Last change'),
});
const Stock = obj({
  product_id: text('Product id'),
  sku: text('Stock code'),
  name: text('Name'),
  stock: int('Pieces in stock'),
  low_stock: yes('At or below the low-stock mark'),
  variants: list(Variant),
  updated_at: time('Last change'),
});
const Order = obj({
  id: text('Order id'),
  number: text('Order number, e.g. ORD-123456'),
  status: text('Status', { enum: ORDER_STATUSES }),
  payment_status: text('PENDING, PAID, REFUND_PENDING, ...'),
  payment_method: text('COD, CARD, BANK_TRANSFER, ...'),
  currency: text('PKR'),
  subtotal: amount('Items'),
  discount: amount('Discount'),
  shipping_fee: amount('Delivery charge'),
  tax: amount('Tax'),
  total: amount('Total'),
  items: list(obj({ product_id: text('Product id'), sku: text('Stock code'), name: text('Name'), variant: text('Choice'), quantity: int('Pieces'), unit_price: amount('Price of one') })),
  seller: obj({ id: text('Shop id'), name: text('Shop name') }),
  customer: obj({
    account_id: text('Customer account ("" = none)'),
    city: text('City'),
    country: text('Country code'),
    email_masked: text('e.g. a***@gmail.com'),
    phone_masked: text('e.g. ***123'),
    contact: { ...obj({ name: text('Name'), email: text('E-mail'), phone: text('Phone'), address: text('Delivery address') }), description: 'Only with the permission customers:contact', nullable: true },
  }),
  tracking: obj({ number: text('Courier tracking number'), courier: text('Courier') }),
  cancellation_reason: text('Why it was cancelled'),
  created_at: time('Placed'),
  updated_at: time('Last change'),
});
const Customer = obj({
  id: text('Customer account id'),
  email_masked: text('e.g. a***@gmail.com'),
  phone_masked: text('e.g. ***123'),
  contact: { ...obj({ name: text('Name'), email: text('E-mail'), phone: text('Phone') }), description: 'Only with the permission customers:contact', nullable: true },
  created_at: time('Account made'),
});
const Seller = obj({
  id: text('Shop id'),
  vendor_id: text('Vendor number, e.g. AV-PK-00001'),
  shop_name: text('Shop name'),
  status: text('APPROVED, PENDING, SUSPENDED, ...'),
  country: text('Country code'),
  city: text('City'),
  active_products: int('Products in the store'),
  created_at: time('Joined'),
});
const WebhookShape = obj({
  id: text('Webhook id'),
  url: text('Address that receives the events'),
  events: list(text('Event', { enum: EVENT_NAMES })),
  status: text('ACTIVE or DISABLED', { enum: ['ACTIVE', 'DISABLED'] }),
  disabled_reason: text('Why it was switched off'),
  created_at: time('Added'),
});
const EventShape = obj({
  id: text('Event id (the same on every retry: keep it to skip repeats)'),
  type: text('Event', { enum: EVENT_NAMES }),
  api_version: text('v1'),
  mode: text('live or test', { enum: ['live', 'test'] }),
  created_at: time('When it happened'),
  data: { type: 'object', description: 'The order, product or stock entry; contact details are never included' },
});

const page = (items: Schema): Schema => obj({ data: list(items), has_more: yes('There are more'), next_cursor: text('Send as "cursor" to get the next page', { nullable: true }) });
const one = (item: Schema): Schema => obj({ data: item });
const limit = (max: number, def: number) => int(`How many (1 to ${max})`, { minimum: 1, maximum: max, default: def });
const cursor = text('next_cursor of the page before', { maxLength: 300 });

// ---------------------------------------------------------------- operations

export const OPERATIONS: Operation[] = [
  {
    id: 'getStatus', method: 'get', path: '/status', tag: 'General', scope: 'public', summary: 'Is the API up?',
    response: obj({ status: text('ok'), version: text('API version'), time: time('Server time') }),
  },
  {
    id: 'getToken', method: 'post', path: '/oauth/token', tag: 'General', scope: 'public', summary: 'OAuth 2.0 access token (client credentials)',
    description:
      'For tools that work with OAuth 2.0 (errors answer in the OAuth form { "error", "error_description" }): grant_type=client_credentials, client_id = the 12 characters after "ahk_live_" (or "ahk_test_") of the key, client_secret = the complete key. Send it as a form or JSON, or with HTTP Basic. The token works for one hour with the same permissions as the key, or fewer when "scope" is sent.',
    body: {
      type: 'object',
      required: ['grant_type'],
      properties: {
        grant_type: text('Always client_credentials', { enum: ['client_credentials'] }),
        client_id: text('Id of the key', { maxLength: 60 }),
        client_secret: text('The complete API key', { maxLength: 120 }),
        scope: text('Permissions separated by spaces (leave out = all of the key)', { maxLength: 400 }),
      },
    },
    response: obj({ access_token: text('Token'), token_type: text('Bearer'), expires_in: int('Seconds'), scope: text('Permissions') }),
  },
  {
    id: 'getMe', method: 'get', path: '/me', tag: 'General', scope: null, summary: 'The key in use: name, mode, permissions and limits',
    description: 'Good as the "test connection" call of Zapier, Make or n8n.',
    response: one(
      obj({
        name: text('Name of the key'),
        mode: text('live or test', { enum: ['live', 'test'] }),
        owner: text('STORE or SELLER', { enum: ['STORE', 'SELLER'] }),
        seller: { ...obj({ id: text('Shop id'), name: text('Shop name') }), nullable: true },
        scopes: list(text('Permission')),
        rate_limit_per_minute: int('Requests per minute'),
        expires_at: time('The key stops working'),
      })
    ),
  },
  {
    id: 'listProducts', method: 'get', path: '/products', tag: 'Products', scope: 'products:read', summary: 'List products',
    query: {
      status: text('Which products', { enum: ['ACTIVE', 'DRAFT', 'ARCHIVED', 'ANY'], default: 'ACTIVE' }),
      q: text('Words in the name or stock code', { maxLength: 100 }),
      sku: text('Exactly this stock code', { maxLength: 100 }),
      updated_since: time('Only products changed after this time'),
      limit: limit(100, 50),
      cursor,
    },
    response: page(Product),
  },
  { id: 'getProduct', method: 'get', path: '/products/{product_id}', tag: 'Products', scope: 'products:read', summary: 'One product', response: one(Product) },
  {
    id: 'updateProduct', method: 'patch', path: '/products/{product_id}', tag: 'Products', scope: 'products:write', summary: 'Change a product of your shop',
    description:
      'Only the fields you send change. The same rules as in Seller Center apply (no contact details in texts, brand proof, products hidden by the store stay hidden). A price more than 70% lower or 5 times higher than before is refused unless confirm_large_price_change is true.',
    body: {
      type: 'object',
      properties: {
        name: text('Name', { minLength: 3, maxLength: 190 }),
        price: amount('Price in PKR', { minimum: 1, maximum: 100_000_000 }),
        compare_at_price: amount('Old price (0 = none)', { minimum: 0, maximum: 100_000_000 }),
        short_description: text('Short text', { maxLength: 480 }),
        description: text('Full text', { maxLength: 4800 }),
        status: text('ACTIVE = in the store, DRAFT = hidden', { enum: ['ACTIVE', 'DRAFT'] }),
        confirm_large_price_change: yes('Needed for a very large price change'),
      },
    },
    response: one(Product),
  },
  { id: 'listCategories', method: 'get', path: '/categories', tag: 'Products', scope: 'products:read', summary: 'Categories with their number of live products', response: obj({ data: list(obj({ name: text('Category'), active_products: int('Live products') })) }) },
  {
    id: 'listInventory', method: 'get', path: '/inventory', tag: 'Inventory', scope: 'inventory:read', summary: 'Stock of all products',
    query: { low_stock: yes('Only products at or below their low-stock mark'), updated_since: time('Only stock changed after this time'), limit: limit(200, 100), cursor },
    response: page(Stock),
  },
  { id: 'getInventory', method: 'get', path: '/inventory/{product_id}', tag: 'Inventory', scope: 'inventory:read', summary: 'Stock of one product', response: one(Stock) },
  {
    id: 'setInventory', method: 'post', path: '/inventory/{product_id}', tag: 'Inventory', scope: 'inventory:write', summary: 'Set or adjust the stock of a product of your shop',
    description: 'Send "stock" (the new number) or "adjust" (e.g. -2), not both. Stock never goes below 0. Products with colour / size choices need "variant". The Idempotency-Key header is required, so a repeated request cannot count twice.',
    needsIdempotencyKey: true,
    body: {
      type: 'object',
      properties: {
        stock: int('New stock', { minimum: 0, maximum: 1_000_000 }),
        adjust: int('Pieces to add (or take away when negative)', { minimum: -100_000, maximum: 100_000 }),
        variant: text('Choice (only for products that have choices)', { maxLength: 80 }),
      },
    },
    response: obj({ data: Stock, previous_stock: int('Stock before') }),
  },
  {
    id: 'listOrders', method: 'get', path: '/orders', tag: 'Orders', scope: 'orders:read', summary: 'List orders',
    description: 'Newest first. With updated_since: in the order they were changed, oldest change first (good for syncing: ask from a few minutes before your last sync and pass over the ids you have).',
    query: { status: text('Only this status', { enum: ORDER_STATUSES }), updated_since: time('Only orders changed after this time'), limit: limit(50, 20), cursor },
    response: page(Order),
  },
  { id: 'getOrder', method: 'get', path: '/orders/{order_id}', tag: 'Orders', scope: 'orders:read', summary: 'One order (by id or order number)', response: one(Order) },
  {
    id: 'setOrderStatus', method: 'post', path: '/orders/{order_id}/status', tag: 'Orders', scope: 'orders:write', summary: 'Move an order to another status',
    description:
      'Stock, the customer\'s tracking page and the usual e-mails follow, exactly as when it is done in the admin console or Seller Center. Refunds and returns are not possible here, and a closed order cannot be opened again.',
    body: {
      type: 'object',
      required: ['status'],
      properties: {
        status: text('New status', { enum: SETTABLE_ORDER_STATUSES }),
        tracking_number: text('Courier tracking number (needed for SHIPPED and later)', { minLength: 4, maxLength: 110 }),
        courier: text('Courier name', { maxLength: 60 }),
        reason: text('Reason (for CANCELLED)', { maxLength: 300 }),
      },
    },
    response: one(Order),
  },
  { id: 'listCustomers', method: 'get', path: '/customers', tag: 'Customers', scope: 'customers:read', summary: 'List customer accounts', query: { limit: limit(50, 20), cursor }, response: page(Customer) },
  { id: 'getCustomer', method: 'get', path: '/customers/{customer_id}', tag: 'Customers', scope: 'customers:read', summary: 'One customer account', response: one(Customer) },
  { id: 'listSellers', method: 'get', path: '/sellers', tag: 'Sellers', scope: 'sellers:read', summary: 'List shops', query: { limit: limit(50, 20), cursor }, response: page(Seller) },
  { id: 'getSeller', method: 'get', path: '/sellers/{seller_id}', tag: 'Sellers', scope: 'sellers:read', summary: 'One shop', response: one(Seller) },
  {
    id: 'listEvents', method: 'get', path: '/events', tag: 'Events and webhooks', scope: null, summary: 'Events of the last 30 days',
    description: 'For tools that ask instead of receiving webhooks, and to catch up after a break: keep next_cursor and send it the next time. Each event type needs the same read permission as its webhook.',
    query: { type: text('Only this event', { enum: EVENT_NAMES }), limit: limit(100, 50), cursor },
    response: page(EventShape),
  },
  {
    id: 'listEventSamples', method: 'get', path: '/events/samples', tag: 'Events and webhooks', scope: null, summary: 'An example of every event (made-up data)',
    query: { type: text('Only this event', { enum: EVENT_NAMES }) },
    response: obj({ data: list(EventShape) }),
  },
  { id: 'listWebhooks', method: 'get', path: '/webhooks', tag: 'Events and webhooks', scope: 'webhooks:manage', summary: 'Webhooks of this key', response: obj({ data: list(WebhookShape) }) },
  {
    id: 'createWebhook', method: 'post', path: '/webhooks', tag: 'Events and webhooks', scope: 'webhooks:manage', summary: 'Add a webhook (REST hook subscribe)',
    description: 'The signing secret is in the answer: keep it. Sending the same url and events again gives the webhook that is already there. At most 10 webhooks per key.',
    secretAnswer: true,
    status: 201,
    body: {
      type: 'object',
      required: ['url', 'events'],
      properties: { url: text('Public https address', { minLength: 10, maxLength: 600 }), events: { type: 'array', minItems: 1, maxItems: EVENT_NAMES.length, items: text('Event', { enum: EVENT_NAMES }), description: 'Events to send' } },
    },
    response: obj({ data: WebhookShape, secret: text('Signing secret (whsec_...): keep it, it is not shown again') }),
  },
  { id: 'deleteWebhook', method: 'delete', path: '/webhooks/{webhook_id}', tag: 'Events and webhooks', scope: 'webhooks:manage', summary: 'Remove a webhook (REST hook unsubscribe)', response: obj({ deleted: yes('true') }) },
  {
    id: 'testWebhook', method: 'post', path: '/webhooks/{webhook_id}/test', tag: 'Events and webhooks', scope: 'webhooks:manage', summary: 'Send an example event to a webhook',
    description: 'Sends a made-up event (its data has "sample": true), signed like a real one.',
    status: 202,
    response: obj({ delivery_id: text('See the deliveries of the webhook') }),
  },
  {
    id: 'rotateWebhookSecret', method: 'post', path: '/webhooks/{webhook_id}/rotate-secret', tag: 'Events and webhooks', scope: 'webhooks:manage', summary: 'New signing secret',
    description: 'For 24 hours events carry two signatures (new and old secret), so nothing is lost while you change it.',
    secretAnswer: true,
    response: obj({ secret: text('New signing secret (whsec_...)') }),
  },
  {
    id: 'listDeliveries', method: 'get', path: '/webhooks/{webhook_id}/deliveries', tag: 'Events and webhooks', scope: 'webhooks:manage', summary: 'Last deliveries of a webhook',
    query: { limit: limit(100, 50) },
    response: obj({
      data: list(
        obj({
          id: text('Delivery id'),
          event_id: text('Event id'),
          event_type: text('Event'),
          state: text('State', { enum: ['PENDING', 'SENDING', 'DELIVERED', 'FAILED'] }),
          attempts: int('Times sent'),
          http_status: int('Last answer (0 = none)'),
          error: text('Last problem'),
          next_attempt_at: { ...time('Next try'), nullable: true },
          created_at: time('Created'),
        })
      ),
    }),
  },
  {
    id: 'resetSandbox', method: 'post', path: '/sandbox/reset', tag: 'Sandbox', scope: null, summary: 'Put the sandbox data back to the start (test keys only)',
    response: obj({ reset: yes('true') }),
  },
  {
    id: 'sandboxOrder', method: 'post', path: '/sandbox/orders', tag: 'Sandbox', scope: 'orders:read', summary: 'Make a made-up order in the sandbox (test keys only)',
    description: 'Takes one piece of stock and sends order.created and inventory.changed to the test webhooks of the key. The real store is not touched.',
    status: 201,
    response: one(Order),
  },
];

export const INCOMING_TYPES = {
  ping: null,
  'inventory.set': { scope: 'inventory:write', op: 'setInventory', param: 'product_id' },
  'order.status': { scope: 'orders:write', op: 'setOrderStatus', param: 'order_id' },
} as const;

// ---------------------------------------------------------------- OpenAPI 3.0

const ERROR_SCHEMA = obj({
  error: obj({ code: text('Stable code, e.g. SCOPE_MISSING'), message: text('What is wrong'), request_id: text('Give this when you ask for help'), details: list(text('Each problem')) }),
});
const ERRORS: Record<string, string> = {
  400: 'Something in the request is wrong (see details)',
  401: 'The key is missing, wrong, expired or revoked',
  403: 'The key may not do this, or the store switched it off for now (KEY_PAUSED)',
  404: 'Not found',
  409: 'Not possible in the present state, or the same Idempotency-Key was used for another request',
  429: 'Too many requests: wait the number of seconds in Retry-After',
  503: 'The store database does not answer just now: try again later',
};

export function buildOpenApi(origin: string) {
  const paths: Record<string, any> = {};
  for (const o of OPERATIONS) {
    const errors = o.scope === 'public' ? (o.body ? ['400', '401', '429'] : ['429']) : Object.keys(ERRORS).filter((c) => c !== '404' || o.path.includes('{'));
    const bodyJson = o.body && { 'application/json': { schema: o.body } };
    (paths[o.path] ||= {})[o.method] = {
      operationId: o.id,
      tags: [o.tag],
      summary: o.summary,
      description: [o.description, o.scope && o.scope !== 'public' ? `Permission: ${o.scope}` : ''].filter(Boolean).join('\n\n') || undefined,
      ...(o.scope === 'public' ? { security: [] } : {}),
      parameters: [
        ...[...o.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } })),
        ...Object.entries(o.query || {}).map(([name, { description, ...schema }]) => ({ name, in: 'query', required: false, description, schema })),
        ...(['post', 'patch'].includes(o.method) && o.scope !== 'public' && !o.secretAnswer
          ? [{ name: 'Idempotency-Key', in: 'header', required: Boolean(o.needsIdempotencyKey), description: 'Any text of your own (up to 100 characters), new for each change. The same key within 24 hours gives the first answer again instead of doing it twice.', schema: { type: 'string', maxLength: 100 } }]
          : []),
      ],
      ...(bodyJson ? { requestBody: { required: true, content: o.id === 'getToken' ? { 'application/x-www-form-urlencoded': { schema: o.body }, ...bodyJson } : bodyJson } } : {}),
      responses: {
        [String(o.status || 200)]: { description: 'OK', content: { 'application/json': { schema: o.response } } },
        ...Object.fromEntries(errors.map((c) => [c, { description: ERRORS[c], content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }])),
      },
    };
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'Anokha Shopping Hub API',
      version: API_VERSION,
      description:
        'Products, stock, orders, customers, shops and webhooks. Keys are made by the store owner in Admin → Integrations → API. Use the API from your server or automation tool, never from a web page or app that others can open: the key would be visible to them.',
    },
    servers: [{ url: `${origin}/api/v1` }],
    security: [{ apiKey: [] }, { oauth: [] }],
    tags: [...new Set(OPERATIONS.map((o) => o.tag))].map((name) => ({ name })),
    paths,
    components: {
      schemas: { Error: ERROR_SCHEMA, Event: EventShape },
      securitySchemes: {
        apiKey: { type: 'http', scheme: 'bearer', description: 'Authorization: Bearer ahk_live_... (or ahk_test_... for the sandbox)' },
        oauth: {
          type: 'oauth2',
          flows: { clientCredentials: { tokenUrl: `${origin}/api/v1/oauth/token`, scopes: Object.fromEntries(Object.entries(SCOPES).map(([s, d]) => [s, d.label])) } },
        },
      },
    },
  };
}

// ---------------------------------------------------------------- documentation page

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

function fieldRows(s: Schema, prefix = '', depth = 0): string {
  const inner = s.type === 'array' ? s.items : s;
  if (!inner?.properties || depth > 3) return '';
  return Object.entries(inner.properties)
    .map(([k, f]) => {
      const name = `${prefix}${k}${f.type === 'array' ? '[]' : ''}`;
      const limits = [
        f.enum ? f.enum.join(' | ') : '',
        f.minimum !== undefined ? `min ${f.minimum}` : '',
        f.maximum !== undefined ? `max ${f.maximum}` : '',
        f.default !== undefined ? `default ${f.default}` : '',
      ].filter(Boolean);
      const must = inner.required?.includes(k) ? ' <b>required</b>' : '';
      return `<tr><td><code>${esc(name)}</code></td><td>${esc(f.format === 'date-time' ? 'date-time' : f.type)}${must}</td><td>${esc(f.description || '')}${limits.length ? ` <small>(${esc(limits.join(', '))})</small>` : ''}</td></tr>${fieldRows(f, `${name}.`, depth + 1)}`;
    })
    .join('');
}
const table = (title: string, rows: string) => (rows ? `<h4>${title}</h4><div class="scroll"><table><tbody>${rows}</tbody></table></div>` : '');

/** Written once when the server starts, from this file only (nothing of a visitor's request is in it) */
export function buildDocsPage(origin: string): string {
  const tags = [...new Set(OPERATIONS.map((o) => o.tag))];
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '-');
  const ops = tags
    .map(
      (t) =>
        `<section id="${slug(t)}"><h2>${esc(t)}</h2>${OPERATIONS.filter((o) => o.tag === t)
          .map(
            (o) =>
              `<details id="${o.id}"><summary><span class="m ${o.method}">${o.method.toUpperCase()}</span> <code>/api/v1${esc(o.path)}</code> <span>${esc(o.summary)}</span></summary>` +
              `<p>${esc(o.description || o.summary)}</p><p><b>Permission:</b> ${o.scope === 'public' ? 'none (no key needed)' : o.scope ? `<code>${esc(o.scope)}</code>` : 'any valid key'}${o.needsIdempotencyKey ? ' · <b>Idempotency-Key header required</b>' : ''}</p>` +
              table('Address parameters', fieldRows({ type: 'object', properties: o.query || {} })) +
              table('Body (JSON)', o.body ? fieldRows(o.body) : '') +
              table(`Answer (${o.status || 200})`, fieldRows(o.response)) +
              '</details>'
          )
          .join('')}</section>`
    )
    .join('');
  const scopes = Object.entries(SCOPES).map(([s, d]) => `<tr><td><code>${s}</code></td><td>${esc(d.label)}${'sellerOnly' in d ? ' <small>(keys of one shop)</small>' : ''}</td></tr>`).join('');
  const events = Object.entries(EVENT_TYPES).map(([e, d]) => `<tr><td><code>${e}</code></td><td>${esc(d.label)}</td><td><code>${d.scope}</code></td></tr>`).join('');
  const errors = Object.entries(ERRORS).map(([c, d]) => `<tr><td><code>${c}</code></td><td>${esc(d)}</td></tr>`).join('');
  const node = `import crypto from 'node:crypto';
// rawBody: the bytes exactly as received, before any JSON parsing
function isFromAnokha(rawBody, header, secret) {
  const t = /(?:^|,)t=(\\d+)/.exec(header)?.[1];
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const want = crypto.createHmac('sha256', secret).update(t + '.').update(rawBody).digest();
  return [...header.matchAll(/v1=([a-f0-9]{64})/g)]
    .some((m) => crypto.timingSafeEqual(Buffer.from(m[1], 'hex'), want));
}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Anokha Shopping Hub API</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:#12261c;background:#f7f9f8}
main{max-width:1000px;margin:0 auto;padding:24px 16px 80px}h1{font-size:28px;margin:0 0 8px}h2{font-size:20px;margin:36px 0 10px}h4{margin:14px 0 4px}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}nav a{padding:8px 12px;border:1px solid #d8d5cc;background:#fff;color:#12261c;text-decoration:none;border-radius:6px}
code,pre{font-family:ui-monospace,Consolas,monospace;font-size:13px}code{overflow-wrap:anywhere}pre{background:#12261c;color:#f7f9f8;padding:14px;border-radius:8px;overflow-x:auto}
details{background:#fff;border:1px solid #e3e0d7;border-radius:8px;margin:8px 0;padding:0 14px}summary{cursor:pointer;padding:12px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
summary span:last-child{color:#42534a}.m{font-weight:700;font-size:11px;padding:3px 7px;border-radius:4px;color:#fff;background:#1d4ed8}.post{background:#15803d}.patch{background:#b45309}.delete{background:#b91c1c}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;background:#fff}td{border-top:1px solid #eeebe2;padding:6px 8px;vertical-align:top;min-width:90px}small{color:#42534a}
</style></head><body><main><h1>Anokha Shopping Hub API</h1><p>Version ${API_VERSION}. Base address <code>${esc(origin)}/api/v1</code>. Machine-readable: <a href="/api/v1/openapi.json">openapi.json</a> (OpenAPI 3.0, can be imported into Postman, n8n, Make and AI agents).</p>
<nav><a href="#start">Start</a><a href="#limits">Limits</a><a href="#webhooks">Webhooks</a><a href="#incoming">Incoming webhooks</a><a href="#agents">AI agents (MCP)</a>${tags.map((t) => `<a href="#${slug(t)}">${esc(t)}</a>`).join('')}</nav>
<section id="start"><h2>Start</h2><p>The store owner makes keys in <b>Admin → Integrations → API &amp; webhooks</b>. A test key (<code>ahk_test_…</code>) works on made-up sandbox data and can never reach the real store; build with it first. A live key (<code>ahk_live_…</code>) works on the real store. Keep keys on your server: never in a web page, app or shared file.</p>
<pre>curl ${esc(origin)}/api/v1/me -H "Authorization: Bearer $ANOKHA_API_KEY"</pre>
<p>Lists answer <code>{ "data": [...], "has_more": true, "next_cursor": "..." }</code>. Mistakes answer <code>{ "error": { "code", "message", "request_id" } }</code>.</p>
<div class="scroll"><table><tbody>${errors}</tbody></table></div><h4>Permissions</h4><div class="scroll"><table><tbody>${scopes}</tbody></table></div></section>
<section id="limits"><h2>Limits and repeats</h2><p>Every answer says how many requests are left this minute (<code>RateLimit-Limit</code>, <code>RateLimit-Remaining</code>, <code>RateLimit-Reset</code>). Orders, customers and shops are read from the database and also have a daily limit (code <code>DAILY_READ_LIMIT</code>); products and stock do not. Use webhooks or <code>/events</code> instead of reading all orders again and again.</p>
<p>Send an <code>Idempotency-Key</code> header with changes: when the same key comes again within 24 hours (a retry), the first answer is returned and nothing is done twice.</p></section>
<section id="webhooks"><h2>Webhooks</h2><div class="scroll"><table><tbody>${events}</tbody></table></div>
<p>Answer with a 2xx status within 10 seconds. Otherwise the event is sent again after 1 and 5 minutes, 30 minutes, 2, 6, 12 and 24 hours. The same event can therefore arrive more than once: skip ids (<code>X-Anokha-Event-Id</code>) you already handled. Answer <code>410</code> to unsubscribe. Events never contain contact details; read the order with a key that may see them.</p>
<p>Check the signature <code>X-Anokha-Signature: t=…,v1=…</code> before you trust an event:</p><pre>${esc(node)}</pre></section>
<section id="incoming"><h2>Incoming webhooks</h2><p>For systems that push changes to the store (for example an ERP that reports stock). The owner makes an incoming address for a key in the admin console. Send <code>POST /api/v1/incoming/{id}</code> with the header <code>X-Anokha-Signature</code>, made the same way as above with the secret of that address, and a body like:</p>
<pre>{ "id": "your-own-event-id-1", "type": "inventory.set", "data": { "product_id": "prod-1", "stock": 12 } }
{ "id": "your-own-event-id-2", "type": "order.status", "data": { "order_id": "ORD-123456", "status": "SHIPPED", "tracking_number": "PX123456" } }</pre>
<p>The same event id is handled once. The address can only do what its key may do.</p></section>
<section id="agents"><h2>AI agents (MCP)</h2><p>Agents that speak the Model Context Protocol connect to <code>${esc(origin)}/api/v1/mcp</code> (Streamable HTTP) with the header <code>Authorization: Bearer YOUR_KEY</code>. They see only the tools their key has the permission for; the key's limits and log apply. Start with a test key. There is no login page for agents: programs that can only sign in with OAuth in a browser cannot use this address.</p>
<pre>claude mcp add --transport http anokha ${esc(origin)}/api/v1/mcp --header "Authorization: Bearer $ANOKHA_API_KEY"</pre></section>${ops}</main></body></html>`;
}
