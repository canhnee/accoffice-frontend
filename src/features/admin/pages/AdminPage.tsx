import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '@/shared/api/httpClient';
import { Users, type Account } from './Users';
import { Activity } from './Activity';
import { Settings } from './Settings';
import { StorageAdmin } from './StorageAdmin';
import { AiAdmin } from './AiAdmin';

const tabs = [['users', 'Người dùng'], ['activity', 'Nhật ký'], ['settings', 'Cấu hình'], ['storage', 'Lưu trữ'], ['ai', 'AI']];

export function AdminPage() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find(t => t[0] === params.get('tab'))?.[0] ?? 'users';
  const accounts = useQuery({ queryKey: ['users'], queryFn: () => apiFetch<Account[]>('/admin/users') });

  return <div className="mx-auto max-w-6xl min-w-0 space-y-6">
    <div>
      <h1 className="title">Quản trị hệ thống</h1>
      <p className="mt-1 text-sm text-slate-500">Quản lý tài khoản nhân sự, nhật ký hoạt động và tham số kế toán</p>
    </div>
    <div className="inline-flex max-w-full flex-wrap rounded-md border border-slate-200 bg-white p-1">
      {tabs.map(([id, label]) => <button key={id} aria-pressed={tab === id}
        onClick={() => setParams({ tab: id })}
        className={'whitespace-nowrap rounded px-2 sm:px-4 py-1.5 text-sm font-medium transition-colors ' +
          (tab === id ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:text-[#1E3A5F]')}>{label}</button>)}
    </div>
    {tab === 'settings' ? <Settings /> : tab === 'storage' ? <StorageAdmin accounts={accounts.data ?? []} /> : tab === 'ai' ? <AiAdmin accounts={accounts.data ?? []} /> : accounts.isError ?
      <p role="alert" className="error">Không tải được tài khoản. <button className="btn" onClick={() => accounts.refetch()}>Thử lại</button></p>
      : !accounts.data ? <p role="status" className="text-sm text-slate-600">Đang tải người dùng…</p>
      : tab === 'activity' ? <Activity accounts={accounts.data} initialAction={params.get('action') ?? ''} /> : <Users accounts={accounts.data} />}
  </div>;
}
