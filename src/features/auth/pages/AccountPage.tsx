import { useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { KeyRound, LogOut } from 'lucide-react';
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

  return <div className="max-w-2xl space-y-6">
    <div>
      <h1 className="title">Tài khoản cá nhân</h1>
      <p className="mt-1 text-sm text-slate-500">Quản lý thông tin hồ sơ và bảo mật phiên đăng nhập</p>
    </div>
    <div className="panel flex items-center gap-4 p-5">
      <div className="grid size-12 shrink-0 place-items-center rounded-full bg-[#216eb7]/12 text-lg font-bold text-[#164e85] ring-1 ring-[#216eb7]/20">
        {user.fullName.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0">
        <h2 className="font-semibold text-slate-900 break-words">{user.fullName}</h2>
        <p className="text-sm break-words text-slate-500">{user.username} · {user.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán'}</p>
      </div>
    </div>
    <form onSubmit={submit} className="panel space-y-4 p-6">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <KeyRound size={17} className="text-[#216eb7]" />
        <h2 className="font-semibold text-slate-900">Đổi mật khẩu</h2>
      </div>
      <label className="field">Mật khẩu hiện tại<input name="oldPassword" type="password" required autoComplete="current-password" /></label>
      <label className="field">Mật khẩu mới<input name="newPassword" type="password" required minLength={8} autoComplete="new-password" /></label>
      <p className="text-xs text-slate-500">Ít nhất 8 ký tự, gồm chữ hoa, chữ thường và số. Bạn sẽ cần đăng nhập lại trên mọi thiết bị.</p>
      <label className="field">Xác nhận mật khẩu mới<input name="confirmation" type="password" required autoComplete="new-password" /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button className="btn primary" disabled={busy}>Lưu mật khẩu</button>
        <button type="button" className="btn text-slate-600 hover:text-red-700" disabled={busy} onClick={() => finish('/auth/logout?all=true')}>
          <LogOut size={15} />Đăng xuất mọi thiết bị
        </button>
      </div>
    </form>
  </div>;
}
