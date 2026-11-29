// Activity log (who did what, including the background worker) and notifications for the owner.
import { Resend } from 'resend';
import { q, newId, now } from './db';
import { env } from './env';

export function log(a: { workspaceId?: string | null; userId?: string | null; actor: string; action: string; target?: string; detail?: unknown }) {
  q.run(
    'INSERT INTO activity (workspace_id,user_id,actor,action,target,detail,at) VALUES (?,?,?,?,?,?,?)',
    a.workspaceId ?? null,
    a.userId ?? null,
    a.actor,
    a.action,
    a.target ?? null,
    a.detail === undefined ? null : typeof a.detail === 'string' ? a.detail.slice(0, 2000) : JSON.stringify(a.detail).slice(0, 2000),
    now()
  );
}

/**
 * A notification in the app; level ACTION and ERROR also go by e-mail to the workspace's owners and
 * admins (a paused job needs a person: login expired, verification, assisted posting).
 */
export async function notify(workspaceId: string, n: { level: 'INFO' | 'SUCCESS' | 'ACTION' | 'ERROR'; title: string; body?: string; link?: string }) {
  const id = newId('ntf');
  q.run('INSERT INTO notifications (id,workspace_id,level,title,body,link,created_at) VALUES (?,?,?,?,?,?,?)', id, workspaceId, n.level, n.title, n.body ?? null, n.link ?? null, now());
  if ((n.level === 'ACTION' || n.level === 'ERROR') && env.resendKey && env.emailFrom) {
    const to = q
      .all<{ email: string }>("SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? AND m.role IN ('OWNER','ADMIN')", workspaceId)
      .map((r) => r.email);
    if (!to.length) return;
    try {
      await new Resend(env.resendKey).emails.send({
        from: env.emailFrom,
        to,
        subject: `AI Marketing: ${n.title}`,
        text: `${n.title}\n\n${n.body || ''}\n\n${env.publicUrl}${n.link || '/'}`,
      });
      q.run('UPDATE notifications SET emailed_at = ? WHERE id = ?', now(), id);
    } catch (e: any) {
      console.warn('[marketing] e-mail failed:', e?.message);
    }
  }
}
