import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '@/shared/api/httpClient';
import { Users, type Account } from './Users';
import { Activity } from './Activity';
import { Settings } from './Settings';

const tabs = [['users', 'Người dùng'], ['activity', 'Nhật ký'], ['settings', 'Cấu hình']];

export function AdminPage() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find(t => t[0] === params.get('tab'))?.[0] ?? 'users';
  const accounts = useQuery({ queryKey: ['users'], queryFn: () => apiFetch<Account[]>('/admin/users') });

  return <div className="min-w-0 space-y-6">
    <div>
      <h1 className="title">Quản trị hệ thống</h1>
      <p className="mt-1 text-sm text-slate-500">Quản lý tài khoản nhân sự, nhật ký hoạt động và tham số kế toán</p>
    </div>
    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-1">
      {tabs.map(([id, label]) => <button key={id} aria-pressed={tab === id}
        onClick={() => setParams({ tab: id })}
        className={'rounded-md px-4 py-2 text-sm font-semibold transition-all ' +
          (tab === id ? 'bg-white text-[#164e85] shadow-xs ring-1 ring-slate-200/80' : 'text-slate-600 hover:text-slate-900')}>{label}</button>)}
    </div>
    {tab === 'settings' ? <Settings /> : accounts.isError ?
      <p role="alert" className="error">Không tải được tài khoản. <button className="btn" onClick={() => accounts.refetch()}>Thử lại</button></p>
      : !accounts.data ? <p role="status" className="text-sm text-slate-600">Đang tải người dùng…</p>
      : tab === 'activity' ? <Activity accounts={accounts.data} /> : <Users accounts={accounts.data} />}
  </div>;
}
