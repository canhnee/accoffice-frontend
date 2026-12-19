import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/httpClient';
import type { Account } from './Users';

type Log = { id: number; userId: number; ts: string; ip?: string; action: string; detail?: string };
type Page = { items: Log[]; totalPages: number; totalElements: number };

export function Activity({ accounts, initialAction = '' }: { accounts: Account[]; initialAction?: string }) {
  const [filters, setFilters] = useState('');
  const [page, setPage] = useState(0);
  const [action, setAction] = useState(initialAction);
  const formRef = useRef<HTMLFormElement>(null);
  const { data, isError, refetch } = useQuery({
    queryKey: ['activity', filters, page],
    queryFn: () => apiFetch<Page>('/admin/activity?size=15&page=' + page + '&' + filters),
    staleTime: 0,
  });

  useEffect(() => {
    setAction(initialAction);
    if (!initialAction) return;
    const query = new URLSearchParams({ action: initialAction }).toString();
    setFilters(query);
    setPage(0);
  }, [initialAction]);

  function clearFilters() {
    formRef.current?.reset();
    setAction('');
    if (!filters && !page) refetch();
    setFilters('');
    setPage(0);
  }

  return <div className="space-y-4">
    <form ref={formRef} className="flex flex-wrap items-end gap-3" onSubmit={e => {
      e.preventDefault();
      const query = new URLSearchParams();
      new FormData(e.currentTarget).forEach((value, key) => { if (value) query.set(key, String(value)); });
      if (filters === query.toString() && !page) refetch();
      setFilters(query.toString());
      setPage(0);
    }}>
      <label className="field max-w-full">Người dùng<select name="userId">
        <option value="">Tất cả</option>
        {accounts.map(a => <option key={a.id} value={a.id}>{a.username}</option>)}
      </select></label>
      <label className="field">Hành động<input name="action" value={action} onChange={event => setAction(event.target.value)} placeholder="Ví dụ AI_QUOTA_USER_UPDATED" /></label>
      <label className="field">Từ ngày<input name="from" type="date" /></label>
      <label className="field">Đến ngày<input name="to" type="date" /></label>
      <button className="btn">Lọc nhật ký</button>
      <button type="button" className="btn" disabled={!filters} onClick={clearFilters}>Xóa bộ lọc</button>
    </form>
    {isError ? <p role="alert" className="error">Không tải được nhật ký. Kiểm tra khoảng ngày và thử lọc lại.</p>
      : !data ? <p>Đang tải nhật ký…</p> : <>
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr><th>Thời gian</th><th>Tài khoản</th><th>Hành động</th><th>Địa chỉ IP</th></tr></thead>
          <tbody>{data.items.map(row => <tr key={row.id}>
            <td className="whitespace-nowrap">{new Date(row.ts).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</td>
            <td>{accounts.find(a => a.id === row.userId)?.username ?? row.userId}</td>
            <td className="min-w-44">{row.action}
              {row.detail && <details className="mt-1 max-w-sm text-xs break-words text-slate-600">
                <summary className="cursor-pointer text-blue-700">Chi tiết</summary>{row.detail}
              </details>}</td>
            <td>{row.ip ?? '—'}</td>
          </tr>)}</tbody>
        </table>
        {!data.items.length && <p className="p-4 text-sm">Không có hoạt động phù hợp.</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
        <span className="mr-auto">{data.totalElements} hoạt động</span>
        <button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>Trước</button>
        {page + 1} / {data.totalPages || 1}
        <button className="btn" disabled={page + 1 >= data.totalPages} onClick={() => setPage(page + 1)}>Sau</button>
      </div>
    </>}
  </div>;
}
