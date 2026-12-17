import { lazy, Suspense } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { Profile } from '@/shared/api/httpClient';
import type { SignTab } from '../PdfWorkspace';

const PdfWorkspace = lazy(() => import('../PdfWorkspace'));

const VALID_TABS: SignTab[] = ['merge', 'to-png', 'from-img', 'compress', 'word-pdf', 'sign'];

export function SigningPdfPage() {
  const user = useOutletContext<Profile | undefined>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const raw = params.get('tool') ?? 'merge';
  const active: SignTab = VALID_TABS.includes(raw as SignTab) ? (raw as SignTab) : 'merge';

  function handleTabChange(next: SignTab) {
    navigate(next === 'merge' ? '/signing' : `/signing?tool=${next}`);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/" className="inline-flex items-center gap-1 font-medium text-[#1E3A5F] hover:underline">
          <ArrowLeft size={13} />Tổng quan
        </Link>
        <span>/</span>
        <span>Ký số &amp; PDF</span>
      </div>

      <div>
        <h1 className="title">Ký số &amp; Bộ công cụ PDF</h1>
      </div>

      <Suspense fallback={<p role="status" className="text-sm text-slate-600">Đang tải studio công cụ PDF…</p>}>
        <PdfWorkspace tab={active} onTabChange={handleTabChange} userId={user?.id} />
      </Suspense>
    </div>
  );
}
