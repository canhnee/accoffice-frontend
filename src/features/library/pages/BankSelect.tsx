import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Command } from 'cmdk';
import { Check, ChevronDown, Landmark, Search } from 'lucide-react';
import { foldVietnamese } from '@/shared/utils/format';
import type { Banks } from './library';

type Props = { banks: Banks; code: string; change: (code: string) => void; filter?: boolean };

export function BankSelect({ banks, code, change, filter = false }: Props) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState({ above: false, height: 320 });
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const empty = filter ? 'Tất cả ngân hàng' : 'Chọn ngân hàng';
  const nick = banks[code]?.split(' · ')[0];

  useLayoutEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    function position() {
      if (!trigger.current) return;
      const rect = trigger.current.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const header = document.querySelector('header.sticky')?.getBoundingClientRect().bottom ?? 0;
      const before = rect.top - Math.max(header, top) - 10;
      const after = top + (viewport?.height ?? window.innerHeight) - rect.bottom - 10;
      const above = after < 320 && before > after;
      setPlacement({ above, height: Math.max(0, Math.min(320, above ? before : after)) });
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function choose(value: string) {
    change(value);
    close();
  }

  return <div className="relative min-w-0 text-sm" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
  }} onKeyDown={e => {
    if (open && e.key === 'Enter' && e.target !== trigger.current) e.preventDefault();
    if (open && e.key === 'Escape') { e.preventDefault(); close(); }
  }}>
    <span id={id} className="mb-1.5 block font-medium text-slate-700">Ngân hàng</span>
    <button type="button" ref={trigger} aria-labelledby={id + ' ' + id + '-value'} aria-expanded={open}
      aria-haspopup="listbox" className="control flex items-center gap-2 text-left"
      onMouseDown={e => { if (open) e.preventDefault(); }}
      onClick={() => setOpen(!open)}>
      <Landmark size={16} className="shrink-0 text-slate-500" />
      <span id={id + '-value'} className="min-w-0 flex-1 truncate">
        {code ? code + (nick && nick.toUpperCase() !== code ? ' · ' + nick : '') : empty}
      </span>
      <ChevronDown size={16} className="shrink-0 text-slate-500" />
    </button>
    {open && <Command label="Chọn ngân hàng" loop
      style={{ maxHeight: placement.height }}
      className={'absolute right-0 z-20 flex flex-col w-full min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl sm:w-[24rem] ' +
        (placement.above ? 'bottom-full mb-1' : 'top-full mt-1')}
      filter={(value, search, keywords) => {
        const query = foldVietnamese(search);
        if (foldVietnamese(value) === query) return 1;
        return foldVietnamese([value, ...(keywords ?? [])].join(' ')).includes(query) ? 0.5 : 0;
      }}>
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 text-slate-500">
        <Search size={16} />
        <Command.Input autoFocus aria-label="Tìm ngân hàng" placeholder="Tìm mã hoặc tên ngân hàng"
          className="min-h-11 w-full min-w-0 text-slate-900 outline-none" />
      </div>
      <Command.List className="min-h-0 overflow-y-auto overscroll-contain p-1">
        <Command.Empty className="p-4 text-center text-slate-500">Không tìm thấy ngân hàng.</Command.Empty>
        {filter && <Command.Item value="Tất cả ngân hàng" onSelect={() => choose('')}
          className="flex min-h-10 cursor-pointer items-center justify-between rounded px-3 font-medium aria-selected:bg-slate-100">
          Tất cả ngân hàng{!code && <Check size={16} />}
        </Command.Item>}
        {Object.entries(banks).map(([key, value]) => {
          const [short, full] = value.split(' · ');
          const repeated = short.toUpperCase() === key;
          return <Command.Item key={key} value={key} keywords={[value]} onSelect={() => choose(key)}
            className="flex cursor-pointer items-start gap-2 rounded px-2 py-2.5 text-slate-800 aria-selected:bg-[#edf3fa]">
            <span className="min-w-14 shrink-0 rounded border border-slate-200 bg-white px-1.5 py-1 text-center text-xs font-semibold text-[#1E3A5F]">{key}</span>
            <span className="min-w-0 flex-1 break-words">
              <span className="block font-medium">{repeated && full ? full : short}</span>
              {!repeated && full && <span className="mt-0.5 block text-xs leading-4 text-slate-600">{full}</span>}
            </span>
            {key === code && <Check size={16} className="mt-1 shrink-0 text-emerald-700" />}
          </Command.Item>;
        })}
      </Command.List>
    </Command>}
  </div>;
}
