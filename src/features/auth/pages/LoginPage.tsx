import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, LogIn, User } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { getAccessToken, post, setSessionTokens } from '@/shared/api/httpClient';
import { Brand } from '@/app/layouts/Brand';

const LAMP_HUES = [45, 182, 345, 150, 220] as const;
// Default ON (color 1) -> OFF -> color 2 -> ... -> last color -> OFF -> repeat
const LAMP_SEQUENCE: readonly (number | null)[] = [0, null, 1, 2, 3, 4, null];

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
  const [seqIdx, setSeqIdx] = useState<number>(0);
  const [cordPulling, setCordPulling] = useState(false);

  const hueIdx = LAMP_SEQUENCE[seqIdx];
  const lampOn = hueIdx !== null;
  const activeHue = hueIdx !== null ? LAMP_HUES[hueIdx] : 220;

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
    setSeqIdx(prev => (prev + 1) % LAMP_SEQUENCE.length);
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
          opacity: lampOn ? 1 : 0.14,
          background: `radial-gradient(680px circle at 54% 34%, hsla(${activeHue}, 88%, 56%, 0.17), transparent 64%), radial-gradient(560px circle at 54% 66%, hsla(${activeHue}, 85%, 52%, 0.11), transparent 72%)`,
        }}
      />

      {/* Top branding */}
      <header className="relative z-20 mb-4 flex flex-col items-center text-center sm:mb-6">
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

      {/* Cantilever Floor Lamp overhanging the Login Card */}
      <div className="relative z-10 mx-auto w-full max-w-[720px] pt-[128px] sm:pt-[148px] md:pl-[168px]">
        {/* Large Cantilever Lamp + Downward Light Cone */}
        <svg
          viewBox="0 0 720 660"
          preserveAspectRatio="xMidYMin meet"
          className="pointer-events-none absolute top-0 left-0 z-10 h-full w-full overflow-visible"
          aria-label="Đèn đứng tương tác"
        >
          <defs>
            <radialGradient id="lampBulbGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={lampOn ? `hsl(${activeHue} 96% 80%)` : '#1e293b'} stopOpacity={lampOn ? 0.95 : 0.15} />
              <stop offset="100%" stopColor={lampOn ? `hsl(${activeHue} 90% 55%)` : '#0f172a'} stopOpacity="0" />
            </radialGradient>
            <linearGradient id="lampConeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={`hsl(${activeHue} 92% 66%)`} stopOpacity="0.34" />
              <stop offset="45%" stopColor={`hsl(${activeHue} 88% 58%)`} stopOpacity="0.14" />
              <stop offset="100%" stopColor={`hsl(${activeHue} 88% 52%)`} stopOpacity="0" />
            </linearGradient>
            <linearGradient id="lampShadeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#2b3140" />
              <stop offset="100%" stopColor="#121620" />
            </linearGradient>
            <linearGradient id="lampPoleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#171b24" />
              <stop offset="45%" stopColor="#2e3546" />
              <stop offset="100%" stopColor="#141820" />
            </linearGradient>
            <filter id="lampConeBlur" x="-20%" y="-10%" width="140%" height="130%">
              <feGaussianBlur stdDeviation="16" />
            </filter>
          </defs>

          {/* Downward conical light beam shining onto the login form */}
          <polygon
            points="356,118 524,118 690,560 190,560"
            fill="url(#lampConeGrad)"
            filter="url(#lampConeBlur)"
            className="transition-opacity duration-500"
            style={{ opacity: lampOn ? 1 : 0 }}
          />

          {/* Left vertical floor pole & heavy base (desktop) */}
          <g className="hidden md:block">
            <ellipse cx="92" cy="634" rx="74" ry="13" fill="rgba(0,0,0,0.68)" />
            <ellipse
              cx="92"
              cy="626"
              rx="60"
              ry="11"
              fill="#171b24"
              stroke={lampOn ? accentBorder : 'rgba(255,255,255,0.12)'}
              strokeWidth="1.6"
            />
            <rect x="76" y="596" width="32" height="30" rx="6" fill="url(#lampPoleGrad)" />
            {/* Tall vertical column */}
            <rect x="83" y="40" width="18" height="560" rx="9" fill="url(#lampPoleGrad)" />
            <line x1="89" y1="48" x2="89" y2="594" stroke="rgba(255,255,255,0.10)" strokeWidth="2" strokeLinecap="round" />
            {/* Horizontal cantilever arm reaching over the login form */}
            <rect x="83" y="34" width="366" height="18" rx="9" fill="url(#lampPoleGrad)" />
            <line x1="94" y1="39" x2="438" y2="39" stroke="rgba(255,255,255,0.12)" strokeWidth="2" strokeLinecap="round" />
            {/* Glowing corner joint */}
            <circle cx="92" cy="43" r="13" fill="#121620" stroke={lampOn ? accent : '#475569'} strokeWidth="2.5" />
            <circle cx="92" cy="43" r="4.5" fill={lampOn ? accent : '#475569'} />
          </g>

          {/* Overhead neck connector */}
          <rect x="432" y="34" width="16" height="34" rx="6" fill="url(#lampPoleGrad)" />
          <circle cx="440" cy="43" r="10" fill="#121620" stroke={lampOn ? accent : '#475569'} strokeWidth="2.2" />

          {/* Large Overhead Lamp Shade centered above the login card */}
          <g transform="translate(440 62)">
            {/* Bulb halo */}
            <ellipse
              cx="0"
              cy="58"
              rx="86"
              ry="42"
              fill="url(#lampBulbGlow)"
              className="transition-opacity duration-500"
              style={{ opacity: lampOn ? 0.95 : 0.1 }}
            />
            {/* Shade dome */}
            <path
              d="M -28 0 L 28 0 C 66 4, 88 26, 94 56 L -94 56 C -88 26, -66 4, -28 0 Z"
              fill="url(#lampShadeGrad)"
              stroke={lampOn ? accentBorder : 'rgba(255,255,255,0.16)'}
              strokeWidth="2"
            />
            {/* Shade inner rim */}
            <ellipse
              cx="0"
              cy="56"
              rx="92"
              ry="11"
              fill={lampOn ? `hsla(${activeHue}, 92%, 68%, 0.35)` : '#0d111a'}
              stroke={lampOn ? accent : 'rgba(255,255,255,0.14)'}
              strokeWidth="1.5"
            />
            {/* Glowing bulb */}
            <ellipse
              cx="0"
              cy="58"
              rx="22"
              ry="12"
              fill={lampOn ? `hsl(${activeHue} 96% 80%)` : '#334155'}
              className="transition-colors duration-300"
            />
          </g>

          {/* Interactive Pull Cord hanging beside the shade */}
          <g
            id="cord"
            role="button"
            tabIndex={0}
            aria-label={lampOn ? 'Kéo dây đèn để tắt hoặc đổi màu đèn' : 'Kéo dây đèn để bật sáng khung đăng nhập'}
            onClick={handlePullCord}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handlePullCord();
              }
            }}
            className="pointer-events-auto cursor-pointer outline-none"
            style={{
              transform: cordPulling ? 'translateY(18px)' : 'translateY(0px)',
              transition: 'transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1)',
            }}
          >
            {/* Generous hit target */}
            <rect x="336" y="112" width="44" height="156" fill="transparent" />
            <line
              x1="358"
              y1="114"
              x2="358"
              y2="236"
              stroke={lampOn ? `hsl(${activeHue} 78% 70%)` : '#64748b'}
              strokeWidth="2.6"
              strokeDasharray="4 3"
            />
            <circle
              cx="358"
              cy="245"
              r="13"
              fill={lampOn ? accent : '#1e293b'}
              stroke="#ffffff"
              strokeOpacity="0.55"
              strokeWidth="1.8"
            />
            <circle cx="358" cy="245" r="4.5" fill={lampOn ? '#ffffff' : '#64748b'} />
          </g>
        </svg>

        {/* Login Card directly beneath the overhead lamp shade */}
        <div className="relative z-20 mx-auto w-full max-w-[440px]">
          <form
            onSubmit={submit}
            className="relative space-y-5 rounded-2xl border bg-[#10141d]/90 p-6 shadow-2xl backdrop-blur-xl transition-all duration-500 sm:p-8"
            style={{
              borderColor: lampOn ? accentBorder : 'rgba(255,255,255,0.08)',
              boxShadow: lampOn
                ? `0 25px 60px -15px rgba(0,0,0,0.8), 0 0 36px -10px hsla(${activeHue}, 90%, 55%, 0.24)`
                : '0 20px 50px -15px rgba(0,0,0,0.7)',
              opacity: lampOn ? 1 : 0.04,
              pointerEvents: lampOn ? 'auto' : 'none',
              transform: lampOn ? 'translateY(0) scale(1)' : 'translateY(8px) scale(0.97)',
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
              <h1 className="text-2xl font-semibold tracking-tight text-white">
                Đăng nhập hệ thống
              </h1>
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
