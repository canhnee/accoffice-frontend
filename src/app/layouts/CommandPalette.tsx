import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';

const ITEMS = [
  { label: 'Trang chủ & Tổng quan', path: '/' },
  { label: 'Tạo Phiếu YC & Hợp đồng DOCX', path: '/documents' },
  { label: 'Tiện ích HĐĐT MS-Invoice', path: '/einvoice' },
  { label: 'Tính VAT, Tra cứu MST & BHXH', path: '/tax' },
  { label: 'Ký số PDF & Bộ 5 Công cụ PDF', path: '/signing' },
  { label: 'Kho MinIO & Bài viết Hướng dẫn', path: '/library' },
  { label: 'Quản trị Hệ thống & Nhật ký', path: '/admin' },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Tìm nhanh chức năng...</span>
        <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px]">Ctrl+K</kbd>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 pt-24" onClick={() => setOpen(false)}>
      <div className="w-full max-w-lg rounded-md border border-slate-200 bg-white shadow-lg" onClick={(e) => e.stopPropagation()}>
        <Command label="Tìm kiếm chức năng">
          <Command.Input
            autoFocus
            placeholder="Nhập tên chức năng..."
            className="w-full border-b border-slate-200 px-4 py-3 text-sm outline-none"
          />
          <Command.List className="max-h-72 overflow-y-auto p-2">
            <Command.Empty className="py-6 text-center text-xs text-slate-500">Không tìm thấy kết quả.</Command.Empty>
            {ITEMS.map((item) => (
              <Command.Item
                key={item.path}
                onSelect={() => {
                  navigate(item.path);
                  setOpen(false);
                }}
                className="cursor-pointer rounded px-3 py-2 text-sm text-slate-700 aria-selected:bg-slate-100"
              >
                {item.label}
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
