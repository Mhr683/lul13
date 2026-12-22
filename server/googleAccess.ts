// One question to a Google service with the store's own service account: Search Console and Merchant Center
// (server/googleData.ts), and how much of the database's free day is used (server/dbBudget.ts). The key stays on the server.
import crypto from 'node:crypto';

export type ServiceAccount = { client_email?: string; private_key?: string } | null;

// ------------------------------------------------------------------ access token (service account JWT)

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const tokens = new Map<string, { token: string; exp: number }>();
async function accessToken(creds: ServiceAccount, scope: string): Promise<string> {
  if (!creds?.client_email || !creds.private_key) throw new GoogleError(0, 'No service account on the server (FIREBASE_SERVICE_ACCOUNT).');
  const hit = tokens.get(scope);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: creds.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = b64url(crypto.createSign('RSA-SHA256').update(`${head}.${claims}`).sign(creds.private_key));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${sig}` }),
    signal: AbortSignal.timeout(20_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new GoogleError(res.status, `Google sign-in failed: ${String(data.error_description || data.error || res.status).slice(0, 160)}`);
  tokens.set(scope, { token: data.access_token, exp: Date.now() + Number(data.expires_in || 3600) * 1000 });
  return data.access_token;
}

export class GoogleError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function googleCall(creds: ServiceAccount, scope: string, url: string, body?: unknown): Promise<any> {
  const token = await accessToken(creds, scope);
  const res = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleError(res.status, String(data?.error?.message || `Google answered ${res.status}`).slice(0, 300));
  return data;
}
