import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { post, tokenKey } from '@/shared/api/httpClient';
import { Brand } from '@/app/layouts/Brand';

export function LoginPage() {
  const quickLogin = import.meta.env.VITE_DEV_QUICK_LOGIN === 'true';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message] = useState(() => sessionStorage.getItem('loginMessage'));
  if (sessionStorage.getItem(tokenKey)) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    await login(username, password);
  }

  async function login(loginUsername: string, loginPassword: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await post<{ accessToken: string }>('/auth/login', {
        username: loginUsername, password: loginPassword,
      });
      sessionStorage.removeItem('loginMessage');
      sessionStorage.setItem(tokenKey, result.accessToken);
      window.location.replace('/');
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    }
  }

  return <main className="grid min-h-screen place-items-center px-4 py-10">
    <div className="w-full max-w-[420px]">
      <div className="mb-7 text-center"><Brand /></div>
      <form onSubmit={submit} className="panel space-y-5 p-6 shadow-sm sm:p-9">
        <div><h1 className="title">Đăng nhập</h1>
          <p className="mt-2 text-sm text-slate-600">Không gian làm việc của phòng kế toán</p></div>
        {error ? <p role="alert" className="error">{error}</p> : message && <p role="status">{message}</p>}
        <label className="field">Tên đăng nhập hoặc email
          <input autoComplete="username" autoCapitalize="none" required maxLength={254}
            value={username} onChange={e => setUsername(e.target.value)} />
        </label>
        <div className="relative">
          <label className="field">Mật khẩu
            <input autoComplete="current-password" type={visible ? 'text' : 'password'} required
              className="pr-12" value={password} onChange={e => setPassword(e.target.value)} />
          </label>
          <button className="absolute right-0 bottom-0 p-3 text-slate-600" type="button"
            aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <button className="btn primary w-full" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        {quickLogin && <div className="space-y-3 border-t border-slate-200 pt-5">
          <button type="button" className="btn w-full" disabled={busy} onClick={() => {
            setUsername('admin');
            setPassword('admin123');
            void login('admin', 'admin123');
          }}>
            <LogIn size={17} aria-hidden />Đăng nhập nhanh tài khoản dev
          </button>
          <p className="text-center text-xs text-slate-600">admin / admin123</p>
        </div>}
      </form>
    </div>
  </main>;
}
