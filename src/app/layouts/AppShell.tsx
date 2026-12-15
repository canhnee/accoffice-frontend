import { Link, Outlet, useLocation } from 'react-router-dom';
import { Calculator, FileText, FolderOpen, Home, Receipt, Settings, ShieldCheck } from 'lucide-react';
import { CommandPalette } from './CommandPalette';

const NAV = [
  { to: '/', label: 'Tổng quan', icon: Home },
  { to: '/documents', label: 'Phiếu YC & Hợp đồng', icon: FileText },
  { to: '/einvoice', label: 'Hóa đơn điện tử', icon: Receipt },
  { to: '/tax', label: 'Thuế, MST & BHXH', icon: Calculator },
  { to: '/signing', label: 'Ký số & PDF Tools', icon: ShieldCheck },
  { to: '/library', label: 'Kho MinIO & Tri thức', icon: FolderOpen },
  { to: '/admin', label: 'Quản trị', icon: Settings },
];

export function AppShell() {
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="w-60 shrink-0 border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3.5">
          <div className="text-base font-bold tracking-tight text-slate-900">AccOffice</div>
          <div className="text-xs text-slate-500">Core Kế toán Nội bộ</div>
        </div>
        <nav className="space-y-1 p-2">
          {NAV.map(({ to, label, icon: Icon }) => {
            const active = pathname === to;
            return (
              <Link
                key={to}
                to={to}
                className={`flex items-center gap-2.5 rounded px-3 py-2 text-sm font-medium transition-colors ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-6">
          <CommandPalette />
          <Link to="/login" className="text-xs font-medium text-slate-600 hover:text-slate-900">
            Đăng nhập / Tài khoản
          </Link>
        </header>
        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
