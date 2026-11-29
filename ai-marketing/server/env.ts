// Settings of the AI Marketing app. It keeps its own file (ai-marketing/.env) so it can be moved to
// its own server later; nothing here is read from the store's .env.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

export const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(APP_DIR, '.env'), quiet: true } as any);

const v = (k: string, d = '') => String(process.env[k] ?? d).trim();

export const env = {
  port: Number(v('MARKETING_PORT', '3003')),
  /** where the database, uploads and logs live */
  dataDir: path.resolve(APP_DIR, v('MARKETING_DATA_DIR', 'data')),
  /** public address of this app (links in e-mails, files Facebook / Instagram download) */
  publicUrl: v('MARKETING_PUBLIC_URL', 'http://localhost:3003').replace(/\/+$/, ''),
  /** the store's internal product API, and the shared key that signs each call */
  storeUrl: v('STORE_INTERNAL_URL', 'http://127.0.0.1:3000').replace(/\/+$/, ''),
  storeKey: v('MARKETING_INTERNAL_KEY'),
  /** 32-byte key (hex or base64) that encrypts social tokens in the database */
  secretKey: v('MARKETING_SECRET_KEY'),
  /** Firebase service account (same Firebase project as the store, for single sign-on) */
  firebaseServiceAccountFile: v('FIREBASE_SERVICE_ACCOUNT_FILE'),
  /** comma-separated e-mails that are platform Super Admins */
  superAdmins: v('MARKETING_SUPER_ADMINS')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  geminiKey: v('GEMINI_API_KEY'),
  resendKey: v('RESEND_API_KEY'),
  emailFrom: v('EMAIL_FROM'),
  graphVersion: v('META_GRAPH_VERSION', 'v23.0'),
};

export function requireEnv() {
  const missing: string[] = [];
  if (!env.storeKey) missing.push('MARKETING_INTERNAL_KEY');
  if (!env.secretKey) missing.push('MARKETING_SECRET_KEY');
  if (!env.firebaseServiceAccountFile || !fs.existsSync(env.firebaseServiceAccountFile)) missing.push('FIREBASE_SERVICE_ACCOUNT_FILE');
  if (missing.length) throw new Error(`ai-marketing/.env is missing: ${missing.join(', ')}`);
  fs.mkdirSync(path.join(env.dataDir, 'uploads'), { recursive: true });
}
