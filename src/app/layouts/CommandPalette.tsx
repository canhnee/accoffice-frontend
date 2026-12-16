import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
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
    <button onClick={() => setOpen(true)} className="flex min-h-10 w-80 max-w-full items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-600 hover:border-blue-400">
      <Search size={16} /> Tìm nhanh <kbd className="ml-auto hidden rounded border border-slate-200 bg-white px-1.5 text-xs sm:block">Ctrl K</kbd>
    </button>
    <Command.Dialog open={open} onOpenChange={setOpen} label="Tìm nhanh công cụ"
      filter={(value, search) => foldVietnamese(value).includes(foldVietnamese(search)) ? 1 : 0}>
      <Command.Input autoFocus placeholder="Nhập tên công cụ…" className="w-full border-b border-slate-200 px-4 py-4" />
      <Command.List className="max-h-[60vh] overflow-auto p-2">
        <Command.Empty className="p-4 text-sm">Không tìm thấy công cụ phù hợp.</Command.Empty>
        {[home, ...toolsFor(user), account].map(({ path, icon: Icon, label, ...item }) =>
          <Command.Item key={path} value={label + ('description' in item ? ' ' + item.description : '')}
            onSelect={() => { setOpen(false); navigate(path); }}
            className="flex cursor-pointer items-center gap-3 rounded p-3 text-sm aria-selected:bg-blue-50 aria-selected:text-blue-800">
            <Icon size={17} /> {label}
          </Command.Item>)}
      </Command.List>
    </Command.Dialog>
  </>;
}
