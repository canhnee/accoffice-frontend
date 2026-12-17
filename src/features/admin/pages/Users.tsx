import { useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { apiFetch, type Profile } from '@/shared/api/httpClient';
import { foldVietnamese } from '@/shared/utils/format';

export type Account = Profile & { email?: string; active: boolean };

export function Users({ accounts }: { accounts: Account[] }) {
  const me = useOutletContext<Profile>();
  const client = useQueryClient();
  const [editor, setEditor] = useState<Account | 'create'>();
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const editing = editor && editor !== 'create' ? editor : null;
  const self = me.id === editing?.id;
  const shown = accounts.filter(a =>
    foldVietnamese([a.fullName, a.username, a.email].join(' ')).includes(foldVietnamese(search)));

  function open(target?: Account | 'create') {
    setError('');
    setMessage('');
    setEditor(target);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    if (self) values.role = 'ADMIN';
    setBusy(true);
    setError('');
    try {
      await apiFetch(editing ? '/admin/users/' + editing.id : '/admin/users', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify({ ...values, email: values.email || null,
          active: editing ? self || values.active === 'true' : undefined }),
      });
      await client.invalidateQueries({ queryKey: ['users'] });
      if (self) await client.invalidateQueries({ queryKey: ['me'] });
      setEditor(undefined);
      setSearch('');
      setMessage(editing ? 'Đã cập nhật tài khoản.' : 'Đã tạo tài khoản.');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  if (editor) return <form onSubmit={submit} className="panel max-w-2xl space-y-5 p-5 sm:p-7">
    <h2 className="text-lg font-semibold">{editing ? 'Sửa tài khoản' : 'Thêm người dùng'}</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="field">Tên đăng nhập
        <input required disabled={!!editing} name="username" defaultValue={editing?.username}
          pattern="[a-zA-Z0-9._\-]{3,80}" title="3–80 ký tự gồm chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới" autoComplete="off" />
      </label>
      <label className="field">Họ và tên<input name="fullName" required maxLength={120} defaultValue={editing?.fullName} /></label>
      <label className="field">Email (tùy chọn)<input type="email" name="email" maxLength={254} defaultValue={editing?.email ?? ''} /></label>
      <label className="field">Vai trò
        <select name="role" disabled={self} defaultValue={editing?.role ?? 'USER'}>
          <option value="USER">Kế toán</option><option value="ADMIN">Quản trị viên</option>
        </select>
      </label>
      {editing ? <label className="field">Trạng thái
        <select name="active" disabled={self} defaultValue={String(editing.active)}>
          <option value="true">Hoạt động</option><option value="false">Đã khóa</option>
        </select>
      </label> : <label className="field sm:col-span-2">Mật khẩu ban đầu
        <input aria-label="Mật khẩu ban đầu" aria-describedby="pwdHint" name="password" required type="password" autoComplete="new-password" minLength={8} />
        <span id="pwdHint" className="text-xs font-normal">Ít nhất 8 ký tự, gồm chữ hoa, chữ thường và số.</span>
      </label>}
    </div>
    {editing && !self && <p className="text-sm text-slate-600">Khóa hoặc đổi vai trò sẽ đăng xuất người dùng trên mọi thiết bị.</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="flex gap-3">
      <button disabled={busy} className="btn primary">{editing ? 'Lưu thay đổi' : 'Tạo tài khoản'}</button>
      <button disabled={busy} type="button" className="btn" onClick={() => open()}>Hủy</button>
    </div>
  </form>;

  return <div className="space-y-4">
    <div className="flex flex-wrap justify-between gap-3">
      <input className="control max-w-xs" aria-label="Tìm theo tên đăng nhập, họ tên hoặc email" placeholder="Tìm theo tên đăng nhập, họ tên hoặc email" value={search} onChange={e => setSearch(e.target.value)} />
      <button className="btn primary" onClick={() => open('create')}><UserPlus size={16} />Thêm người dùng</button>
    </div>
    {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
    <div className="panel overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr><th>Người dùng</th><th>Vai trò</th><th>Trạng thái</th><th aria-label="Thao tác" /></tr></thead>
        <tbody>{shown.map(a => <tr key={a.id}>
          <td className="min-w-48 break-words"><div className="font-semibold">{a.fullName}</div>
            <div className="mt-1 text-xs text-slate-600">{a.username}{a.email && ' · ' + a.email}</div></td>
          <td className="whitespace-nowrap">{a.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán'}</td>
          <td><span className={'rounded px-2 py-1 text-xs font-semibold whitespace-nowrap ' +
            (a.active ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800')}>{a.active ? 'Hoạt động' : 'Đã khóa'}</span></td>
          <td className="text-right"><button className="p-2 font-semibold text-blue-700" aria-label={'Sửa ' + a.username} onClick={() => open(a)}>Sửa</button></td>
        </tr>)}</tbody>
      </table>
      {!shown.length && <p className="p-5 text-sm">Không tìm thấy người dùng.</p>}
    </div>
  </div>;
}
