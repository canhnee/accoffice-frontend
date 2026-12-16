import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/httpClient';
import { useState } from 'react';
import { AlertTriangle, Calculator } from 'lucide-react';
import { calcForwardVat, calcReverseVat } from '@/engines/calc/vatCalculator';
import { formatVnd } from '@/shared/utils/format';

const presets = [1_000_000, 1_080_000, 10_000_000, 50_000_000];
const vatRates = [0, 5, 8, 10];

export function TaxToolsPage() {
  const [amount, setAmount] = useState(1_080_000);
  const vat = useQuery({ queryKey: ['vat'], queryFn: () => apiFetch<number>('/settings/vat'), staleTime: 0 });
  const [selected, setRate] = useState<number>();
  if (vat.isError) return <p className="error">Không tải được thuế suất. <button className="btn" onClick={() => vat.refetch()}>Thử lại</button></p>;
  if (vat.data === undefined || vat.isFetching) return <p role="status" className="text-sm text-slate-600">Đang tải thuế suất…</p>;
  const rate = selected ?? vat.data;
  const forward = calcForwardVat(amount, rate);
  const reverse = calcReverseVat(amount, rate);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="title">Tính VAT, Tra cứu MST &amp; BHXH 2 cấp</h1>
          <p className="mt-1 text-sm text-slate-500">Công cụ tính thuế giá trị gia tăng xuôi/ngược theo chuẩn làm tròn hóa đơn</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
          <Calculator size={14} className="text-[#216eb7]" />Thuế suất mặc định: {vat.data}%
        </span>
      </div>

      <div className="panel space-y-5 p-6">
        <div className="grid gap-5 md:grid-cols-[1fr_auto] md:items-end">
          <div className="space-y-2">
            <label className="field max-w-sm">
              <span>Số tiền (VND)</span>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value) || 0)}
                className="font-mono text-base font-semibold"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {presets.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setAmount(p)}
                  className={'rounded-md border px-2.5 py-1 font-mono text-xs font-medium transition-colors ' +
                    (amount === p ? 'border-[#216eb7] bg-[#216eb7]/10 text-[#164e85]' : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100')}
                >
                  {formatVnd(p)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Thuế suất (%)</span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              {vatRates.map(r => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={rate === r}
                  onClick={() => setRate(r)}
                  className={'rounded-md px-3.5 py-1.5 text-sm font-semibold transition-all ' +
                    (rate === r ? 'bg-white text-[#164e85] shadow-xs ring-1 ring-slate-200' : 'text-slate-600 hover:text-slate-900')}
                >
                  {r}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
              <span className="font-semibold text-slate-900">Cộng VAT (Xuôi)</span>
              <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-[#164e85]">Chưa gồm thuế</span>
            </div>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600"><dt>Trước thuế</dt><dd className="font-mono font-semibold text-slate-900">{formatVnd(forward.preTax)}</dd></div>
              <div className="flex justify-between text-slate-600"><dt>VAT ({rate}%)</dt><dd className="font-mono font-semibold text-slate-900">{formatVnd(forward.vat)}</dd></div>
              <div className="flex justify-between border-t border-slate-200/80 pt-2.5 text-base font-bold text-slate-900"><dt>Tổng cộng</dt><dd className="font-mono text-[#216eb7]">{formatVnd(forward.total)}</dd></div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
              <span className="font-semibold text-slate-900">Tách VAT (Chuẩn hóa đơn)</span>
              <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Đã gồm thuế</span>
            </div>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600"><dt>Trước thuế</dt><dd className="font-mono font-semibold text-slate-900">{formatVnd(reverse.preTax)}</dd></div>
              <div className="flex justify-between text-slate-600"><dt>VAT ({rate}%)</dt><dd className="font-mono font-semibold text-slate-900">{formatVnd(reverse.vat)}</dd></div>
              <div className="flex justify-between border-t border-slate-200/80 pt-2.5 text-base font-bold text-slate-900"><dt>Tổng cộng</dt><dd className="font-mono text-[#216eb7]">{formatVnd(reverse.total)}</dd></div>
            </dl>
            {reverse.oneVndWarning && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                <AlertTriangle size={14} className="shrink-0" />
                <span>Lưu ý: Lệch 1 đồng làm tròn hóa đơn.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
