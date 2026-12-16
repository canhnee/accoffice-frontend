import { useQuery } from '@tanstack/react-query';
import { apiFetch, type Profile } from '@/shared/api/httpClient';
import { useState } from 'react';
import { UnitPricePanel } from './UnitPricePanel';
import { Link, useSearchParams, useOutletContext } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Calculator, Check, Copy } from 'lucide-react';
import { DifferencePanel } from './DifferencePanel';
import { MstPanel } from './MstPanel';
import { BhxhPanel, ImportPanel } from './BhxhPanel';
import { workbenchFor } from '@/app/layouts/navigation';
import { calcForwardVat, calcReverseVat } from '@/engines/calc/vatCalculator';
import { MoneyInput } from '@/shared/components/MoneyInput';
import { formatVnd } from '@/shared/utils/format';

const presets = [1_000_000, 1_080_000, 10_000_000, 50_000_000];
const vatRates = [0, 5, 8, 10];

export function TaxToolsPage() {
  const [params] = useSearchParams();
  const user = useOutletContext<Profile>();
  const tools = workbenchFor(user).filter(t => t.deskId === 'tax');
  const key = params.get('tool') ?? 'vat';
  const current = tools.find(t => t.id === 'tax-' + key);
  const needsRate = ['vat', 'unit', 'cit'].includes(key);
  const [rawAmount, setRawAmount] = useState('1080000');
  const vat = useQuery({ queryKey: ['vat'], queryFn: () => apiFetch<number>('/settings/vat'), enabled: needsRate, staleTime: 0 });
  const [selected, setRate] = useState<number>();
  const [copied, setCopied] = useState<'fwd' | 'rev' | null>(null);

  if (!current) return <p className="error">Công cụ không khả dụng với tài khoản này. <Link to="/tax">Về Thuế</Link></p>;
  if (needsRate && vat.isError) return <p className="error">Không tải được thuế suất. <button className="btn" onClick={() => vat.refetch()}>Thử lại</button></p>;
  if (needsRate && (vat.data === undefined || (key === 'vat' && vat.isFetching))) return <p role="status" className="text-sm text-slate-600">Đang tải thuế suất…</p>;

  const amount = rawAmount === '' ? 0 : Number(rawAmount);
  const defaultRate = vat.data ?? 0;
  const rate = selected ?? defaultRate;
  const forward = calcForwardVat(amount, rate);
  const reverse = calcReverseVat(amount, rate);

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
          <h1 className="title">{current.name}</h1>
          <p className="mt-1 text-sm text-slate-500">{current.desc}</p>
        </div>
        {needsRate && <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
          <Calculator size={14} className="text-[#1E3A5F]" />Thuế suất mặc định: {vat.data}%
        </span>}
      </div>

      <nav aria-label="Công cụ thuế" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-slate-200 text-sm font-semibold">
        {tools.map(tool => (
          <Link key={tool.id} to={tool.path ?? '/tax'} aria-current={current === tool ? 'page' : undefined}
            className="border-b-2 border-transparent pb-2 text-slate-500 aria-[current=page]:border-[#1E3A5F] aria-[current=page]:text-[#1E3A5F]">
            {tool.id === 'tax-unit' ? 'Tính đơn giá' : tool.id === 'tax-vat' ? 'Tính VAT' : tool.name}
          </Link>
        ))}
      </nav>

      {key === 'mst' ? <MstPanel /> :
       key === 'bhxh' ? <BhxhPanel admin={user.role === 'ADMIN'} /> :
       key === 'csv' ? <ImportPanel /> :
       key === 'cit' ? <DifferencePanel defaultRate={defaultRate} /> :
       key === 'unit' ? <UnitPricePanel defaultRate={defaultRate} rates={vatRates} /> :
      <div className="panel space-y-5 p-5 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="w-full max-w-sm space-y-2">
            <div className="field">
              <label htmlFor="vat-amount-input">Số tiền (VND)</label>
              <MoneyInput
                id="vat-amount-input"
                value={rawAmount}
                onValueChange={setRawAmount}
                className="text-base"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presets.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setRawAmount(String(p))}
                  className={'rounded border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ' +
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
              <div className="flex justify-between text-slate-600"><dt>Trước thuế</dt><dd className="font-semibold tabular-nums text-slate-900">{formatVnd(forward.preTax)}</dd></div>
              <div className="flex justify-between text-slate-600"><dt>VAT ({rate}%)</dt><dd className="font-semibold tabular-nums text-slate-900">{formatVnd(forward.vat)}</dd></div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-semibold text-slate-900"><dt>Tổng cộng</dt><dd className="tabular-nums text-[#1E3A5F]">{formatVnd(forward.total)}</dd></div>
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
              <div className="flex justify-between text-slate-600"><dt>Trước thuế</dt><dd className="font-semibold tabular-nums text-slate-900">{formatVnd(reverse.preTax)}</dd></div>
              <div className="flex justify-between text-slate-600"><dt>VAT ({rate}%)</dt><dd className="font-semibold tabular-nums text-slate-900">{formatVnd(reverse.vat)}</dd></div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-semibold text-slate-900"><dt>Tổng cộng</dt><dd className="tabular-nums text-[#1E3A5F]">{formatVnd(reverse.total)}</dd></div>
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

    </div>
  );
}
