import React, { useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { getAuthHeaders } from '../lib/firebase';
import { HelpDot } from './HelpDot';

interface TeamData {
  ownerEmail: string;
  admins: Array<{ uid: string; email: string; name?: string; role: string }>;
  invites: Array<{ email: string; role: string; invitedBy?: string }>;
}

const ROLE_OPTIONS = [
  { value: 'ADMIN', label: 'Admin (sab kuch)' },
  { value: 'ORDER_MANAGER', label: 'Order Manager' },
  { value: 'PRODUCT_MANAGER', label: 'Product Manager' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'SUPER_ADMIN', label: 'Super Admin (can also add admins)' },
];

const roleLabel = (role: string) => ROLE_OPTIONS.find((r) => r.value === role)?.label.replace(/ \(.*\)$/, '') || role;

// Admin panel address to send to a new team member (admin.<domain> on the live site)
const adminLink = () => {
  const { protocol, hostname, port } = window.location;
  const bare = hostname.replace(/^(seller|admin|www)\./i, '');
  if (/^(localhost|127\.|\[::1\])/.test(bare) || /^\d+\.\d+\.\d+\.\d+$/.test(bare)) {
    return `${protocol}//${hostname}${port ? `:${port}` : ''}/admin`;
  }
  return `${protocol}//admin.${bare}`;
};

const inviteMessage = (email: string, role: string) =>
  [
    `Assalam o Alaikum! Aap ko hamare store ki team mein "${roleLabel(role)}" bana diya gaya hai.`,
    '',
    `1. Yeh link kholein: ${adminLink()}`,
    `2. Isi email se login karein: ${email}`,
    '   - Gmail ho to "Sign in with Google" dabayein.',
    '   - Warna "Create account" dabayein, mazboot password rakhein, aur email mein aaya verification link kholein.',
    '3. Login ke baad aap ko sirf aap ke kaam ke hisse dikhenge.',
  ].join('\n');

// Owner / admin management. All changes go through the server (SUPER_ADMIN only).
export const AdminTeamPanel: React.FC = () => {
  const { userProfile, firebaseUser, showToast } = useStore();
  const [team, setTeam] = useState<TeamData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('ADMIN');
  const [ownerEmailInput, setOwnerEmailInput] = useState('');
  // Invitation text for the person just added (to copy or send on WhatsApp)
  const [lastInvite, setLastInvite] = useState<{ email: string; role: string } | null>(null);

  const isSuperAdmin = userProfile?.role === 'SUPER_ADMIN';
  const myEmail = (firebaseUser?.email || '').toLowerCase();

  const call = async (path: string, body?: object) => {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: await getAuthHeaders(),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed.');
    return data;
  };

  const loadTeam = async () => {
    setLoading(true);
    setError(null);
    try {
      setTeam(await call('/api/admin/team'));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) loadTeam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin]);

  if (!isSuperAdmin) {
    return (
      <div className="p-4 bg-page border border-line text-xs text-ink rounded-lg">
        Only a Super Admin can change admins and the owner login.
      </div>
    );
  }

  const run = async (fn: () => Promise<any>, okMessage: string) => {
    setError(null);
    try {
      await fn();
      showToast(okMessage);
      await loadTeam();
      return true;
    } catch (err: any) {
      setError(err.message);
      return false;
    }
  };

  // Someone left: give the same role to the new person and take it away from the old one
  const replaceMember = (oldEmail: string, role: string) => {
    const input = window.prompt(`Who replaces ${oldEmail} as ${roleLabel(role)}? Enter the new person's email:`);
    const email = (input || '').trim().toLowerCase();
    if (!email) return;
    if (email === oldEmail) return setError('Enter a different email.');
    run(async () => {
      await call('/api/admin/team/invite', { email, role });
      await call('/api/admin/team/remove', { email: oldEmail });
    }, `${oldEmail} removed, ${email} added.`).then((ok) => ok && setLastInvite({ email, role }));
  };

  const copyInvite = async () => {
    if (!lastInvite) return;
    try {
      await navigator.clipboard.writeText(inviteMessage(lastInvite.email, lastInvite.role));
      showToast('Message copied.');
    } catch {
      setError('Could not copy. Select the text and copy it by hand.');
    }
  };

  return (
    <div className="p-4 sm:p-5 bg-page border border-line space-y-5 rounded-lg text-xs text-ink">
      <div>
        <h2 className="text-base font-black">Admins &amp; Owner Login <HelpDot id="admin.team" /></h2>
        <p className="font-semibold mt-1">
          The store owner always has full access. Below you can make other people admins or remove them.
          Admin access is only given to verified emails (Google, or an account with a verified email).
        </p>
      </div>

      {error && <div className="p-2.5 bg-rose-50 border border-rose-300 text-rose-800 rounded-btn">{error}</div>}
      {loading && !team && <div>Loading...</div>}

      {team && (
        <>
          <div className="p-3 bg-white border border-line-2 space-y-2 rounded-btn">
            <div className="font-bold">Store owner</div>
            <div className="font-mono">{team.ownerEmail}</div>
            {myEmail === team.ownerEmail && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="email"
                  value={ownerEmailInput}
                  onChange={(e) => setOwnerEmailInput(e.target.value)}
                  placeholder="New owner email"
                  className="px-3 py-2 bg-white border border-line-2 font-mono flex-1 min-w-[200px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const email = ownerEmailInput.trim().toLowerCase();
                    if (!email) return;
                    if (
                      !window.confirm(
                        `Change the owner login from ${team.ownerEmail} to ${email}? You stay a Super Admin until the new owner removes you.`
                      )
                    )
                      return;
                    run(() => call('/api/admin/team/transfer-owner', { email }), 'Owner login changed.').then(() =>
                      setOwnerEmailInput('')
                    );
                  }}
                  className="px-3 py-2 bg-brand text-white font-bold cursor-pointer rounded-btn"
                >
                  Owner badlein
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="font-bold">Admins</div>
            {team.admins.length === 0 && <div className="text-soft">No admins yet.</div>}
            {team.admins.map((a) => (
              <div key={a.uid} className="p-2.5 bg-white border border-line flex flex-wrap items-center justify-between gap-2 rounded-btn">
                <div>
                  <span className="font-mono">{a.email}</span>
                  {a.name && <span className="text-soft"> · {a.name}</span>}
                  <span className="rounded-md ml-2 px-1.5 py-0.5 bg-gold/20 font-mono font-bold">{a.role}</span>
                </div>
                {a.email !== team.ownerEmail && a.email !== myEmail && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={a.role}
                      onChange={(e) => {
                        const role = e.target.value;
                        if (window.confirm(`Change ${a.email} to ${roleLabel(role)}?`)) {
                          run(() => call('/api/admin/team/invite', { email: a.email, role }), 'Role changed.');
                        }
                      }}
                      aria-label={`Role of ${a.email}`}
                      className="px-2 py-1 bg-white border border-line-2"
                    >
                      {ROLE_OPTIONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => replaceMember(a.email, a.role)}
                      className="px-2.5 py-1 border border-black/30 font-semibold cursor-pointer rounded-btn"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Remove admin access for ${a.email}? They are signed out of the admin panel at once.`)) {
                          run(() => call('/api/admin/team/remove', { email: a.email }), 'Admin access removed.');
                        }
                      }}
                      className="px-2.5 py-1 border border-rose-400 text-rose-700 font-semibold cursor-pointer rounded-btn"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            ))}
            {team.invites.map((i) => (
              <div key={i.email} className="p-2.5 bg-white border border-dashed border-line-2 flex flex-wrap items-center justify-between gap-2 rounded-btn">
                <div>
                  <span className="font-mono">{i.email}</span>
                  <span className="ml-2 px-1.5 py-0.5 bg-black/5 font-mono">{i.role}</span>
                  <span className="text-soft"> · waiting for first sign-in</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLastInvite({ email: i.email, role: i.role })}
                    className="px-2.5 py-1 border border-line-2 font-semibold cursor-pointer rounded-btn"
                  >
                    Message
                  </button>
                  <button
                    type="button"
                    onClick={() => run(() => call('/api/admin/team/remove', { email: i.email }), 'Invite cancelled.')}
                    className="px-2.5 py-1 border border-line-2 font-semibold cursor-pointer rounded-btn"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Email of the new admin"
              className="px-3 py-2 bg-white border border-line-2 font-mono flex-1 min-w-[200px]"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="px-3 py-2 bg-white border border-line-2"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const email = newEmail.trim().toLowerCase();
                if (!email) return;
                const role = newRole;
                run(() => call('/api/admin/team/invite', { email, role }), 'Team member added.').then((ok) => {
                  if (!ok) return;
                  setNewEmail('');
                  setLastInvite({ email, role });
                });
              }}
              className="rounded-btn px-3 py-2 bg-gold text-ink font-bold cursor-pointer"
            >
              + Team mein add karein
            </button>
          </div>

          {lastInvite && (
            <div className="p-3 bg-white border-2 border-gold space-y-2 rounded-lg">
              <div className="font-bold">Send this message to {lastInvite.email}</div>
              <pre className="whitespace-pre-wrap font-sans text-2xs bg-page p-2.5 border border-line">
                {inviteMessage(lastInvite.email, lastInvite.role)}
              </pre>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={copyInvite} className="px-3 py-1.5 bg-brand text-white font-bold cursor-pointer rounded-btn">
                  Copy
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(inviteMessage(lastInvite.email, lastInvite.role))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-[#25D366] text-white font-bold"
                >
                  WhatsApp par bhejein
                </a>
                <button type="button" onClick={() => setLastInvite(null)} className="px-3 py-1.5 border border-line-2 font-semibold cursor-pointer rounded-btn">
                  Close
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
