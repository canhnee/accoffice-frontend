import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { foldVietnamese } from '@/shared/utils/format';
import { home, account, toolsFor } from './navigation';
import type { Profile } from '@/shared/api/httpClient';

export function CommandPalette({ user }: { user: Profile }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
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
  return <>
    <button
      onClick={() => setOpen(true)}
      className="flex h-10 w-full max-w-sm items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 text-sm text-slate-500 transition-colors hover:border-[#216eb7]/50 hover:bg-white"
    >
      <Search size={15} className="shrink-0 text-slate-400" />
      <span className="truncate">Tìm nhanh công cụ, nghiệp vụ…</span>
      <kbd className="ml-auto hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-500 sm:inline-block">Ctrl K</kbd>
    </button>
    <Command.Dialog open={open} onOpenChange={setOpen} label="Tìm nhanh công cụ"
      filter={(value, search) => foldVietnamese(value).includes(foldVietnamese(search)) ? 1 : 0}>
      <div className="flex items-center border-b border-slate-100 px-4">
        <Search size={16} className="shrink-0 text-slate-400" />
        <Command.Input autoFocus placeholder="Nhập tên công cụ hoặc mô tả…" className="w-full bg-transparent px-3 py-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none" />
      </div>
      <Command.List className="max-h-[58vh] overflow-auto p-2">
        <Command.Empty className="p-6 text-center text-sm text-slate-500">Không tìm thấy công cụ phù hợp.</Command.Empty>
        {[home, ...toolsFor(user), account].map(({ path, icon: Icon, label, ...item }) => {
          const description = 'description' in item && typeof item.description === 'string' ? item.description : '';
          const color = 'color' in item && typeof item.color === 'string' ? item.color : 'bg-slate-100 text-slate-600';
          return (
          <Command.Item
            key={path}
            value={label + (description ? ' ' + description : '')}
            onSelect={() => { setOpen(false); navigate(path); }}
            className="group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors aria-selected:bg-[#216eb7]/10 aria-selected:text-[#164e85]"
          >
            <span className={'grid size-8 shrink-0 place-items-center rounded-md ' + color}>
              <Icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-800 group-aria-selected:text-[#164e85]">{label}</span>
              {description && <span className="block truncate text-xs text-slate-500">{description}</span>}
            </span>
            <ArrowRight size={14} className="shrink-0 opacity-0 transition-opacity group-aria-selected:opacity-100" />
          </Command.Item>
          );
        })}
      </Command.List>
    </Command.Dialog>
  </>;
}
