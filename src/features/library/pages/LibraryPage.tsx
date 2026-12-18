import { lazy, Suspense } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { workbenchFor } from '@/app/layouts/navigation';
import { apiFetch, type Profile } from '@/shared/api/httpClient';
import { Files } from './Files';
import { Upload } from './Upload';
import type { Banks } from './library';

const Guides = lazy(() => import('./Guides'));
const PersonalStoragePage = lazy(() =>
  import('@/features/personal-storage/PersonalStoragePage').then((m) => ({ default: m.PersonalStoragePage }))
);

export function LibraryPage() {
  const user = useOutletContext<Profile>();
  const [params] = useSearchParams();
  const key = params.get('tool') ?? 'files';
  const tabs = workbenchFor(user).filter(t => t.deskId === 'library');
  const current = tabs.find(t => (t.path ?? '/library') === (key === 'files' ? '/library' : '/library?tool=' + key));
  const banks = useQuery({ queryKey: ['banks'], queryFn: () => apiFetch<Banks>('/files/banks'), enabled: key !== 'guides' && key !== 'personal' });
  if (!current) return <p className="error">Bạn không có quyền mở mục này. <Link to="/library">Về kho</Link></p>;
  return <div className="mx-auto max-w-6xl space-y-5">
    <Link to="/" className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F]"><ArrowLeft size={14} />Tổng quan</Link>
    <div><h1 className="title">{current.name}</h1><p className="mt-1 text-sm text-slate-600">{current.desc}</p></div>
    <nav aria-label="Thư viện" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-slate-200">
      {tabs.map(t => <Link key={t.id} to={t.path ?? '/library'} aria-current={t === current ? 'page' : undefined}
        className="flex items-center gap-1.5 border-b-2 border-transparent pb-2 text-sm font-semibold text-slate-500 aria-[current=page]:border-[#1E3A5F] aria-[current=page]:text-[#1E3A5F]">
        <t.icon size={16} />{t.id === 'lib-minio' ? 'Kho tệp' : t.name}
      </Link>)}
    </nav>
    {banks.isError && key !== 'guides' && key !== 'personal' && <button className="btn" onClick={() => banks.refetch()}>Chưa có danh mục ngân hàng. Thử lại</button>}
    {key === 'guides' ? <Suspense fallback={<p>Đang mở hướng dẫn…</p>}><Guides admin={user.role === 'ADMIN'} initialArticleId={Number(params.get('article')) || undefined} /></Suspense> :
      key === 'personal' ? <Suspense fallback={<p>Đang mở Tệp của tôi…</p>}><PersonalStoragePage /></Suspense> :
      key === 'upload' ? <Upload banks={banks.data ?? {}} /> :
      <Files user={user} mode={key} banks={banks.data ?? {}} />}
  </div>;
}
