import { Link } from 'react-router-dom';

const TILES = [
  { to: '/documents', title: 'Tạo Phiếu YC & Hợp đồng', desc: 'Mẫu DOCX động, bảng giá & in A4' },
  { to: '/einvoice', title: 'Tiện ích MS-Invoice', desc: 'Tra TK01, tạo mẫu & tải hóa đơn hàng loạt' },
  { to: '/tax', title: 'Tính VAT, MST & BHXH', desc: 'VAT lệch 1đ, đơn giá, tra MST & BHXH 2 cấp' },
  { to: '/signing', title: 'Ký số & 5 Công cụ PDF', desc: 'Link ký từ xa & xử lý PDF tại trình duyệt' },
  { to: '/library', title: 'Kho MinIO & Hướng dẫn', desc: 'Folder, ZIP/RAR, ảnh, bộ cài >100MB & Markdown' },
  { to: '/admin', title: 'Quản trị Hệ thống', desc: 'Tài khoản, nhật ký & tham số thuế/giá' },
];

export function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Không gian làm việc Kế toán</h1>
        <p className="text-sm text-slate-500">Chọn phân hệ tác nghiệp hoặc nhấn Ctrl+K để mở nhanh.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TILES.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="rounded-md border border-slate-200 bg-white p-4 transition-colors hover:border-slate-400"
          >
            <div className="font-semibold text-slate-900">{t.title}</div>
            <div className="mt-1 text-xs text-slate-500">{t.desc}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
