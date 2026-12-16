import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, endSession, post, tokenKey, type Profile } from '@/shared/api/httpClient';
import { Brand } from './Brand';
import { CommandPalette } from './CommandPalette';
import { account, getPaths, home, savePaths, toolsFor } from './navigation';

export function AppShell() {
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState('');
  const token = sessionStorage.getItem(tokenKey);
  const { data: user, isError, refetch } = useQuery({
    queryKey: ['me'], queryFn: () => apiFetch<Profile>('/auth/me'), enabled: !!token,
    retry: false, staleTime: 0, refetchOnWindowFocus: true, refetchInterval: 60_000,
  });
  useEffect(() => {
    setMenu(false);
    if (user && toolsFor(user).some(tool => tool.path === pathname)) {
      savePaths(user, 'recent', [pathname, ...getPaths(user, 'recent').filter(path => path !== pathname)].slice(0, 5));
    }
  }, [user, pathname]);

  if (!token) return <Navigate to="/login" replace />;
  if (isError) return <div className="p-8">Không thể kiểm tra phiên. <button className="btn" onClick={() => refetch()}>Thử lại</button></div>;
  if (!user) return <p role="status" className="p-8">Đang kiểm tra phiên…</p>;
  if (pathname.toLowerCase().startsWith('/admin') && user.role !== 'ADMIN') return <Navigate to="/" replace />;

  const tools = toolsFor(user);
  async function logout() {
    try { await post('/auth/logout'); endSession(); }
    catch { setError('Đăng xuất thất bại. Vui lòng thử lại.'); }
  }
  return <div className="min-h-screen lg:grid lg:grid-cols-[252px_1fr]">
    {menu && <button aria-label="Đóng menu" className="fixed inset-0 z-20 bg-slate-900/30 lg:hidden" onClick={() => setMenu(false)} />}
    <aside className={'fixed inset-y-0 left-0 z-30 w-[252px] flex-col overflow-auto border-r border-slate-200 bg-white p-4 lg:sticky lg:top-0 lg:flex lg:h-screen ' + (menu ? 'flex' : 'hidden')}>
      <div className="flex items-center justify-between px-2 py-2"><Brand />
        <button className="lg:hidden" aria-label="Đóng" onClick={() => setMenu(false)}><X /></button>
      </div>
      <nav className="my-6 space-y-1" aria-label="Menu chính">
        {[home, ...tools, account].map(({ path, label, icon: Icon }) =>
          <div key={path}>
            {path === tools[0].path && <div className="px-3 pt-6 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Công cụ</div>}
            {(path === '/admin' || (path === account.path && user.role !== 'ADMIN')) && <hr className="my-5 border-slate-200" />}
            <NavLink to={path} onClick={() => setMenu(false)} className={({ isActive }) =>
              'flex items-center gap-3 rounded-md px-3 py-3 text-sm font-medium ' + (isActive ? 'bg-blue-50 text-blue-800' : 'text-slate-600 hover:bg-slate-50')}>
              <Icon size={18} /> {label}
            </NavLink>
          </div>)}
      </nav>
      <div className="mt-auto">
        {error && <p role="alert" className="error">{error}</p>}
        <button className="flex w-full items-center gap-3 rounded-md px-3 py-3 text-sm font-medium text-slate-600 hover:bg-slate-100" onClick={logout}>
          <LogOut size={18} />Đăng xuất
        </button>
      </div>
    </aside>
    <div className="min-w-0">
      <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-4 sm:px-8">
        <button aria-label="Mở menu" className="lg:hidden" onClick={() => setMenu(true)}><Menu /></button>
        <CommandPalette user={user} />
        <Link to="/account" aria-label="Hồ sơ cá nhân" className="flex min-w-9 items-center gap-3">
          <span className="hidden truncate text-right text-sm font-semibold sm:block">{user.fullName}
            <span className="block text-xs font-normal text-slate-500">{user.fullName === 'Quản trị viên' ? user.username : user.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán'}</span>
          </span>
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-100 text-sm font-bold text-blue-800">{user.fullName.slice(0, 1).toUpperCase()}</span>
        </Link>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-7 sm:p-8"><Outlet context={user} /></main>
    </div>
  </div>;
}
