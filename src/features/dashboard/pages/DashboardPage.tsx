import { TabLocation } from '@/app/layouts/TabLocation';
import { useContext, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { ArrowUpRight, Check, Copy, Pin, PinOff, Search } from 'lucide-react';
import {
  DESKS,
  workbenchFor,
  getPaths,
  getPinnedToolIds,
  savePinnedToolIds,
  toolsFor,
} from '@/app/layouts/navigation';
import { calcForwardVat, calcReverseVat } from '@/engines/calc/vatCalculator';
import { apiFetch, type Profile } from '@/shared/api/httpClient';
import { foldVietnamese, formatVnd } from '@/shared/utils/format';

type LensFilter = 'all' | 'live' | 'pinned' | 'tax-inv' | 'doc-sign';

export function DashboardPage() {
  const user = useOutletContext<Profile>();
  const navigate = useNavigate();
  const resume = useContext(TabLocation);
  const available = workbenchFor(user);
  const [pins, setPins] = useState(() => getPinnedToolIds(user));
  const [spotlight, setSpotlight] = useState('');
  const [lens, setLens] = useState<LensFilter>('all');
  const [focalTab, setFocalTab] = useState<'vat' | 'recent'>('vat');
  const [vatMode, setVatMode] = useState<'forward' | 'reverse'>('reverse');
  const [vatAmount, setVatAmount] = useState(10_800_000);
  const [selectedRate, setSelectedRate] = useState<number>();
  const [copied, setCopied] = useState(false);

  const vatQuery = useQuery({
    queryKey: ['vat'],
    queryFn: () => apiFetch<number>('/settings/vat'),
    staleTime: 60_000,
  });

  const rate = selectedRate ?? vatQuery.data ?? 8;
  const vatResult = vatMode === 'forward' ? calcForwardVat(vatAmount, rate) : calcReverseVat(vatAmount, rate);
  const recentPaths = getPaths(user, 'recent');
  const navTools = toolsFor(user);

  const pinnedTools = pins
    .map(id => available.find(t => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  function togglePin(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    const next = pins.includes(id) ? pins.filter(p => p !== id) : [id, ...pins];
    setPins(next);
    savePinnedToolIds(user, next);
  }

  function openTool({ deskId, path }: (typeof available)[number]) {
    const desk = DESKS.find(d => d.id === deskId);
    if (desk) navigate(path ?? desk.path);
  }

  function matches(t: (typeof available)[number]) {
    const q = foldVietnamese(spotlight.trim());
    const matchQ = !q || foldVietnamese(`${t.name} ${t.desc} ${t.code} ${t.keywords}`).includes(q);
    const matchL =
      lens === 'all' ||
      (lens === 'live' && t.status === 'live') ||
      (lens === 'pinned' && pins.includes(t.id)) ||
      (lens === 'tax-inv' && t.group === 'tax-inv') ||
      (lens === 'doc-sign' && t.group === 'doc-sign');
    return matchQ && matchL;
  }

  async function copyVat() {
    const text = `Trước thuế: ${formatVnd(vatResult.preTax)} | VAT ${rate}%: ${formatVnd(vatResult.vat)} | Tổng: ${formatVnd(vatResult.total)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* clipboard unavailable */ }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 panel p-5 flex flex-col justify-between gap-5">
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium capitalize text-slate-500">
                  {new Date().toLocaleDateString('vi-VN', { dateStyle: 'full', timeZone: 'Asia/Ho_Chi_Minh' })}
                </div>
                <h1 className="title mt-0.5">Xin chào, {user.fullName}</h1>
              </div>
              <span className="rounded bg-[#EDF2F7] px-2.5 py-1 text-xs font-medium text-[#1E3A5F]">
                {user.role === 'ADMIN' ? 'Quản trị viên' : 'Kế toán viên'}
              </span>
            </div>

            <div className="relative">
              <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#1E3A5F]" />
              <input
                type="text"
                value={spotlight}
                onChange={e => setSpotlight(e.target.value)}
                placeholder="Gõ để lọc sáng công cụ ngay bên dưới (VAT, MST, hợp đồng, PDF, ngân hàng)…"
                className="w-full rounded-md border border-slate-300 bg-[#F4F5F7] py-2.5 pr-20 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
              />
              {spotlight && (
                <button
                  type="button"
                  onClick={() => setSpotlight('')}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-[#1E3A5F] hover:underline"
                >
                  Xóa lọc
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Công cụ đã ghim</span>
              <span className="text-xs text-slate-500">{pinnedTools.length} mục ưu tiên</span>
            </div>
            {pinnedTools.length === 0 ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-dashed border-slate-300 bg-[#F4F5F7] p-4">
                <span className="text-xs text-slate-500">Chưa ghim công cụ nào. Bấm biểu tượng ghim ở bảng Tổng quan bên dưới.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {pinnedTools.map(t => {
                  const Icon = t.icon;
                  const desk = DESKS.find(d => d.id === t.deskId);
                  const isLive = t.status === 'live';
                  return (
                    <div
                      key={t.id}
                      onClick={() => openTool(t)}
                      className={
                        'group cursor-pointer rounded-md border p-3 transition-all flex items-center justify-between gap-2.5 ' +
                        (isLive
                          ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white hover:bg-[#152943]'
                          : 'border-slate-200 bg-[#F4F5F7]/80 text-slate-900 hover:border-[#1E3A5F]/40 hover:bg-white')
                      }
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={'grid size-7 shrink-0 place-items-center rounded ' + (isLive ? 'bg-white/15 text-white' : 'border border-slate-200 bg-white text-[#1E3A5F]')}>
                          <Icon size={14} />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold">{t.name}</div>
                          <div className={'truncate text-xs ' + (isLive ? 'text-white/75' : 'text-slate-500')}>
                            {desk?.shortName} · {t.statusLabel}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => togglePin(t.id, e)}
                        title="Bỏ ghim"
                        className={'shrink-0 rounded p-1 transition-colors ' + (isLive ? 'text-white/70 hover:bg-white/10 hover:text-white' : 'text-slate-400 hover:text-[#B45309]')}
                      >
                        <PinOff size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 panel overflow-hidden flex flex-col">
          <div className="flex items-center justify-between gap-2 bg-[#1E3A5F] px-4 py-2.5 text-white">
            <div className="inline-flex items-center gap-1 rounded bg-black/20 p-0.5">
              <button
                type="button"
                onClick={() => setFocalTab('vat')}
                className={'rounded px-2.5 py-1 text-xs font-medium transition-colors ' + (focalTab === 'vat' ? 'bg-white text-[#1E3A5F]' : 'text-white/80 hover:text-white')}
              >
                Tính VAT nhanh
              </button>
              <button
                type="button"
                onClick={() => setFocalTab('recent')}
                className={'rounded px-2.5 py-1 text-xs font-medium transition-colors ' + (focalTab === 'recent' ? 'bg-white text-[#1E3A5F]' : 'text-white/80 hover:text-white')}
              >
                Mở gần đây ({recentPaths.length})
              </button>
            </div>
            <span className="text-xs font-medium text-white/75">Chuẩn hóa đơn</span>
          </div>

          {focalTab === 'vat' ? (
            <div className="flex flex-1 flex-col justify-between gap-3 p-4">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded border border-slate-200 bg-[#F4F5F7] p-0.5">
                    <button
                      type="button"
                      onClick={() => setVatMode('reverse')}
                      className={'rounded px-2.5 py-1 text-xs font-medium ' + (vatMode === 'reverse' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
                    >
                      Tách VAT (HĐ)
                    </button>
                    <button
                      type="button"
                      onClick={() => setVatMode('forward')}
                      className={'rounded px-2.5 py-1 text-xs font-medium ' + (vatMode === 'forward' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
                    >
                      Cộng VAT
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    {[0, 5, 8, 10].map(r => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setSelectedRate(r)}
                        className={'rounded border px-2 py-1 text-xs font-semibold transition-colors ' +
                          (rate === r ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white' : 'border-slate-200 bg-[#F4F5F7] text-slate-700 hover:border-[#1E3A5F]/40')}
                      >
                        {r}%
                      </button>
                    ))}
                  </div>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    value={vatAmount}
                    onChange={e => setVatAmount(Number(e.target.value) || 0)}
                    aria-label="Số tiền tính VAT"
                    className="w-full rounded-md border border-slate-300 bg-[#F4F5F7] py-2 pr-12 pl-3 text-base font-semibold text-slate-900 focus:border-[#1E3A5F] focus:bg-white focus:outline-none"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-500">VNĐ</span>
                </div>
              </div>

              <div className="space-y-1.5 rounded-md border border-slate-200 bg-[#F4F5F7] p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Tiền trước thuế</span>
                  <span className="font-medium text-slate-900">{formatVnd(vatResult.preTax)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Thuế VAT ({rate}%)</span>
                  <span className="font-medium text-slate-900">{formatVnd(vatResult.vat)}</span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 pt-1.5">
                  <span className="font-semibold text-slate-900">Tổng thanh toán</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#1E3A5F]">{formatVnd(vatResult.total)}</span>
                    <button
                      type="button"
                      onClick={copyVat}
                      title="Sao chép kết quả"
                      className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-[#1E3A5F] hover:text-[#1E3A5F]"
                    >
                      {copied ? <Check size={13} className="text-emerald-700" /> : <Copy size={13} />}
                    </button>
                  </div>
                </div>
                {vatResult.oneVndWarning && (
                  <div className="pt-0.5 text-xs font-medium text-[#B45309]">Lưu ý: Lệch 1 đồng làm tròn hóa đơn.</div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col justify-between p-4">
              {recentPaths.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">Các bàn nghiệp vụ vừa mở sẽ hiện tại đây.</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {recentPaths.map(path => {
                    const tool = navTools.find(t => t.path === path);
                    if (!tool) return null;
                    const Icon = tool.icon;
                    return (
                      <Link key={path} to={resume(path)} className="group flex items-center justify-between gap-2 py-2.5 text-left">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon size={15} className="shrink-0 text-[#1E3A5F]" />
                          <span className="truncate text-xs font-medium text-slate-800 group-hover:text-[#1E3A5F]">{tool.label}</span>
                        </div>
                        <ArrowUpRight size={14} className="shrink-0 text-slate-400 group-hover:text-[#1E3A5F]" />
                      </Link>
                    );
                  })}
                </div>
              )}
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-500">
                <span>Lưu tối đa 5 mục gần nhất</span>
                <Link to={resume('/tax')} className="font-medium text-[#1E3A5F] hover:underline">Mở bàn Thuế →</Link>
              </div>
            </div>
          )}
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold tracking-tight text-slate-900">Tổng quan công cụ</h2>
            <span className="text-xs text-slate-500">· Toàn bộ 5 bàn nghiệp vụ MVP</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              ['all', 'Tất cả'],
              ['live', 'Sẵn sàng'],
              ['pinned', 'Đã ghim'],
              ['tax-inv', 'Thuế & Hóa đơn'],
              ['doc-sign', 'Hồ sơ & Ký số'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setLens(id)}
                className={'rounded border px-2.5 py-1 text-xs font-medium transition-colors ' +
                  (lens === id ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-[#1E3A5F]/40')}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          {DESKS.map(d => {
            const Icon = d.icon;
            const list = available.filter(t => t.deskId === d.id);
            const isActiveDesk = d.status === 'partial';
            return (
              <div
                key={d.id}
                className={'panel overflow-hidden flex flex-col ' + (isActiveDesk ? 'border-[#1E3A5F]/35 ring-1 ring-[#1E3A5F]/10' : '')}
              >
                <button
                  type="button"
                  onClick={() => navigate(resume(d.path))}
                  className="group border-b border-slate-200 p-3.5 text-left transition-colors hover:bg-[#F4F5F7]/70"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className={'grid size-7 place-items-center rounded-md ' + (isActiveDesk ? 'bg-[#1E3A5F] text-white' : 'border border-slate-200 bg-[#F4F5F7] text-[#1E3A5F]')}>
                      <Icon size={14} />
                    </span>
                    <span className={'rounded px-2 py-0.5 text-xs font-medium ' + (isActiveDesk ? 'bg-[#EDF2F7] text-[#1E3A5F]' : 'border border-slate-200 bg-[#F4F5F7] text-slate-500')}>
                      {d.statusLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-sm font-semibold text-slate-900 group-hover:text-[#1E3A5F]">
                    <span className="truncate">{d.label}</span>
                    <ArrowUpRight size={14} className="shrink-0 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>
                </button>

                <div className="flex-1 space-y-1 p-2">
                  {list.map(t => {
                    const hit = matches(t);
                    const isPinned = pins.includes(t.id);
                    const isLive = t.status === 'live';
                    return (
                      <div
                        key={t.id}
                        onClick={() => openTool(t)}
                        className={
                          'group cursor-pointer rounded-md px-2.5 py-2 flex items-center justify-between gap-2 transition-all ' +
                          (!hit
                            ? 'opacity-20'
                            : isLive
                              ? 'bg-[#EDF2F7] text-[#1E3A5F] font-semibold hover:bg-[#1E3A5F] hover:text-white'
                              : 'text-slate-800 hover:bg-[#F4F5F7]')
                        }
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={'size-1.5 shrink-0 rounded-full ' + (isLive ? 'bg-[#1E3A5F] group-hover:bg-white' : 'bg-slate-300')} />
                          <span className="truncate text-xs">{t.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => togglePin(t.id, e)}
                          title={isPinned ? 'Bỏ ghim' : 'Ghim'}
                          className={'shrink-0 p-0.5 transition-opacity ' +
                            (isPinned ? 'opacity-100 ' : 'opacity-0 group-hover:opacity-100 ') +
                            (isLive ? 'text-[#1E3A5F] group-hover:text-white' : isPinned ? 'text-[#B45309]' : 'text-slate-400 hover:text-[#B45309]')}
                        >
                          {isPinned ? <PinOff size={12} /> : <Pin size={12} />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
