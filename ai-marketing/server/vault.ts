// Social tokens are stored encrypted (AES-256-GCM) with MARKETING_SECRET_KEY, which lives only in
// ai-marketing/.env (or the cloud server's secret store), never in the database or in git.
// No social media password is ever stored: accounts connect through the platforms' official logins.
import crypto from 'crypto';
import { env } from './env';

function key(): Buffer {
  const raw = env.secretKey;
  const k = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (k.length !== 32) throw new Error('MARKETING_SECRET_KEY must be 32 bytes (64 hex characters).');
  return k;
}

export function seal(data: unknown): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), body.toString('base64')].join('.');
}

export function open<T = any>(sealed: string | null | undefined): T | null {
  if (!sealed) return null;
  const [ver, iv, tag, body] = sealed.split('.');
  if (ver !== 'v1') throw new Error('Unknown secret format');
  // The tag must be the full 16 bytes (a shortened tag would make forging easier)
  const t = Buffer.from(tag, 'base64');
  if (t.length !== 16) throw new Error('Damaged secret');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'), { authTagLength: 16 });
  d.setAuthTag(t);
  return JSON.parse(Buffer.concat([d.update(Buffer.from(body, 'base64')), d.final()]).toString('utf8'));
}
