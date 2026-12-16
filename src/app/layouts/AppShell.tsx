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
  if (!user) return <p role="status" className="p-8 text-sm text-slate-600">Đang kiểm tra phiên…</p>;
  if (pathname.toLowerCase().startsWith('/admin') && user.role !== 'ADMIN') return <Navigate to="/" replace />;

  const tools = toolsFor(user);
  async function logout() {
    try { await post('/auth/logout'); endSession(); }
    catch { setError('Đăng xuất thất bại. Vui lòng thử lại.'); }
  }
  return <div className="min-h-screen lg:grid lg:grid-cols-[264px_1fr]">
    {menu && <button aria-label="Đóng menu" className="fixed inset-0 z-20 bg-slate-950/35 backdrop-blur-[1px] lg:hidden" onClick={() => setMenu(false)} />}
    <aside className={'fixed inset-y-0 left-0 z-30 w-[264px] flex-col overflow-auto border-r border-slate-200/90 bg-white px-4 py-5 lg:sticky lg:top-0 lg:flex lg:h-screen ' + (menu ? 'flex' : 'hidden')}>
      <div className="flex items-center justify-between px-2 pb-4 border-b border-slate-100">
        <Link to="/" aria-label="Trang chủ AccOffice"><Brand size="md" /></Link>
        <button className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Đóng" onClick={() => setMenu(false)}><X size={18} /></button>
      </div>
      <nav className="my-5 flex-1 space-y-1" aria-label="Menu chính">
        {[home, ...tools, account].map(({ path, label, icon: Icon }) =>
          <div key={path}>
            {path === tools[0].path && <div className="px-3 pt-5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Nghiệp vụ</div>}
            {(path === '/admin' || (path === account.path && user.role !== 'ADMIN')) && <div className="my-4 border-t border-slate-100 pt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3">Hệ thống</div>}
            <NavLink to={path} onClick={() => setMenu(false)} className={({ isActive }) =>
              'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ' +
              (isActive ? 'bg-[#216eb7]/10 text-[#164e85] font-semibold' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900')}>
              {({ isActive }) => <>
                {isActive && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#216eb7]" aria-hidden />}
                <Icon size={18} className={isActive ? 'text-[#216eb7]' : 'text-slate-400 group-hover:text-slate-600'} />
                <span className="truncate">{label}</span>
              </>}
            </NavLink>
          </div>)}
      </nav>
      <div className="mt-auto border-t border-slate-100 pt-4 space-y-2">
        {error && <p role="alert" className="error">{error}</p>}
        <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700" onClick={logout}>
          <LogOut size={18} />Đăng xuất
        </button>
      </div>
    </aside>
    <div className="min-w-0 flex flex-col">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button aria-label="Mở menu" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMenu(true)}><Menu size={20} /></button>
          <CommandPalette user={user} />
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-xs font-medium text-emerald-700 md:inline-flex">
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />Nội bộ
          </span>
          <Link to="/account" aria-label="Hồ sơ cá nhân" className="flex min-w-9 items-center gap-3 rounded-lg py-1 pl-2 pr-1 transition-colors hover:bg-slate-100/80">
            <span className="hidden truncate text-right text-sm font-semibold text-slate-800 sm:block">{user.fullName}
              <span className="block text-xs font-normal text-slate-500">{user.fullName === 'Quản trị viên' ? user.username : user.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán'}</span>
            </span>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#216eb7]/12 text-sm font-bold text-[#164e85] ring-1 ring-[#216eb7]/20">{user.fullName.slice(0, 1).toUpperCase()}</span>
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:p-8"><Outlet context={user} /></main>
    </div>
  </div>;
}
