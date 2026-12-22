import { DocumentTransfer } from '@/features/ai/DocumentTransfer';
import { Activity, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useRoutes, type RouteObject } from 'react-router-dom';
import { LayoutGrid, LogOut, Menu, Pin, PinOff, Shield, X } from 'lucide-react';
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
import { AiFloatingWidget } from '@/features/ai/AiFloatingWidget';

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
  const [navOpen, setNavOpen] = useState(false);
  const [navPinned, setNavPinned] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);
  const isNavExpanded = navOpen || navPinned;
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
    if (!navOpen || navPinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNavOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [navOpen, navPinned]);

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
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 pt-2.5 pb-1.5 sm:px-6 pointer-events-none">
        <div
          ref={navRef}
          className="pointer-events-auto flex items-center rounded-full border border-white/80 bg-white/55 p-1 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.18),0_2px_6px_-2px_rgba(15,23,42,0.06),inset_0_1px_1px_rgba(255,255,255,0.95)] ring-1 ring-slate-900/[0.07] backdrop-blur-xl backdrop-saturate-150 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
        >
          <button
            aria-label="Mở menu"
            className="rounded-full p-2 text-slate-600 transition-colors hover:bg-white/70 lg:hidden"
            onClick={() => setMenu(true)}
          >
            <Menu size={18} />
          </button>
          <Link to="/" aria-label="AccOffice Tổng quan" className="px-2 shrink-0 lg:hidden">
            <Brand size="sm" />
          </Link>

          <button
            type="button"
            aria-label={isNavExpanded ? 'Thu gọn menu ứng dụng' : 'Mở menu ứng dụng'}
            aria-expanded={isNavExpanded}
            title={isNavExpanded ? 'Thu gọn menu' : 'Mở menu ứng dụng'}
            onClick={() => {
              if (navPinned) {
                setNavPinned(false);
                setNavOpen(false);
              } else {
                setNavOpen(v => !v);
              }
            }}
            className={`hidden lg:inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all duration-300 active:scale-95 ${
              isNavExpanded
                ? 'bg-[#1E3A5F] text-white shadow-sm'
                : 'bg-white/75 text-[#1E3A5F] hover:bg-white shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
            }`}
          >
            <LayoutGrid
              size={16}
              className={`transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isNavExpanded ? 'rotate-90 scale-95' : 'rotate-0 scale-100'
              }`}
            />
          </button>

          <div
            className={`hidden lg:grid transition-[grid-template-columns,opacity,margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isNavExpanded ? 'ml-1.5 grid-cols-[1fr] opacity-100' : 'ml-0 grid-cols-[0fr] opacity-0 pointer-events-none'
            }`}
          >
            <div className="overflow-hidden">
              <nav className="flex items-center gap-1 whitespace-nowrap pr-1" aria-label="Điều hướng chính">
                <NavLink
                  to="/"
                  end
                  onClick={() => { if (!navPinned) setNavOpen(false); }}
                  style={{ transitionDelay: isNavExpanded ? '30ms' : '0ms' }}
                  className={({ isActive }) =>
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ' +
                    (isNavExpanded ? 'translate-x-0 opacity-100 scale-100 ' : '-translate-x-3 opacity-0 scale-95 ') +
                    (isActive
                      ? 'bg-[#1E3A5F]/12 text-[#1E3A5F] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]'
                      : 'text-slate-700 hover:bg-white/75 hover:text-[#1E3A5F]')
                  }
                >
                  <span>Tổng quan</span>
                </NavLink>
                {DESKS.map((d, idx) => {
                  const Icon = d.icon;
                  return (
                    <NavLink
                      key={d.id}
                      to={resume(d.path)}
                      onClick={() => { if (!navPinned) setNavOpen(false); }}
                      style={{ transitionDelay: isNavExpanded ? `${(idx + 2) * 35}ms` : '0ms' }}
                      className={({ isActive }) =>
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ' +
                        (isNavExpanded ? 'translate-x-0 opacity-100 scale-100 ' : '-translate-x-3 opacity-0 scale-95 ') +
                        (isActive
                          ? 'bg-[#1E3A5F]/12 text-[#1E3A5F] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]'
                          : 'text-slate-700 hover:bg-white/75 hover:text-[#1E3A5F]')
                      }
                    >
                      <Icon size={14} />
                      <span>{d.shortName}</span>
                    </NavLink>
                  );
                })}
                {user.role === 'ADMIN' && (
                  <NavLink
                    to={resume('/admin')}
                    onClick={() => { if (!navPinned) setNavOpen(false); }}
                    style={{ transitionDelay: isNavExpanded ? `${(DESKS.length + 2) * 35}ms` : '0ms' }}
                    className={({ isActive }) =>
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ' +
                      (isNavExpanded ? 'translate-x-0 opacity-100 scale-100 ' : '-translate-x-3 opacity-0 scale-95 ') +
                      (isActive
                        ? 'bg-[#1E3A5F] text-white font-semibold'
                        : 'text-slate-700 hover:bg-white/75 hover:text-[#1E3A5F]')
                    }
                  >
                    <Shield size={14} />
                    <span>Admin</span>
                  </NavLink>
                )}
                <button
                  type="button"
                  aria-label={navPinned ? 'Bỏ ghim menu' : 'Ghim menu luôn mở'}
                  title={navPinned ? 'Bỏ ghim menu' : 'Ghim menu luôn mở'}
                  onClick={() => {
                    setNavPinned(p => {
                      const next = !p;
                      setNavOpen(next);
                      return next;
                    });
                  }}
                  style={{ transitionDelay: isNavExpanded ? `${(DESKS.length + 3) * 35}ms` : '0ms' }}
                  className={`ml-0.5 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all duration-300 ${
                    isNavExpanded ? 'translate-x-0 opacity-100 scale-100' : '-translate-x-2 opacity-0 scale-95'
                  } ${
                    navPinned
                      ? 'bg-[#1E3A5F]/15 text-[#1E3A5F]'
                      : 'text-slate-400 hover:bg-white/75 hover:text-slate-700'
                  }`}
                >
                  {navPinned ? <PinOff size={13} /> : <Pin size={13} />}
                </button>
              </nav>
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0 rounded-full border border-white/80 bg-white/55 px-2 py-1 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.16),inset_0_1px_1px_rgba(255,255,255,0.95)] ring-1 ring-slate-900/[0.07] backdrop-blur-xl backdrop-saturate-150">
          <TabLocation.Provider value={resume}><CommandPalette user={user} /></TabLocation.Provider>
          <Link
            to="/account"
            aria-label="Hồ sơ cá nhân"
            title={`${user.fullName} (${user.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán'})`}
            className="flex items-center gap-2 rounded-full border border-white/75 bg-white/65 px-2 py-1 transition-all hover:border-[#1E3A5F]/30 hover:bg-white/95"
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#EDF2F7] text-xs font-semibold text-[#1E3A5F]">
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
            className="hidden sm:inline-flex items-center justify-center rounded-full border border-white/75 bg-white/65 p-1.5 text-slate-500 transition-all hover:border-red-200 hover:bg-red-50/90 hover:text-red-700"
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

      <DocumentTransfer key={user.id + user.role}>
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-5 sm:px-6 sm:py-6">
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

      {pathname !== '/ai' && <AiFloatingWidget />}
      </DocumentTransfer>
    </div>
  );
}
