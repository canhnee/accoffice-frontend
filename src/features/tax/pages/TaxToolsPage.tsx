import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/httpClient';
import { useState } from 'react';
import { calcForwardVat, calcReverseVat } from '@/engines/calc/vatCalculator';
import { formatVnd } from '@/shared/utils/format';

export function TaxToolsPage() {
  const [amount, setAmount] = useState(1_080_000);
  const vat = useQuery({ queryKey: ['vat'], queryFn: () => apiFetch<number>('/settings/vat'), staleTime: 0 });
  const [selected, setRate] = useState<number>();
  if (vat.isError) return <p className="error">Không tải được thuế suất. <button className="btn" onClick={() => vat.refetch()}>Thử lại</button></p>;
  if (vat.data === undefined || vat.isFetching) return <p>Đang tải thuế suất…</p>;
  const rate = selected ?? vat.data;
  const forward = calcForwardVat(amount, rate);
  const reverse = calcReverseVat(amount, rate);

  return (
    <div className="space-y-4 rounded-md border border-slate-200 bg-white p-6">
      <h1 className="text-lg font-bold text-slate-900">Tính VAT, Tra cứu MST &amp; BHXH 2 cấp</h1>
      <div className="flex flex-wrap gap-4">
        <label className="text-xs font-medium text-slate-700">
          Số tiền (VND)
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value) || 0)}
            className="mt-1 block w-48 rounded border border-slate-300 px-3 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs font-medium text-slate-700">
          Thuế suất (%)
          <select
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="mt-1 block rounded border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value={8}>8%</option>
            <option value={10}>10%</option>
            <option value={5}>5%</option>
            <option value={0}>0%</option>
          </select>
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="font-semibold text-slate-900">Cộng VAT</div>
          <div className="mt-2 space-y-1 text-slate-600">
            <div>Trước thuế: <strong>{formatVnd(forward.preTax)}</strong></div>
            <div>VAT ({rate}%): <strong>{formatVnd(forward.vat)}</strong></div>
            <div>Tổng cộng: <strong>{formatVnd(forward.total)}</strong></div>
          </div>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="font-semibold text-slate-900">Tách VAT (Chuẩn hóa đơn)</div>
          <div className="mt-2 space-y-1 text-slate-600">
            <div>Trước thuế: <strong>{formatVnd(reverse.preTax)}</strong></div>
            <div>VAT ({rate}%): <strong>{formatVnd(reverse.vat)}</strong></div>
            <div>Tổng cộng: <strong>{formatVnd(reverse.total)}</strong></div>
            {reverse.oneVndWarning && <div className="text-xs text-amber-700">Lưu ý: Lệch 1 đồng làm tròn hóa đơn.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
