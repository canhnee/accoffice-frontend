import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, Power, User } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { getAccessToken, post, setSessionTokens } from '@/shared/api/httpClient';
import { Brand } from '@/app/layouts/Brand';

const LAMP_HUES = [45, 182, 345, 150, 220] as const;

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
  // Start illuminated on step 0 (hue 45) so the login form is immediately ready; pulling the cord cycles hues and toggles off/on
  const [lampStep, setLampStep] = useState<number>(0);
  const [cordPulling, setCordPulling] = useState(false);

  const lampOn = lampStep >= 0;
  const activeHue = lampOn ? LAMP_HUES[lampStep % LAMP_HUES.length] : 220;

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockSeconds(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds > 0]);

  if (getAccessToken()) return <Navigate to="/" replace />;

  function handlePullCord() {
    setCordPulling(true);
    window.setTimeout(() => setCordPulling(false), 260);
    setLampStep(prev => {
      if (prev < 0) return 0;
      if (prev >= LAMP_HUES.length - 1) return -1;
      return prev + 1;
    });
  }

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

  const accent = `hsl(${activeHue} 88% 60%)`;
  const accentSoft = `hsla(${activeHue}, 90%, 60%, 0.18)`;
  const accentBorder = `hsla(${activeHue}, 88%, 62%, 0.45)`;
  const accentButton = `linear-gradient(135deg, hsl(${activeHue} 84% 52%), hsl(${(activeHue + 18) % 360} 88% 44%))`;

  const themeStyle = {
    '--lamp-accent': accent,
    '--lamp-soft': accentSoft,
    '--lamp-border': accentBorder,
  } as CSSProperties;

  return (
    <main
      style={themeStyle}
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#080a0f] px-4 py-8 text-slate-100 select-none"
    >
      {/* Ambient background glow */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 transition-opacity duration-700"
        style={{
          opacity: lampOn ? 1 : 0.18,
          background: `radial-gradient(620px circle at 28% 36%, hsla(${activeHue}, 88%, 55%, 0.16), transparent 65%), radial-gradient(520px circle at 72% 62%, hsla(${activeHue}, 85%, 52%, 0.10), transparent 70%)`,
        }}
      />

      {/* Top branding */}
      <header className="relative z-10 mb-6 flex flex-col items-center text-center sm:mb-8">
        <div className="drop-shadow-[0_2px_12px_rgba(255,255,255,0.22)]">
          <Brand size="xl" showWorkspace={false} />
        </div>
        <p
          className="mt-3 text-[11px] font-semibold uppercase tracking-[0.28em] transition-colors duration-500"
          style={{ color: lampOn ? `hsl(${activeHue} 78% 72%)` : '#64748b' }}
        >
          AccOffice · Kế toán Nội bộ
        </p>
      </header>

      {/* Main 2-column stage: Articulated Desk Lamp + Pull Cord (Left) | Glassmorphic Login Card (Right) */}
      <div className="relative z-10 grid w-full max-w-[920px] grid-cols-1 items-center gap-6 md:grid-cols-[320px_1fr] md:gap-10">
        {/* Left: Desk Lamp + Pull Cord */}
        <div className="relative mx-auto flex w-full max-w-[280px] flex-col items-center md:max-w-none">
          {/* Diagonal conical light beam */}
          <div
            aria-hidden
            className="pointer-events-none absolute top-[78px] left-[54%] hidden h-[340px] w-[520px] origin-top-left -rotate-12 transition-all duration-700 md:block"
            style={{
              opacity: lampOn ? 0.9 : 0,
              transform: lampOn ? 'rotate(-8deg) scale(1)' : 'rotate(-8deg) scale(0.85)',
              background: `conic-gradient(from 102deg at 0% 10%, hsla(${activeHue}, 92%, 64%, 0.24) 0deg, hsla(${activeHue}, 90%, 60%, 0.08) 28deg, transparent 54deg)`,
              filter: 'blur(12px)',
            }}
          />

          <svg
            viewBox="0 0 280 340"
            className="relative z-10 h-[220px] w-[200px] overflow-visible md:h-[340px] md:w-[280px]"
            aria-label="Đèn bàn tương tác"
          >
            <defs>
              <radialGradient id="lampBulbGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={lampOn ? `hsl(${activeHue} 95% 75%)` : '#1e293b'} stopOpacity={lampOn ? 0.95 : 0.2} />
                <stop offset="100%" stopColor={lampOn ? `hsl(${activeHue} 90% 55%)` : '#0f172a'} stopOpacity="0" />
              </radialGradient>
              <linearGradient id="lampShadeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#262b38" />
                <stop offset="100%" stopColor="#12151d" />
              </linearGradient>
            </defs>

            {/* Desk shadow & base */}
            <ellipse cx="105" cy="316" rx="68" ry="12" fill="rgba(0,0,0,0.65)" />
            <ellipse
              cx="105"
              cy="310"
              rx="54"
              ry="10"
              fill="#171b24"
              stroke={lampOn ? accentBorder : 'rgba(255,255,255,0.12)'}
              strokeWidth="1.5"
            />
            <rect x="94" y="294" width="22" height="16" rx="4" fill="#1e2430" />

            {/* Lower arm */}
            <line x1="105" y1="296" x2="64" y2="188" stroke="#232836" strokeWidth="10" strokeLinecap="round" />
            <line x1="105" y1="296" x2="64" y2="188" stroke="rgba(255,255,255,0.08)" strokeWidth="2" strokeLinecap="round" />

            {/* Upper arm */}
            <line x1="64" y1="188" x2="152" y2="94" stroke="#262c3b" strokeWidth="9" strokeLinecap="round" />
            <line x1="64" y1="188" x2="152" y2="94" stroke="rgba(255,255,255,0.10)" strokeWidth="2" strokeLinecap="round" />

            {/* Articulated glowing joints */}
            <circle cx="105" cy="296" r="8" fill="#121620" stroke={lampOn ? accent : '#475569'} strokeWidth="2.5" />
            <circle cx="64" cy="188" r="9" fill="#121620" stroke={lampOn ? accent : '#475569'} strokeWidth="2.5" />
            <circle cx="64" cy="188" r="3" fill={lampOn ? accent : '#475569'} />
            <circle cx="152" cy="94" r="8" fill="#121620" stroke={lampOn ? accent : '#475569'} strokeWidth="2.5" />

            {/* Lamp shade + glowing bulb */}
            <g transform="translate(152 94) rotate(-26)">
              {/* Bulb glow */}
              <circle cx="28" cy="26" r="38" fill="url(#lampBulbGlow)" className="transition-opacity duration-500" />
              <ellipse
                cx="26"
                cy="24"
                rx="13"
                ry="9"
                fill={lampOn ? `hsl(${activeHue} 95% 76%)` : '#334155'}
                className="transition-colors duration-300"
              />
              {/* Shade dome */}
              <path
                d="M -6 14 C -4 -18, 56 -18, 58 14 L 46 24 L 6 24 Z"
                fill="url(#lampShadeGrad)"
                stroke={lampOn ? accentBorder : 'rgba(255,255,255,0.14)'}
                strokeWidth="1.6"
              />
            </g>

            {/* Interactive Pull Cord */}
            <g
              id="cord"
              role="button"
              tabIndex={0}
              aria-label={lampOn ? 'Kéo dây đèn để đổi màu hoặc tắt đèn' : 'Kéo dây đèn để bật sáng khung đăng nhập'}
              onClick={handlePullCord}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handlePullCord();
                }
              }}
              className="cursor-pointer outline-none"
              style={{
                transform: cordPulling ? 'translateY(16px)' : 'translateY(0px)',
                transition: 'transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
            >
              {/* Invisible wider hit target */}
              <rect x="172" y="114" width="38" height="126" fill="transparent" />
              <line
                x1="191"
                y1="114"
                x2="191"
                y2="214"
                stroke={lampOn ? `hsl(${activeHue} 75% 68%)` : '#64748b'}
                strokeWidth="2.5"
                strokeDasharray="3 3"
              />
              <circle
                cx="191"
                cy="222"
                r="11"
                fill={lampOn ? accent : '#1e293b'}
                stroke="#ffffff"
                strokeOpacity="0.5"
                strokeWidth="1.5"
              />
              <circle cx="191" cy="222" r="4" fill={lampOn ? '#ffffff' : '#64748b'} />
            </g>
          </svg>

          <button
            type="button"
            onClick={handlePullCord}
            aria-label={lampOn ? 'Đổi màu hoặc tắt đèn' : 'Bật đèn'}
            title={lampOn ? 'Đổi màu hoặc tắt đèn' : 'Bật đèn'}
            className="mt-1 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 transition hover:border-white/30 hover:bg-white/10"
            style={{
              borderColor: lampOn ? accentBorder : 'rgba(255,255,255,0.12)',
              boxShadow: lampOn ? `0 0 14px -4px ${accent}` : 'none',
            }}
          >
            <Power size={16} style={{ color: lampOn ? accent : '#64748b' }} />
          </button>
        </div>

        {/* Right: Dark Glassmorphic Login Card */}
        <div className="relative mx-auto w-full max-w-[440px]">
          <form
            onSubmit={submit}
            className="relative space-y-5 rounded-2xl border bg-[#10141d]/90 p-6 shadow-2xl backdrop-blur-xl transition-all duration-500 sm:p-8"
            style={{
              borderColor: lampOn ? accentBorder : 'rgba(255,255,255,0.08)',
              boxShadow: lampOn
                ? `0 25px 60px -15px rgba(0,0,0,0.8), 0 0 36px -10px hsla(${activeHue}, 90%, 55%, 0.24)`
                : '0 20px 50px -15px rgba(0,0,0,0.7)',
              opacity: lampOn ? 1 : 0.42,
              transform: lampOn ? 'translateY(0) scale(1)' : 'translateY(6px) scale(0.985)',
            }}
          >
            {/* Status dot */}
            <span
              aria-hidden
              className="absolute top-5 right-5 h-2.5 w-2.5 rounded-full transition-all duration-500"
              style={{
                backgroundColor: lampOn ? accent : '#475569',
                boxShadow: lampOn ? `0 0 12px ${accent}` : 'none',
              }}
            />

            <div className="border-b border-white/10 pb-4">
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.22em] transition-colors duration-500"
                style={{ color: lampOn ? `hsl(${activeHue} 80% 68%)` : '#64748b' }}
              >
                Không gian làm việc
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
                Đăng nhập hệ thống
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Sử dụng tài khoản nội bộ được cấp để truy cập
              </p>
            </div>

            {displayError ? (
              <p
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
              >
                {displayError}
              </p>
            ) : (
              message && (
                <p
                  role="status"
                  className="rounded-lg border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-slate-200"
                >
                  {message}
                </p>
              )
            )}

            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-slate-300">Tên đăng nhập hoặc email</span>
              <div className="relative">
                <User
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
                />
                <input
                  autoComplete="username"
                  autoCapitalize="none"
                  required
                  maxLength={254}
                  placeholder="Ví dụ: ketoan01"
                  className="w-full rounded-xl border border-white/12 bg-[#0a0d14] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder:text-slate-500 focus:border-[color:var(--lamp-accent)] focus:ring-2 focus:ring-[color:var(--lamp-soft)] focus:outline-none"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                />
              </div>
            </label>

            <div className="relative">
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-slate-300">Mật khẩu</span>
                <div className="relative">
                  <Lock
                    size={16}
                    className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    autoComplete="current-password"
                    type={visible ? 'text' : 'password'}
                    required
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/12 bg-[#0a0d14] py-2.5 pr-11 pl-10 text-sm text-white placeholder:text-slate-500 focus:border-[color:var(--lamp-accent)] focus:ring-2 focus:ring-[color:var(--lamp-soft)] focus:outline-none"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                </div>
              </label>
              <button
                className="absolute right-1.5 bottom-1.5 rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"
                type="button"
                aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || lockSeconds > 0}
              className="w-full cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                background: accentButton,
                color: activeHue === 45 || activeHue === 150 || activeHue === 182 ? '#080a0f' : '#ffffff',
              }}
            >
              {busy ? 'Đang xác thực…' : lockSeconds > 0 ? `Thử lại sau ${formatCountdown(lockSeconds)}` : 'Đăng nhập'}
            </button>

            {quickLogin && (
              <div className="space-y-2 border-t border-white/10 pt-4">
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/5 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/10 disabled:opacity-50"
                  disabled={busy || lockSeconds > 0}
                  onClick={() => {
                    setUsername('admin');
                    setPassword('admin123');
                    void login('admin', 'admin123');
                  }}
                >
                  <LogIn size={16} aria-hidden />
                  Đăng nhập nhanh tài khoản Admin
                </button>
                <p className="text-center text-xs text-slate-500">admin / admin123</p>
                {accountantUsername && accountantPassword && (
                  <>
                    <button
                      type="button"
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/5 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/10 disabled:opacity-50"
                      disabled={busy || lockSeconds > 0}
                      onClick={() => {
                        setUsername(accountantUsername);
                        setPassword(accountantPassword);
                        void login(accountantUsername, accountantPassword);
                      }}
                    >
                      <LogIn size={16} aria-hidden />
                      Đăng nhập nhanh tài khoản Kế toán
                    </button>
                    <p className="text-center text-xs text-slate-500">
                      {accountantUsername} / {accountantPassword}
                    </p>
                  </>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </main>
  );
}
