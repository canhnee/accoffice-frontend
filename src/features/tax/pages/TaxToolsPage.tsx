import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/httpClient';
import { useState } from 'react';
import { UnitPricePanel } from './UnitPricePanel';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Calculator, Check, Copy } from 'lucide-react';
import { WORKBENCH_TOOLS, unitPricePath } from '@/app/layouts/navigation';
import { calcForwardVat, calcReverseVat } from '@/engines/calc/vatCalculator';
import { formatVnd } from '@/shared/utils/format';

const presets = [1_000_000, 1_080_000, 10_000_000, 50_000_000];
const vatRates = [0, 5, 8, 10];

export function TaxToolsPage() {
  const [params] = useSearchParams();
  const unit = params.get('tool') === 'unit';
  const [amount, setAmount] = useState(1_080_000);
  const vat = useQuery({ queryKey: ['vat'], queryFn: () => apiFetch<number>('/settings/vat'), staleTime: 0 });
  const [selected, setRate] = useState<number>();
  const [copied, setCopied] = useState<'fwd' | 'rev' | null>(null);

  if (vat.isError) return <p className="error">Không tải được thuế suất. <button className="btn" onClick={() => vat.refetch()}>Thử lại</button></p>;
  if (vat.data === undefined || (!unit && vat.isFetching)) return <p role="status" className="text-sm text-slate-600">Đang tải thuế suất…</p>;

  const rate = selected ?? vat.data;
  const forward = calcForwardVat(amount, rate);
  const reverse = calcReverseVat(amount, rate);
  const upcoming = WORKBENCH_TOOLS.filter(t => t.deskId === 'tax' && t.status === 'planned');

  async function copy(kind: 'fwd' | 'rev') {
    const res = kind === 'fwd' ? forward : reverse;
    try {
      await navigator.clipboard.writeText(`Trước thuế: ${formatVnd(res.preTax)} | VAT ${rate}%: ${formatVnd(res.vat)} | Tổng: ${formatVnd(res.total)}`);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch { /* clipboard unavailable */ }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/" className="inline-flex items-center gap-1 font-medium text-[#1E3A5F] hover:underline">
          <ArrowLeft size={13} />Tổng quan
        </Link>
        <span>/</span>
        <span>Thuế, MST &amp; BHXH</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="title">{unit ? 'Tính đơn giá từ tổng tiền' : 'Tính VAT, Tra cứu MST & BHXH 2 cấp'}</h1>
          <p className="mt-1 text-sm text-slate-500">{unit ? 'Nhập tổng đã gồm VAT và số lượng để tách thuế và tính đơn giá.' : 'Công cụ tính thuế giá trị gia tăng xuôi/ngược theo chuẩn làm tròn hóa đơn'}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
          <Calculator size={14} className="text-[#1E3A5F]" />Thuế suất mặc định: {vat.data}%
        </span>
      </div>

      <nav aria-label="Công cụ thuế" className="flex gap-5 border-b border-slate-200 text-sm font-semibold">
        {[{ name: 'Tính VAT', path: '/tax', active: !unit }, { name: 'Tính đơn giá', path: unitPricePath, active: unit }].map(({ name, path, active }) => (
          <Link key={name} to={path} aria-current={active ? 'page' : undefined}
            className="border-b-2 border-transparent pb-2 text-slate-500 aria-[current=page]:border-[#1E3A5F] aria-[current=page]:text-[#1E3A5F]">
            {name}
          </Link>
        ))}
      </nav>

      {unit ? <UnitPricePanel defaultRate={vat.data} rates={vatRates} /> :
      <div className="panel space-y-5 p-5 sm:p-6">
        <div className="grid gap-5 md:grid-cols-[1fr_auto] md:items-end">
          <div className="space-y-2">
            <label className="field max-w-sm">
              <span>Số tiền (VND)</span>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value) || 0)}
                className="text-base font-semibold"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {presets.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setAmount(p)}
                  className={'rounded border px-2.5 py-1 text-xs font-medium transition-colors ' +
                    (amount === p ? 'border-[#1E3A5F] bg-[#EDF2F7] text-[#1E3A5F]' : 'border-slate-200 bg-[#F4F5F7] text-slate-600 hover:bg-slate-100')}
                >
                  {formatVnd(p)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Thuế suất (%)</span>
            <div className="inline-flex rounded-md border border-slate-200 bg-[#F4F5F7] p-1">
              {vatRates.map(r => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={rate === r}
                  onClick={() => setRate(r)}
                  className={'rounded px-3.5 py-1.5 text-sm font-medium transition-colors ' +
                    (rate === r ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:text-slate-900')}
                >
                  {r}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-[#F4F5F7]/70 p-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="font-semibold text-slate-900">Cộng VAT (Xuôi)</span>
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#EDF2F7] px-2 py-0.5 text-xs font-medium text-[#1E3A5F]">Chưa gồm thuế</span>
                <button type="button" onClick={() => copy('fwd')} title="Sao chép" className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-[#1E3A5F] hover:text-[#1E3A5F]">
                  {copied === 'fwd' ? <Check size={13} className="text-emerald-700" /> : <Copy size={13} />}
                </button>
              </div>
            </div>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600"><dt>Trước thuế</dt><dd className="font-semibold text-slate-900">{formatVnd(forward.preTax)}</dd></div>
              <div className="flex justify-between text-slate-600"><dt>VAT ({rate}%)</dt><dd className="font-semibold text-slate-900">{formatVnd(forward.vat)}</dd></div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-semibold text-slate-900"><dt>Tổng cộng</dt><dd className="text-[#1E3A5F]">{formatVnd(forward.total)}</dd></div>
            </dl>
          </div>

          <div className="rounded-lg border border-slate-200 bg-[#F4F5F7]/70 p-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="font-semibold text-slate-900">Tách VAT (Chuẩn hóa đơn)</span>
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#EDF2F7] px-2 py-0.5 text-xs font-medium text-[#1E3A5F]">Đã gồm thuế</span>
                <button type="button" onClick={() => copy('rev')} title="Sao chép" className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:border-[#1E3A5F] hover:text-[#1E3A5F]">
                  {copied === 'rev' ? <Check size={13} className="text-emerald-700" /> : <Copy size={13} />}
                </button>
              </div>
            </div>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600"><dt>Trước thuế</dt><dd className="font-semibold text-slate-900">{formatVnd(reverse.preTax)}</dd></div>
              <div className="flex justify-between text-slate-600"><dt>VAT ({rate}%)</dt><dd className="font-semibold text-slate-900">{formatVnd(reverse.vat)}</dd></div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-semibold text-slate-900"><dt>Tổng cộng</dt><dd className="text-[#1E3A5F]">{formatVnd(reverse.total)}</dd></div>
            </dl>
            {reverse.oneVndWarning && (
              <div className="mt-3 flex items-center gap-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-[#B45309]">
                <AlertTriangle size={14} className="shrink-0" />
                <span>Lưu ý: Lệch 1 đồng làm tròn hóa đơn.</span>
              </div>
            )}
          </div>
        </div>
      </div>}

      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Các nghiệp vụ tiếp theo trong bàn Thuế</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {upcoming.map(t => {
            const Icon = t.icon;
            return (
              <div key={t.id} className="panel p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Icon size={15} className="text-[#1E3A5F]" />{t.name}
                  </span>
                  <span className="rounded border border-slate-200 bg-[#F4F5F7] px-2 py-0.5 text-xs font-medium text-slate-500">{t.statusLabel}</span>
                </div>
                <p className="text-xs text-slate-500">{t.desc}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
