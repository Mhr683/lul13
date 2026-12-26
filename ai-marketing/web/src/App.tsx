import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { LayoutDashboard, PenSquare, CalendarDays, ListChecks, Users2, Package, Image as ImageIcon, BarChart3, ScrollText, Cog, Bell, Shield, LogOut, Workflow, Bot, Menu, X } from 'lucide-react';
import { AutopilotPage } from './autopilot';
import { auth, google, api, setWorkspace, currentWorkspace } from './lib';
import { Overview, Compose, Calendar, Posts, PostDetail, Accounts, Products, MediaLibrary, Analytics, Activity, Jobs, Settings, Notifications, SuperAdmin } from './pages';

export type Me = {
  user: { id: string; email: string; name: string; superAdmin: boolean };
  /** switched off by the owner in the store: Admin → Control */
  off?: { id: string; name: string }[];
  workspaces: { id: string; name: string; role: string; status: string; brand: { name: string; logo: string | null; color: string }; storeLinked: boolean }[];
};

const NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'autopilot', label: 'Autopilot', icon: Bot, store: true },
  { id: 'compose', label: 'Create post', icon: PenSquare },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'posts', label: 'Posts', icon: ListChecks },
  { id: 'accounts', label: 'Accounts', icon: Users2 },
  { id: 'products', label: 'Products', icon: Package, store: true },
  { id: 'media', label: 'Media', icon: ImageIcon },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'jobs', label: 'Automation', icon: Workflow },
  { id: 'activity', label: 'Activity log', icon: ScrollText },
  { id: 'settings', label: 'Settings & team', icon: Cog },
];

const useHash = () => {
  // "?..." after the page name (a note from a login page) is not part of the page name
  const page = () => location.hash.replace(/^#\/?/, '').replace(/\?.*$/, '');
  const [h, setH] = useState(page);
  useEffect(() => {
    const on = () => setH(page());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return h;
};
export const go = (path: string) => (location.hash = `/${path}`);

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [ws, setWs] = useState('');
  const [unread, setUnread] = useState(0);
  const [off, setOff] = useState<{ id: string; name: string }[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const hash = useHash();
  useEffect(() => setMenuOpen(false), [hash]);

  useEffect(() => onAuthStateChanged(auth, setUser), []);
  const loadMe = useCallback(async () => {
    try {
      const m = await api<Me>('/me');
      setMe(m);
      setOff(m.off || []);
      const pick = m.workspaces.find((w) => w.id === currentWorkspace()) || m.workspaces[0];
      if (pick) {
        setWorkspace(pick.id);
        setWs(pick.id);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    if (user) loadMe();
  }, [user, loadMe]);
  useEffect(() => {
    if (!ws) return;
    const tick = () => api('/notifications').then((r) => (setUnread(r.unread), setOff(r.off || []))).catch(() => {});
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, [ws, hash]);

  if (user === undefined) return <div className="p-10 text-sm text-stone-500">Loading…</div>;
  if (!user)
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="card p-8 max-w-sm w-full text-center">
          <div className="mx-auto w-12 h-12 rounded-xl bg-[#141413] text-[#C5A059] font-black text-xl flex items-center justify-center mb-4">A</div>
          <h1 className="text-xl font-extrabold mb-1">Anokha AI Marketing</h1>
          <p className="text-sm text-stone-600 mb-6">Sign in with the same account you use for the store admin.</p>
          <button className="btn btn-dark w-full" onClick={() => signInWithPopup(auth, google).catch((e) => setError(e.message))}>
            Continue with Google
          </button>
          {error && <p className="text-xs text-rose-700 mt-3">{error}</p>}
        </div>
      </div>
    );
  if (!me)
    return (
      <div className="p-10 text-sm text-stone-500 space-y-3">
        <p>{error || 'Loading your workspace…'}</p>
        {error && (
          <button className="btn btn-soft" onClick={() => signOut(auth)}>
            Sign out
          </button>
        )}
      </div>
    );
  if (!me.workspaces.length)
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="card p-8 max-w-md text-center">
          <h1 className="text-lg font-extrabold mb-2">No workspace yet</h1>
          <p className="text-sm text-stone-600 mb-4">{me.user.email} is not a member of any workspace. Ask the workspace owner to invite this e-mail.</p>
          <button className="btn btn-soft" onClick={() => signOut(auth)}>
            Sign out
          </button>
        </div>
      </div>
    );

  const w = me.workspaces.find((x) => x.id === ws)!;
  const [page, sub] = hash.split('/');
  const nav = NAV.filter((n) => !n.store || w.storeLinked);
  const body = (() => {
    switch (page || 'overview') {
      case 'autopilot':
        return <AutopilotPage role={w.role} />;
      case 'compose':
        return <Compose ws={w} preset={sub} />;
      case 'calendar':
        return <Calendar />;
      case 'posts':
        return sub ? <PostDetail id={sub} /> : <Posts />;
      case 'accounts':
        return <Accounts role={w.role} />;
      case 'products':
        return <Products />;
      case 'media':
        return <MediaLibrary ws={w} />;
      case 'analytics':
        return <Analytics />;
      case 'jobs':
        return <Jobs />;
      case 'activity':
        return <Activity />;
      case 'settings':
        return <Settings role={w.role} me={me} />;
      case 'notifications':
        return <Notifications onRead={() => setUnread(0)} />;
      case 'admin':
        return me.user.superAdmin ? <SuperAdmin /> : null;
      default:
        return <Overview ws={w} />;
    }
  })();

  return (
    <div className="min-h-screen md:flex" style={{ ['--brand' as any]: w.brand.color }}>
      {/* Phone: a small top bar with the three-line menu button; the menu opens as a drawer. */}
      <div className="md:hidden sticky top-0 z-30 flex items-center gap-2 px-3 py-2.5 bg-[#141413] text-white">
        <button className="p-1.5 rounded-lg hover:bg-white/10" aria-label="Menu" onClick={() => setMenuOpen(true)}>
          <Menu className="w-6 h-6" />
        </button>
        <div className="flex-1 min-w-0 text-sm font-extrabold truncate">{w.brand.name}</div>
        <a href="#/notifications" className="relative p-1.5 rounded-lg hover:bg-white/10" title="Notifications">
          <Bell className="w-5 h-5" />
          {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-rose-600 text-white text-[11px] flex items-center justify-center">{unread}</span>}
        </a>
      </div>
      {menuOpen && <div className="md:hidden fixed inset-0 z-40 bg-black/50" onClick={() => setMenuOpen(false)} />}
      <aside
        className={`fixed md:sticky inset-y-0 left-0 z-50 w-64 md:w-60 h-screen md:top-0 bg-[#141413] text-white flex flex-col overflow-y-auto transition-transform md:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <button className="md:hidden absolute top-3 right-3 p-1.5 rounded-lg hover:bg-white/10" aria-label="Close menu" onClick={() => setMenuOpen(false)}>
          <X className="w-5 h-5" />
        </button>
        <div className="p-4 pr-12 md:pr-4 flex items-center gap-2 min-w-0">
          {w.brand.logo ? (
            <img src={w.brand.logo} alt="" className="w-8 h-8 rounded-lg object-cover" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-[var(--brand)] text-[#141413] font-black flex items-center justify-center">{w.brand.name[0]}</div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-extrabold truncate">{w.brand.name}</div>
            <div className="text-[11px] text-white/50">AI Marketing</div>
          </div>
        </div>
        <nav className="flex flex-col px-2 pb-2 gap-0.5 flex-1">
          {nav.map((n) => (
            <a
              key={n.id}
              href={`#/${n.id}`}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold whitespace-nowrap ${(page || 'overview') === n.id ? 'bg-white/10 text-white' : 'text-white/65 hover:text-white'}`}
            >
              <n.icon className="w-4 h-4 shrink-0" /> {n.label}
            </a>
          ))}
          {me.user.superAdmin && (
            <a href="#/admin" className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold whitespace-nowrap ${page === 'admin' ? 'bg-white/10' : 'text-white/65 hover:text-white'}`}>
              <Shield className="w-4 h-4" /> Super Admin
            </a>
          )}
        </nav>
        <div className="md:hidden border-t border-white/10 p-3 text-xs text-white/60">
          <div className="truncate mb-2">
            {me.user.email} · {w.role}
          </div>
          <button className="flex items-center gap-2 text-white/80 hover:text-white font-semibold" onClick={() => signOut(auth)}>
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0">
        <header className="hidden md:flex items-center justify-between gap-3 px-4 md:px-8 py-3 border-b border-black/10 bg-white">
          {me.workspaces.length > 1 ? (
            <select
              className="input max-w-xs"
              value={ws}
              onChange={(e) => {
                setWorkspace(e.target.value);
                setWs(e.target.value);
                go('overview');
              }}
            >
              {me.workspaces.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="text-sm font-bold">{w.name}</div>
          )}
          <div className="flex items-center gap-2">
            <a href="#/notifications" className="relative btn btn-soft !px-2.5" title="Notifications">
              <Bell className="w-4 h-4" />
              {unread > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-rose-600 text-white text-[11px] flex items-center justify-center">{unread}</span>}
            </a>
            <span className="hidden sm:inline text-xs text-stone-500">
              {me.user.email} · {w.role}
            </span>
            <button className="btn btn-soft !px-2.5" title="Sign out" onClick={() => signOut(auth)}>
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>
        <div key={ws} className="p-4 md:p-8 max-w-6xl">
          {off.length > 0 && (
            <div role="status" data-switched-off className="mb-4 p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-sm break-words">
              <strong>Switched off by the owner:</strong> {off.map((o) => o.name).join(' · ')}.{' '}
              {me.user.superAdmin && (
                <a className="underline font-semibold" href="https://admin.anokhashopinghub.shop/" target="_blank" rel="noreferrer">
                  Store admin → Control
                </a>
              )}
            </div>
          )}
          {body}
        </div>
      </main>
    </div>
  );
};
