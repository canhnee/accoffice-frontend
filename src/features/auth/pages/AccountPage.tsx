import { useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, LogOut } from 'lucide-react';
import { broadcastLogout, endSession, getCurrentSessionId, post, type Profile } from '@/shared/api/httpClient';

export function AccountPage() {
  const user = useOutletContext<Profile>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState({ old: false, next: false, confirm: false });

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
      const sid = getCurrentSessionId();
      await post(path, body);
      broadcastLogout({ sessionId: sid, userId: user.id, all: true });
      endSession(body ? 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' : 'Đã đăng xuất mọi thiết bị.');
    } catch (err) {
      setBusy(false);
      setError((err as Error).message);
    }
  }

  return <div className="mx-auto max-w-2xl space-y-5">
    <div>
      <h1 className="title">Tài khoản cá nhân</h1>
      <p className="mt-1 text-sm text-slate-500">Quản lý thông tin hồ sơ và bảo mật phiên đăng nhập</p>
    </div>
    <div className="panel flex items-center gap-4 p-5">
      <div className="grid size-12 shrink-0 place-items-center rounded-md border border-slate-200 bg-[#EDF2F7] text-base font-semibold text-[#1E3A5F]">
        {user.fullName.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0">
        <h2 className="font-semibold text-slate-900 break-words">{user.fullName}</h2>
        <p className="text-sm break-words text-slate-500">{user.username} · {user.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán'}</p>
      </div>
    </div>
    <form onSubmit={submit} className="panel space-y-4 p-6">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <KeyRound size={17} className="text-[#1E3A5F]" />
        <h2 className="font-semibold text-slate-900">Đổi mật khẩu</h2>
      </div>
      <div className="relative">
        <label className="field">Mật khẩu hiện tại
          <input name="oldPassword" type={visible.old ? 'text' : 'password'} required autoComplete="current-password" className="pr-11" />
        </label>
        <button
          type="button"
          aria-label={visible.old ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'}
          onClick={() => setVisible(v => ({ ...v, old: !v.old }))}
          className="absolute right-1 bottom-1 rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        >
          {visible.old ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      <div className="relative">
        <label className="field">Mật khẩu mới
          <input name="newPassword" type={visible.next ? 'text' : 'password'} required minLength={8} autoComplete="new-password" className="pr-11" />
        </label>
        <button
          type="button"
          aria-label={visible.next ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
          onClick={() => setVisible(v => ({ ...v, next: !v.next }))}
          className="absolute right-1 bottom-1 rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        >
          {visible.next ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      <p className="text-xs text-slate-500">Ít nhất 8 ký tự, gồm chữ hoa, chữ thường và số. Bạn sẽ cần đăng nhập lại trên mọi thiết bị.</p>
      <div className="relative">
        <label className="field">Xác nhận mật khẩu mới
          <input name="confirmation" type={visible.confirm ? 'text' : 'password'} required autoComplete="new-password" className="pr-11" />
        </label>
        <button
          type="button"
          aria-label={visible.confirm ? 'Ẩn xác nhận mật khẩu' : 'Hiện xác nhận mật khẩu'}
          onClick={() => setVisible(v => ({ ...v, confirm: !v.confirm }))}
          className="absolute right-1 bottom-1 rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        >
          {visible.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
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
