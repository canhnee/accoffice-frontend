import { TabLocation } from '@/app/layouts/TabLocation';
import { useContext, useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { foldVietnamese } from '@/shared/utils/format';
import { DESKS, workbenchFor, account, home } from './navigation';
import type { Profile } from '@/shared/api/httpClient';

export function CommandPalette({ user }: { user: Profile }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const resume = useContext(TabLocation);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(value => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const deskEntries = DESKS.map(d => ({
    key: 'desk-' + d.id,
    path: resume(d.path),
    label: d.label,
    sub: `${d.code} · ${d.statusLabel}`,
    icon: d.icon,
    searchText: `${d.label} ${d.shortName} ${d.description} ${d.code}`,
  }));

  const toolEntries = workbenchFor(user).map(t => {
    const desk = DESKS.find(d => d.id === t.deskId);
    return {
      key: 'tool-' + t.id,
      path: t.path ?? desk?.path ?? '/',
      label: t.name,
      sub: `${desk?.shortName ?? ''} · ${t.code} · ${t.statusLabel}`,
      icon: t.icon,
      searchText: `${t.name} ${t.desc} ${t.code} ${t.keywords}`,
    };
  });

  const staticEntries = [
    { key: 'home', path: home.path, label: home.label, sub: 'Trang chủ bàn làm việc', icon: home.icon, searchText: 'Tổng quan workspace' },
    ...(user.role === 'ADMIN'
      ? [{ key: 'admin', path: resume('/admin'), label: 'Quản trị hệ thống', sub: 'Người dùng, nhật ký, cấu hình', icon: DESKS[0].icon, searchText: 'Quản trị admin người dùng nhật ký cấu hình' }]
      : []),
    { key: 'account', path: account.path, label: account.label, sub: 'Hồ sơ & đổi mật khẩu', icon: account.icon, searchText: 'Tài khoản mật khẩu' },
  ];

  const allEntries = [...staticEntries, ...deskEntries, ...toolEntries];

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-600 transition-colors hover:border-[#1E3A5F]/50 hover:bg-white hover:text-[#1E3A5F]"
      >
        <Search size={14} className="shrink-0 text-[#1E3A5F]" />
        <span className="hidden md:inline">Tìm nhanh</span>
        <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500 sm:inline-block">Ctrl K</kbd>
      </button>

      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Tìm nhanh công cụ"
        filter={(value, search) => (foldVietnamese(value).includes(foldVietnamese(search)) ? 1 : 0)}
      >
        <div className="flex items-center border-b border-slate-200 px-4">
          <Search size={16} className="shrink-0 text-[#1E3A5F]" />
          <Command.Input
            autoFocus
            placeholder="Tìm nhanh công cụ, mã nghiệp vụ (VAT, MST, hợp đồng, PDF)…"
            className="w-full bg-transparent px-3 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
        <Command.List className="max-h-[58vh] overflow-auto p-1.5">
          <Command.Empty className="p-6 text-center text-xs text-slate-500">Không tìm thấy công cụ phù hợp.</Command.Empty>
          {allEntries.map(entry => {
            const Icon = entry.icon;
            return (
              <Command.Item
                key={entry.key}
                value={entry.searchText}
                onSelect={() => { setOpen(false); navigate(entry.path); }}
                className="group flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors aria-selected:bg-[#EDF2F7] aria-selected:text-[#1E3A5F]"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded bg-slate-100 text-slate-600 group-aria-selected:bg-white group-aria-selected:text-[#1E3A5F]">
                  <Icon size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-slate-800 group-aria-selected:text-[#1E3A5F]">{entry.label}</span>
                  <span className="block truncate text-xs text-slate-500">{entry.sub}</span>
                </span>
                <ArrowRight size={14} className="shrink-0 opacity-0 transition-opacity group-aria-selected:opacity-100" />
              </Command.Item>
            );
          })}
        </Command.List>
      </Command.Dialog>
    </>
  );
}
