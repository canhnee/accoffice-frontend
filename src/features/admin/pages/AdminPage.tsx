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
    <h1 className="title">Quản trị</h1>
    <div className="flex gap-5 border-b border-slate-200">
      {tabs.map(([id, label]) => <button key={id} aria-pressed={tab === id}
        onClick={() => setParams({ tab: id })}
        className="border-b-2 border-transparent pb-3 text-sm font-semibold text-slate-600 aria-pressed:border-blue-700 aria-pressed:text-blue-700">{label}</button>)}
    </div>
    {tab === 'settings' ? <Settings /> : accounts.isError ?
      <p role="alert" className="error">Không tải được tài khoản. <button className="btn" onClick={() => accounts.refetch()}>Thử lại</button></p>
      : !accounts.data ? <p>Đang tải người dùng…</p>
      : tab === 'activity' ? <Activity accounts={accounts.data} /> : <Users accounts={accounts.data} />}
  </div>;
}
