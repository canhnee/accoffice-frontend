import { useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { endSession, post, type Profile } from '@/shared/api/httpClient';

export function AccountPage() {
  const user = useOutletContext<Profile>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (data.get('newPassword') !== data.get('confirmation')) {
      setError('Xác nhận mật khẩu chưa khớp.');
      return;
    }
    await finish('/auth/change-password', { oldPassword: data.get('oldPassword'), newPassword: data.get('newPassword') });
  }
  async function finish(path: string, body?: unknown) {
    setBusy(true);
    try {
      await post(path, body);
      endSession(body ? 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' : 'Đã đăng xuất mọi thiết bị.');
    } catch (err) {
      setBusy(false);
      setError((err as Error).message);
    }
  }

  return <div className="max-w-xl space-y-5">
    <h1 className="title">Tài khoản</h1>
    <div className="panel p-5">
      <h2 className="font-semibold break-words">{user.fullName}</h2>
      <p className="text-sm break-words text-slate-600">{user.username} · {user.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán'}</p>
    </div>
    <form onSubmit={submit} className="panel space-y-4 p-5">
      <h2 className="font-semibold">Đổi mật khẩu</h2>
      <label className="field">Mật khẩu hiện tại<input name="oldPassword" type="password" required autoComplete="current-password" /></label>
      <label className="field">Mật khẩu mới<input name="newPassword" type="password" required minLength={8} autoComplete="new-password" /></label>
      <p className="text-sm text-slate-600">Ít nhất 8 ký tự, gồm chữ hoa, chữ thường và số. Bạn sẽ cần đăng nhập lại trên mọi thiết bị.</p>
      <label className="field">Xác nhận mật khẩu mới<input name="confirmation" type="password" required autoComplete="new-password" /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>Lưu mật khẩu</button>
    </form>
    <button className="btn" disabled={busy} onClick={() => finish('/auth/logout?all=true')}>Đăng xuất mọi thiết bị</button>
  </div>;
}
