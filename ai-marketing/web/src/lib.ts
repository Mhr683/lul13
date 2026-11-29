// Sign-in (same Firebase project as the store: single sign-on) and calls to this app's API.
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../../firebase-applet-config.json';

export const auth = getAuth(initializeApp(firebaseConfig));
export const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: 'select_account' });

let workspaceId = '';
try {
  workspaceId = localStorage.getItem('mkt.ws') || '';
} catch {
  /* storage blocked */
}
export const setWorkspace = (id: string) => {
  workspaceId = id;
  try {
    localStorage.setItem('mkt.ws', id);
  } catch {
    /* storage blocked */
  }
};
export const currentWorkspace = () => workspaceId;

export async function api<T = any>(path: string, o: { method?: string; body?: unknown; raw?: Blob } = {}): Promise<T> {
  await auth.authStateReady();
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (workspaceId) headers['X-Workspace'] = workspaceId;
  let body: BodyInit | undefined;
  if (o.raw) {
    headers['Content-Type'] = o.raw.type || 'application/octet-stream';
    body = o.raw;
  } else if (o.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(o.body);
  }
  const res = await fetch(`/api${path}`, { method: o.method || (body ? 'POST' : 'GET'), headers, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
  return data as T;
}

export const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';

export const STATUS_STYLE: Record<string, string> = {
  DRAFT: 'bg-stone-100 text-stone-700',
  SCHEDULED: 'bg-blue-50 text-blue-800',
  QUEUED: 'bg-blue-50 text-blue-800',
  PUBLISHING: 'bg-indigo-50 text-indigo-800',
  RUNNING: 'bg-indigo-50 text-indigo-800',
  PUBLISHED: 'bg-emerald-50 text-emerald-800',
  DONE: 'bg-emerald-50 text-emerald-800',
  CONNECTED: 'bg-emerald-50 text-emerald-800',
  PARTIAL: 'bg-amber-50 text-amber-800',
  NEEDS_USER: 'bg-amber-50 text-amber-800',
  PAUSED: 'bg-amber-50 text-amber-800',
  NEEDS_ATTENTION: 'bg-amber-50 text-amber-800',
  FAILED: 'bg-rose-50 text-rose-800',
  CANCELLED: 'bg-stone-100 text-stone-500',
  PENDING: 'bg-stone-100 text-stone-700',
};
export const STATUS_LABEL: Record<string, string> = {
  NEEDS_USER: 'Needs you',
  NEEDS_ATTENTION: 'Needs attention',
};
