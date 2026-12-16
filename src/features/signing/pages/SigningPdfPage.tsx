import { lazy, Suspense } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileImage, FileText, Layers, Minimize2, PenTool, Printer } from 'lucide-react';
import type { SignTab } from '../PdfWorkspace';

const PdfWorkspace = lazy(() => import('../PdfWorkspace'));

const TABS: { id: SignTab; label: string; icon: typeof Layers }[] = [
  { id: 'merge', label: 'Ghép PDF', icon: Layers },
  { id: 'to-png', label: 'PDF → PNG', icon: FileImage },
  { id: 'from-img', label: 'Ảnh → PDF', icon: FileText },
  { id: 'compress', label: 'Nén PDF', icon: Minimize2 },
  { id: 'word-pdf', label: 'Word → PDF', icon: Printer },
  { id: 'sign', label: 'Ký số từ xa', icon: PenTool },
];

export function SigningPdfPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const raw = params.get('tool') ?? 'merge';
  const active: SignTab = TABS.some(t => t.id === raw) ? (raw as SignTab) : 'merge';

  function handleTabChange(next: SignTab) {
    navigate(next === 'merge' ? '/signing' : `/signing?tool=${next}`);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/" className="inline-flex items-center gap-1 font-medium text-[#1E3A5F] hover:underline">
          <ArrowLeft size={13} />Tổng quan
        </Link>
        <span>/</span>
        <span>Ký số &amp; PDF</span>
      </div>

      <div>
        <h1 className="title">Ký số &amp; Bộ công cụ PDF</h1>
        <p className="mt-1 text-sm text-slate-600">
          Kéo thả tệp để hệ thống tự gợi ý thao tác hoặc chọn công cụ bên dưới. Mọi xử lý PDF chạy tại trình duyệt.
        </p>
      </div>

      <nav aria-label="Công cụ PDF và Ký số" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-slate-200">
        {TABS.map(t => (
          <Link
            key={t.id}
            to={t.id === 'merge' ? '/signing' : `/signing?tool=${t.id}`}
            aria-current={active === t.id ? 'page' : undefined}
            className="flex items-center gap-1.5 border-b-2 border-transparent pb-2 text-sm font-semibold text-slate-500 aria-[current=page]:border-[#1E3A5F] aria-[current=page]:text-[#1E3A5F]"
          >
            <t.icon size={15} />
            {t.label}
          </Link>
        ))}
      </nav>

      <Suspense fallback={<p role="status" className="text-sm text-slate-600">Đang tải bộ công cụ PDF…</p>}>
        <PdfWorkspace tab={active} onTabChange={handleTabChange} />
      </Suspense>
    </div>
  );
}
