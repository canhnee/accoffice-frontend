import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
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

  return (
    <main className="relative grid min-h-screen place-items-center bg-[#f6f8fb] px-4 py-10">
      <div
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{ backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)', backgroundSize: '24px 24px' }}
        aria-hidden
      />
      <div className="relative w-full max-w-[440px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <Brand size="lg" showWorkspace={false} />
          <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-slate-400">
            AccOffice · Không gian Kế toán Nội bộ
          </p>
        </div>
        <form onSubmit={submit} className="panel space-y-5 p-6 sm:p-8">
          <div className="border-b border-slate-100 pb-4">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Đăng nhập hệ thống</h1>
            <p className="mt-1 text-sm text-slate-500">Sử dụng tài khoản nội bộ được cấp để truy cập</p>
          </div>
          {error ? (
            <p role="alert" className="error">{error}</p>
          ) : (
            message && (
              <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm text-[#164e85]">
                {message}
              </p>
            )
          )}
          <label className="field">
            <span>Tên đăng nhập hoặc email</span>
            <div className="relative">
              <User size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
              <input
                autoComplete="username"
                autoCapitalize="none"
                required
                maxLength={254}
                placeholder="Ví dụ: ketoan01"
                className="pl-10"
                value={username}
                onChange={e => setUsername(e.target.value)}
              />
            </div>
          </label>
          <div className="relative">
            <label className="field">
              <span>Mật khẩu</span>
              <div className="relative">
                <Lock size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  autoComplete="current-password"
                  type={visible ? 'text' : 'password'}
                  required
                  placeholder="••••••••"
                  className="pr-11 pl-10"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                />
              </div>
            </label>
            <button
              className="absolute right-1 bottom-1 rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              type="button"
              aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <button className="btn primary w-full" disabled={busy}>
            {busy ? 'Đang xác thực…' : 'Đăng nhập'}
          </button>
          {quickLogin && (
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                className="btn w-full"
                disabled={busy}
                onClick={() => {
                  setUsername('admin');
                  setPassword('admin123');
                  void login('admin', 'admin123');
                }}
              >
                <LogIn size={16} aria-hidden />Đăng nhập nhanh tài khoản dev
              </button>
              <p className="text-center font-mono text-xs text-slate-400">admin / admin123</p>
            </div>
          )}
        </form>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <ShieldCheck size={14} aria-hidden />Kết nối phiên làm việc bảo mật nội bộ
        </p>
      </div>
    </main>
  );
}
