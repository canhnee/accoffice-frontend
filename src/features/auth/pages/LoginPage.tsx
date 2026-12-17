import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, User } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { getAccessToken, post, setSessionTokens } from '@/shared/api/httpClient';
import { Brand } from '@/app/layouts/Brand';

function parseLockoutSeconds(msg: string): number {
  const minSec = msg.match(/Thử lại sau\s+(\d+)\s+phút\s+(\d+)\s+giây/i);
  if (minSec) return Number(minSec[1]) * 60 + Number(minSec[2]);
  const onlySec = msg.match(/Thử lại sau\s+(\d+)\s+giây/i);
  if (onlySec) return Number(onlySec[1]);
  return 0;
}

function formatCountdown(total: number): string {
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return mins > 0 ? `${mins} phút ${secs} giây` : `${secs} giây`;
}

export function LoginPage() {
  const quickLogin = import.meta.env.VITE_DEV_QUICK_LOGIN === 'true';
  const accountantUsername = import.meta.env.VITE_DEV_ACCOUNTANT_USERNAME;
  const accountantPassword = import.meta.env.VITE_DEV_ACCOUNTANT_PASSWORD;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [lockSeconds, setLockSeconds] = useState(0);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message] = useState(() => sessionStorage.getItem('loginMessage'));

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockSeconds(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds > 0]);

  if (getAccessToken()) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    await login(username, password);
  }

  async function login(loginUsername: string, loginPassword: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setLockSeconds(0);
    try {
      const result = await post<{ accessToken: string; refreshToken?: string }>('/auth/login', {
        username: loginUsername, password: loginPassword,
      });
      sessionStorage.removeItem('loginMessage');
      setSessionTokens(result.accessToken, result.refreshToken, true);
      window.location.replace('/');
    } catch (err) {
      setBusy(false);
      const msg = err instanceof Error ? err.message : 'Đăng nhập thất bại';
      const parsed = parseLockoutSeconds(msg);
      if (parsed > 0) setLockSeconds(parsed);
      setError(msg);
    }
  }

  const displayError = lockSeconds > 0
    ? `Đăng nhập sai quá nhiều lần. Thử lại sau ${formatCountdown(lockSeconds)}.`
    : error;

  return (
    <main className="grid min-h-screen place-items-center bg-[#F4F5F7] px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <Brand size="lg" showWorkspace={false} />
          <p className="mt-2.5 text-xs font-medium uppercase tracking-wider text-slate-500">
            AccOffice · Kế toán Nội bộ
          </p>
        </div>
        <form onSubmit={submit} className="panel space-y-5 p-6 sm:p-8">
          <div className="border-b border-slate-100 pb-4">
            <h1 className="title">Đăng nhập hệ thống</h1>
            <p className="mt-1 text-sm text-slate-500">Sử dụng tài khoản nội bộ được cấp để truy cập</p>
          </div>
          {displayError ? (
            <p role="alert" className="error">{displayError}</p>
          ) : (
            message && (
              <p role="status" className="rounded-md border border-slate-200 bg-[#EDF2F7] px-3.5 py-2.5 text-sm text-[#1E3A5F]">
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
              className="absolute right-1 bottom-1 rounded p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              type="button"
              aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <button className="btn primary w-full" disabled={busy || lockSeconds > 0}>
            {busy ? 'Đang xác thực…' : lockSeconds > 0 ? `Thử lại sau ${formatCountdown(lockSeconds)}` : 'Đăng nhập'}
          </button>
          {quickLogin && (
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className="btn w-full"
                disabled={busy || lockSeconds > 0}
                onClick={() => {
                  setUsername('admin');
                  setPassword('admin123');
                  void login('admin', 'admin123');
                }}
              >
                <LogIn size={16} aria-hidden />Đăng nhập nhanh tài khoản Admin
              </button>
              <p className="text-center text-xs text-slate-400">admin / admin123</p>
              {accountantUsername && accountantPassword && (
                <>
                  <button
                    type="button"
                    className="btn w-full"
                    disabled={busy || lockSeconds > 0}
                    onClick={() => {
                      setUsername(accountantUsername);
                      setPassword(accountantPassword);
                      void login(accountantUsername, accountantPassword);
                    }}
                  >
                    <LogIn size={16} aria-hidden />Đăng nhập nhanh tài khoản Kế toán
                  </button>
                  <p className="text-center text-xs text-slate-400">
                    {accountantUsername} / {accountantPassword}
                  </p>
                </>
              )}
            </div>
          )}
        </form>
        
      </div>
    </main>
  );
}
