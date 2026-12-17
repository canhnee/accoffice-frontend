import { lazy, Suspense } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { workbenchFor } from '@/app/layouts/navigation';
import { type Profile } from '@/shared/api/httpClient';


const Workspace = lazy(() => import('../Workspace'));

export function DocumentsPage() {
  const user = useOutletContext<Profile>();
  const [params] = useSearchParams();
  const key = params.get('tool') ?? 'word';
  const initialCategory = params.get('category') === 'CONTRACT' ? 'CONTRACT' : 'ALL';
  const tabs = workbenchFor(user).filter(t => t.deskId === 'documents' && t.id !== 'doc-contract');
  const current = tabs.find(t => (t.path ?? '/documents') === (key === 'word' ? '/documents' : '/documents?tool=' + key));
  if (!current) return <p className="error">Bạn không có quyền mở mục này. <Link to="/documents">Về thư viện mẫu</Link></p>;
  return <div className="mx-auto max-w-6xl space-y-5">
    <Link to="/" className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F]"><ArrowLeft size={14} />Tổng quan</Link>
    <div><h1 className="title">{current.name}</h1><p className="mt-1 text-sm text-slate-600">{current.desc}</p></div>
    <nav aria-label="Thư viện" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-slate-200">
      {tabs.map(t => <Link key={t.id} to={t.path ?? '/documents'} aria-current={t === current ? 'page' : undefined}
        className="flex items-center gap-1.5 border-b-2 border-transparent pb-2 text-sm font-semibold text-slate-500 aria-[current=page]:border-[#1E3A5F] aria-[current=page]:text-[#1E3A5F]">
        <t.icon size={16} />{t.name}
      </Link>)}
    </nav>
    <Suspense fallback={<p>Đang mở biểu mẫu…</p>}><Workspace key={`${key}-${initialCategory}`} mode={key} initialCategory={initialCategory}/></Suspense>
  </div>;
}
