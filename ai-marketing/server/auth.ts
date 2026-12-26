// Sign-in: the same Firebase project as the store, so the owner uses the same Google / e-mail account
// (single sign-on). Who may do what lives in this app's own database (workspaces and roles), not in
// the store's.
import fs from 'fs';
import type express from 'express';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env } from './env';
import { q, newId, now, tx } from './db';
import { log } from './activity';
import { fnOn } from './control';

export type Role = 'OWNER' | 'ADMIN' | 'EDITOR' | 'VIEWER';
const RANK: Record<Role, number> = { VIEWER: 1, EDITOR: 2, ADMIN: 3, OWNER: 4 };
export type Ctx = { user: { id: string; email: string; name: string; superAdmin: boolean }; workspaceId: string; role: Role };

let ready = false;
function firebase() {
  if (!ready) {
    if (!getApps().length) initializeApp({ credential: cert(JSON.parse(fs.readFileSync(env.firebaseServiceAccountFile, 'utf8'))) });
    ready = true;
  }
  return getAuth();
}

/** First sign-in of a Super Admin: makes the store's own workspace (Anokha Shopping Hub) */
function ensureHomeWorkspace(userId: string) {
  const has = q.get('SELECT 1 FROM memberships WHERE user_id = ?', userId);
  if (has) return;
  const anyWs = q.get<{ id: string }>("SELECT id FROM workspaces WHERE slug = 'anokha'");
  tx(() => {
    const wsId = anyWs?.id || newId('ws');
    if (!anyWs) {
      q.run(
        "INSERT INTO workspaces (id,name,slug,plan_id,brand_name,brand_color,store_link,created_at) VALUES (?,?,?,?,?,?,1,?)",
        wsId,
        'Anokha Shopping Hub',
        'anokha',
        'internal',
        'Anokha AI Marketing',
        '#C5A059',
        now()
      );
    }
    q.run('INSERT OR IGNORE INTO memberships (workspace_id,user_id,role,created_at) VALUES (?,?,?,?)', wsId, userId, 'OWNER', now());
  });
}

async function userFromToken(token: string) {
  const t = await firebase().verifyIdToken(token, true);
  const email = String(t.email || '').toLowerCase();
  if (!email || t.email_verified === false) throw new Error('Sign in with a verified e-mail.');
  const superAdmin = env.superAdmins.includes(email);
  let u = q.get<any>('SELECT * FROM users WHERE firebase_uid = ?', t.uid);
  if (!u) {
    u = { id: newId('usr') };
    q.run('INSERT INTO users (id,firebase_uid,email,name,super_admin,created_at,last_seen_at) VALUES (?,?,?,?,?,?,?)', u.id, t.uid, email, String(t.name || ''), superAdmin ? 1 : 0, now(), now());
    log({ actor: email, userId: u.id, action: 'user.first_sign_in' });
  } else {
    q.run('UPDATE users SET email = ?, super_admin = ?, last_seen_at = ? WHERE id = ?', email, superAdmin ? 1 : 0, now(), u.id);
  }
  // waiting invitations for this e-mail become memberships
  for (const inv of q.all<any>('SELECT * FROM invites WHERE email = ? AND accepted_at IS NULL', email)) {
    q.run('INSERT OR IGNORE INTO memberships (workspace_id,user_id,role,created_at) VALUES (?,?,?,?)', inv.workspace_id, u.id, inv.role, now());
    q.run('UPDATE invites SET accepted_at = ? WHERE id = ?', now(), inv.id);
  }
  if (superAdmin) ensureHomeWorkspace(u.id);
  return { id: u.id as string, email, name: String(t.name || email), superAdmin };
}

/** Signed-in person (no workspace needed): /api/me */
export const signedIn: express.RequestHandler = async (req, res, next) => {
  const h = String(req.headers.authorization || '');
  if (!h.startsWith('Bearer ')) return res.status(401).json({ error: 'Please sign in.' });
  try {
    const user = await userFromToken(h.slice(7).trim());
    // Closed for everybody but the owner (Admin → Control)
    if (!user.superAdmin && !fnOn('members')) return res.status(403).json({ error: 'The owner has closed this app for the team for now.', code: 'SWITCHED_OFF' });
    (req as any).user = user;
    next();
  } catch (e: any) {
    res.status(401).json({ error: e?.message?.includes('verified') ? e.message : 'Your sign-in has expired. Please sign in again.' });
  }
};

/** Signed in and a member of the workspace in the X-Workspace header, with at least this role */
export function member(min: Role = 'VIEWER'): express.RequestHandler[] {
  return [
    signedIn,
    (req, res, next) => {
      const user = (req as any).user as Ctx['user'];
      const wsId = String(req.headers['x-workspace'] || '');
      const m = q.get<{ role: Role }>('SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ?', wsId, user.id);
      const ws = q.get<{ status: string }>('SELECT status FROM workspaces WHERE id = ?', wsId);
      // Super Admins may look into any workspace (support), as its owner
      const role: Role | undefined = m?.role || (user.superAdmin && ws ? 'OWNER' : undefined);
      if (!ws || !role) return res.status(403).json({ error: 'You are not a member of this workspace.' });
      if (ws.status !== 'ACTIVE' && !user.superAdmin) return res.status(403).json({ error: 'This workspace is suspended.' });
      if (RANK[role] < RANK[min]) return res.status(403).json({ error: 'Your role cannot do this.' });
      (req as any).ctx = { user, workspaceId: wsId, role } satisfies Ctx;
      next();
    },
  ];
}

export const superAdminOnly: express.RequestHandler[] = [
  signedIn,
  (req, res, next) => ((req as any).user?.superAdmin ? next() : res.status(403).json({ error: 'Super Admin only.' })),
];

export const ctxOf = (req: express.Request) => (req as any).ctx as Ctx;
