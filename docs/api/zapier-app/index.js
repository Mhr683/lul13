// Private Zapier app for the Anokha Shopping Hub API (Zapier Platform CLI). It holds no key: each connection asks for one.
const crypto = require('node:crypto');
const { version } = require('./package.json');
const { version: platformVersion } = require('zapier-platform-core');

const BASE = 'https://anokhashopinghub.shop/api/v1';
const STATUSES = ['CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'];

const authentication = {
  type: 'custom',
  fields: [{ key: 'apiKey', label: 'API key', type: 'password', required: true, helpText: 'Admin → Integrations → API & webhooks → New key. Begin with "Test data only". Permissions: orders:read, inventory:read, webhooks:manage, and orders:write / inventory:write for the actions.' }],
  test: async (z) => (await z.request({ url: `${BASE}/me` })).data.data,
  connectionLabel: (z, bundle) => `${bundle.inputData.name} (${bundle.inputData.mode})`,
};

// The key goes to the store only, never to another address
const addKey = (request, z, bundle) => {
  if (request.url.startsWith(`${BASE}/`) && bundle.authData.apiKey) request.headers.Authorization = `Bearer ${bundle.authData.apiKey}`;
  return request;
};

const readErrors = (response, z) => {
  if (response.status < 400) return response;
  const error = (response.data && response.data.error) || {};
  if (response.status === 401) throw new z.errors.ExpiredAuthError(error.message || 'The key does not work any more.');
  if (response.status === 429 || response.status === 503) throw new z.errors.ThrottledError(error.message || 'Too many requests.', Number(response.getHeader('retry-after')) || 60);
  throw new z.errors.Error([error.message, ...(error.details || [])].filter(Boolean).join(' ') || `Answer ${response.status}`, error.code || 'ERROR', response.status);
};

/** Is this event really from the store? Signature: t=<time>,v1=<HMAC SHA-256 of "time.body">; two of them for a day after a new secret */
const isGenuine = (rawRequest, secret) => {
  const headers = Object.entries(rawRequest.headers || {});
  const header = String((headers.find(([name]) => /^(http-)?x-anokha-signature$/i.test(name)) || [])[1] || '');
  const parts = header.split(',').map((part) => part.trim().split('='));
  const time = (parts.find(([name]) => name === 't') || [])[1];
  if (!time || !secret) return false;
  const want = crypto.createHmac('sha256', secret).update(`${time}.${rawRequest.content}`).digest();
  return parts.some(([name, value]) => {
    const got = Buffer.from(name === 'v1' ? value || '' : '', 'hex');
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  });
};

const row = (event) => ({ id: event.id, type: event.type, mode: event.mode, happened_at: event.created_at, ...Object.fromEntries(Object.entries(event.data || {}).map(([name, value]) => [name === 'id' ? 'record_id' : name, value])) });

const trigger = (key, type, noun, label, description) => ({
  key,
  noun,
  display: { label, description },
  operation: {
    type: 'hook',
    performSubscribe: async (z, bundle) => {
      const { data } = await z.request({ method: 'POST', url: `${BASE}/webhooks`, body: { url: bundle.targetUrl, events: [type] } });
      return { id: data.data.id, secret: data.secret };
    },
    performUnsubscribe: async (z, bundle) => {
      const response = await z.request({ method: 'DELETE', url: `${BASE}/webhooks/${encodeURIComponent(bundle.subscribeData.id)}`, skipThrowForStatus: true });
      return { status: response.status };
    },
    perform: async (z, bundle) => {
      if (!isGenuine(bundle.rawRequest, bundle.subscribeData && bundle.subscribeData.secret)) throw new z.errors.HaltedError('This event is not signed by the store: passed over.');
      return [row(bundle.cleanedRequest)];
    },
    performList: async (z) => (await z.request({ url: `${BASE}/events/samples`, params: { type } })).data.data.map(row),
    sample: { id: 'evt-sample', type, mode: 'test', happened_at: '2026-01-01T00:00:00.000Z', record_id: 'sample' },
  },
});

// A new text for each run: a repeated send of the same run is counted once, the next run is not mistaken for a repeat
const once = () => ({ 'Idempotency-Key': crypto.randomUUID() });

const setOrderStatus = {
  key: 'set_order_status',
  noun: 'Order',
  display: { label: 'Change Order Status', description: 'Moves an order to another status. The customer gets the usual e-mails.' },
  operation: {
    inputFields: [
      { key: 'order_id', label: 'Order id or number', required: true },
      { key: 'status', label: 'New status', required: true, choices: STATUSES },
      { key: 'tracking_number', label: 'Tracking number', helpText: 'Needed for SHIPPED and later.' },
      { key: 'courier', label: 'Courier' },
      { key: 'reason', label: 'Reason', helpText: 'For CANCELLED.' },
    ],
    perform: async (z, bundle) => {
      const { order_id, ...rest } = bundle.inputData;
      const body = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined && value !== ''));
      return (await z.request({ method: 'POST', url: `${BASE}/orders/${encodeURIComponent(order_id)}/status`, headers: once(), body })).data.data;
    },
    sample: { id: 'ord-1', number: 'ORD-123456', status: 'CONFIRMED' },
  },
};

const setStock = {
  key: 'set_stock',
  noun: 'Stock',
  display: { label: 'Set Stock', description: 'Writes the new stock of one product.' },
  operation: {
    inputFields: [
      { key: 'product_id', label: 'Product id', required: true },
      { key: 'stock', label: 'New stock', type: 'integer', required: true },
      { key: 'variant', label: 'Choice', helpText: 'Only for products with colour or size choices.' },
    ],
    perform: async (z, bundle) => {
      const { product_id, stock, variant } = bundle.inputData;
      const { data } = await z.request({ method: 'POST', url: `${BASE}/inventory/${encodeURIComponent(product_id)}`, headers: once(), body: { stock: Number(stock), ...(variant ? { variant } : {}) } });
      return { id: data.data.product_id, ...data.data, previous_stock: data.previous_stock };
    },
    sample: { id: 'prod-1', product_id: 'prod-1', stock: 5, previous_stock: 7 },
  },
};

const triggers = [
  trigger('new_order', 'order.created', 'Order', 'New Order', 'Starts when an order is placed. Contact details are never in it.'),
  trigger('order_status_changed', 'order.status_changed', 'Order', 'Order Status Changed', 'Starts when an order moves to another status.'),
  trigger('stock_changed', 'inventory.changed', 'Stock', 'Stock Changed', 'Starts when the stock of a product changes.'),
];

module.exports = {
  version,
  platformVersion,
  authentication,
  beforeRequest: [addKey],
  afterResponse: [readErrors],
  triggers: Object.fromEntries(triggers.map((t) => [t.key, t])),
  creates: { [setOrderStatus.key]: setOrderStatus, [setStock.key]: setStock },
};
