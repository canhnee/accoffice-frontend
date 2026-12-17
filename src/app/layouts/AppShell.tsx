import { Activity, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useRoutes, type RouteObject } from 'react-router-dom';
import { LayoutGrid, LogOut, Menu, Shield, X } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiFetch,
  broadcastLogout,
  clearSessionTokens,
  endSession,
  getAccessToken,
  getCurrentSessionId,
  getRefreshToken,
  post,
  shouldReactToLogoutBroadcast,
  subscribeSessionEvents,
  type Profile,
} from '@/shared/api/httpClient';
import { Brand } from './Brand';
import { CommandPalette } from './CommandPalette';
import { DESKS, account, getPaths, home, savePaths, toolsFor, workbenchFor } from './navigation';
import { TabLocation } from './TabLocation';

type TabEntry = { path: string; label: string; href: string; views: string[] };
const overview: TabEntry = { path: '/', label: 'Tổng quan', href: '/', views: ['/'] };

function TabView({ pages, user, href }: { pages: RouteObject[]; user: Profile; href: string }) {
  // Bind hidden pages to their own location so another tab cannot change their query.
  return useRoutes([{ element: <Outlet context={user} />, children: pages }], href);
}

export function AppShell({ pages }: { pages: RouteObject[] }) {
  const { pathname: rawPath, search, hash } = useLocation();
  const pathname = rawPath.replace(/\/+$/, '').toLowerCase() || '/';
  const href = pathname + search + hash;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState('');
  const [tabs, setTabs] = useState<TabEntry[]>([overview]);
  const [lastUserId, setLastUserId] = useState<number | null>(null);
  const token = getAccessToken() || getRefreshToken();

  const { data: user, isError, refetch } = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<Profile>('/auth/me'),
    enabled: !!token,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });

  // Keep one view per registered tool, regardless of extra query parameters.
  const tool = new URLSearchParams(search).get('tool');
  const activeView = user && tool
    ? workbenchFor(user).find(t => t.path === pathname + '?tool=' + tool)?.path ?? pathname
    : pathname;

  useEffect(() => {
    return subscribeSessionEvents(evt => {
      if (shouldReactToLogoutBroadcast(evt, getCurrentSessionId(), user?.id)) {
        clearSessionTokens();
        queryClient.clear();
        setTabs([overview]);
        window.location.replace('/login');
      }
    });
  }, [queryClient, user?.id]);

  useEffect(() => {
    if (!user) return;
    if (lastUserId !== null && lastUserId !== user.id) {
      queryClient.removeQueries({ predicate: q => q.queryKey[0] !== 'me' });
      setTabs([overview]);
    }
    if (lastUserId !== user.id) {
      setLastUserId(user.id);
    }
  }, [user, lastUserId, queryClient]);

  useEffect(() => {
    setMenu(false);
    if (!user) return;
    const allTools = toolsFor(user);
    const matched = allTools.find(t => t.path === pathname);
    if (matched) {
      savePaths(user, 'recent', [pathname, ...getPaths(user, 'recent').filter(p => p !== pathname)].slice(0, 5));
    }
    const label = pathname === '/' ? 'Tổng quan'
      : pathname === '/account' ? 'Tài khoản'
      : matched ? (matched.shortName || matched.label)
      : null;
    if (!label) return;
    setTabs(prev => {
      const existing = prev.find(t => t.path === pathname);
      if (!existing) return [...prev, { path: pathname, label, href, views: [activeView] }];
      if (existing.href === href) return prev;
      const views = existing.views.includes(activeView) ? existing.views : [...existing.views, activeView];
      return prev.map(t => t === existing ? { ...t, href, views } : t);
    });
  }, [user, pathname, activeView, href]);

  if (!token) return <Navigate to="/login" replace />;
  if (isError) return <div className="p-8 text-sm">Không thể kiểm tra phiên. <button className="btn" onClick={() => refetch()}>Thử lại</button></div>;
  if (!user) return <p role="status" className="p-8 text-sm text-slate-600">Đang kiểm tra phiên…</p>;
  if (pathname.startsWith('/admin') && user.role !== 'ADMIN') return <Navigate to="/" replace />;

  const tools = toolsFor(user);
  const resume = (path: string) => tabs.find(t => t.path === path)?.href ?? path;
  // Render a newly opened view immediately, before the tab list effect runs.
  const views = new Set(tabs.flatMap(t => t.views));
  views.add(activeView);

  async function logout() {
    const sid = getCurrentSessionId();
    const uid = user?.id;
    try {
      await post('/auth/logout');
      broadcastLogout({ sessionId: sid, userId: uid, all: false });
      queryClient.clear();
      setTabs([overview]);
      endSession();
    }
    catch { setError('Đăng xuất thất bại. Vui lòng thử lại.'); }
  }

  function closeTab(targetPath: string, e: React.MouseEvent) {
    e.stopPropagation();
    const next = tabs.filter(t => t.path !== targetPath);
    setTabs(next.length ? next : [overview]);
    if (pathname === targetPath) {
      navigate(next[next.length - 1]?.href || '/');
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F5F7]">
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <button
            aria-label="Mở menu"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            onClick={() => setMenu(true)}
          >
            <Menu size={19} />
          </button>
          <Link to="/" aria-label="AccOffice Tổng quan" className="shrink-0">
            <Brand size="md" />
          </Link>
          <nav className="hidden lg:flex items-center gap-1 whitespace-nowrap" aria-label="Điều hướng chính">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ' +
                (isActive ? 'bg-[#EDF2F7] text-[#1E3A5F] font-semibold' : 'text-slate-600 hover:bg-slate-100 hover:text-[#1E3A5F]')
              }
            >
              <LayoutGrid size={14} />
              <span>Tổng quan</span>
            </NavLink>
            {DESKS.map(d => {
              const Icon = d.icon;
              return (
                <NavLink
                  key={d.id}
                  to={resume(d.path)}
                  className={({ isActive }) =>
                    'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ' +
                    (isActive ? 'bg-[#EDF2F7] text-[#1E3A5F] font-semibold' : 'text-slate-600 hover:bg-slate-100 hover:text-[#1E3A5F]')
                  }
                >
                  <Icon size={14} />
                  <span>{d.shortName}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <TabLocation.Provider value={resume}><CommandPalette user={user} /></TabLocation.Provider>
          {user.role === 'ADMIN' && (
            <NavLink
              to={resume('/admin')}
              className={({ isActive }) =>
                'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ' +
                (isActive
                  ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#1E3A5F] hover:text-[#1E3A5F]')
              }
            >
              <Shield size={14} />
              <span className="hidden sm:inline">Admin</span>
            </NavLink>
          )}
          <Link
            to="/account"
            aria-label="Hồ sơ cá nhân"
            title={`${user.fullName} (${user.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán'})`}
            className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 transition-colors hover:border-[#1E3A5F]/40 hover:bg-white"
          >
            <span className="grid size-6 shrink-0 place-items-center rounded bg-[#EDF2F7] text-xs font-semibold text-[#1E3A5F]">
              {user.fullName.slice(0, 1).toUpperCase()}
            </span>
            <span className="hidden max-w-28 truncate text-xs font-medium text-slate-700 xl:block">
              {user.fullName}
            </span>
          </Link>
          <button
            onClick={logout}
            title="Đăng xuất"
            aria-label="Đăng xuất"
            className="hidden sm:inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut size={15} />
          </button>
        </div>
      </header>

      {tabs.length > 1 && (
        <div className="h-9 border-b border-slate-200 bg-[#EEF0F4] px-4 sm:px-6 flex items-end gap-1 overflow-x-auto">
          {tabs.map(tb => {
            const active = tb.path === pathname;
            return (
              <div
                key={tb.path}
                onClick={() => navigate(tb.href)}
                className={
                  'cursor-pointer inline-flex items-center gap-1.5 rounded-t-md border-t border-x px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ' +
                  (active
                    ? 'bg-[#F4F5F7] border-slate-200 text-[#1E3A5F] font-semibold -mb-px pb-[5px]'
                    : 'bg-transparent border-transparent text-slate-500 hover:bg-white/60 hover:text-slate-800')
                }
              >
                <span>{tb.label}</span>
                {tb.path !== '/' && (
                  <button
                    type="button"
                    aria-label={'Đóng tab ' + tb.label}
                    onClick={(e) => closeTab(tb.path, e)}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {menu && (
        <>
          <button aria-label="Đóng menu" className="fixed inset-0 z-40 bg-slate-950/35 lg:hidden" onClick={() => setMenu(false)} />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white p-4 lg:hidden">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <Brand size="sm" />
              <button aria-label="Đóng" className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => setMenu(false)}>
                <X size={18} />
              </button>
            </div>
            <nav className="my-4 flex-1 space-y-1" aria-label="Menu di động">
              {[home, ...tools, account].map(({ path, label, icon: Icon }) => (
                <NavLink
                  key={path}
                  to={resume(path)}
                  end={path === '/'}
                  onClick={() => setMenu(false)}
                  className={({ isActive }) =>
                    'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium ' +
                    (isActive ? 'bg-[#EDF2F7] text-[#1E3A5F] font-semibold' : 'text-slate-600 hover:bg-slate-50')
                  }
                >
                  <Icon size={17} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
            <div className="border-t border-slate-100 pt-3">
              <button className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700" onClick={logout}>
                <LogOut size={17} />Đăng xuất
              </button>
            </div>
          </aside>
        </>
      )}

      {error && <div className="mx-auto mt-3 max-w-7xl px-4"><p role="alert" className="error">{error}</p></div>}

      <main key={user.id + user.role} className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-5 sm:px-6 sm:py-6">
        {Array.from(views, view => {
          const active = view === activeView;
          // Never retain password forms, including the admin user editor.
          if (!active && (view === '/account' || view === '/admin')) return null;
          return (
            <Activity key={view} mode={active ? 'visible' : 'hidden'}>
              <div className="view-enter">
                <TabLocation.Provider value={resume}>
                  <TabView pages={pages} user={user} href={active ? href : view} />
                </TabLocation.Provider>
              </div>
            </Activity>
          );
        })}
      </main>
    </div>
  );
}
