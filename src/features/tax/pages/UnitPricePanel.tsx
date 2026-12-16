import { useState } from 'react';
import { Copy } from 'lucide-react';
import { calcUnitPrice } from '@/engines/calc/unitPriceCalculator';
import { MoneyInput } from '@/shared/components/MoneyInput';

function difference(delta: bigint) {
  return (delta > 0n ? '+' : '') + delta.toLocaleString('vi-VN') + ' đ';
}

export function UnitPricePanel({ defaultRate, rates }: { defaultRate: number; rates: number[] }) {
  const [total, setTotal] = useState('1080000');
  const [quantity, setQuantity] = useState('3');
  const [selected, setRate] = useState<number>();
  const [message, setMessage] = useState('');
  const rate = selected ?? defaultRate;
  const result = calcUnitPrice(total.trim(), quantity.trim(), rate);

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Đã sao chép ' + label.toLowerCase() + ' ' + value);
    } catch {
      setMessage('Trình duyệt chặn sao chép. Hãy chọn số cần sao chép trên màn hình.');
    }
  }

  return (
    <section className="panel space-y-5 p-5 sm:p-6">
      <div className="grid gap-4 md:grid-cols-[2fr_1fr_auto] md:items-end">
        <div className="field min-w-0">
          <label htmlFor="unit-total-input">Tổng đã gồm VAT (VND)</label>
          <MoneyInput
            id="unit-total-input"
            value={total}
            onValueChange={v => { setTotal(v); setMessage(''); }}
          />
        </div>
        <label className="field min-w-0">
          <span>Số lượng</span>
          <input inputMode="decimal" value={quantity} onChange={e => { setQuantity(e.target.value); setMessage(''); }} />
        </label>
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-sm font-medium">Thuế suất (%)</legend>
          <div className="inline-flex rounded-md border border-slate-200 bg-[#F4F5F7] p-1">
            {rates.map(r => (
              <button key={r} type="button" aria-pressed={rate === r} onClick={() => { setRate(r); setMessage(''); }}
                className="rounded px-3 py-1.5 text-sm font-medium text-slate-600 aria-pressed:bg-[#1E3A5F] aria-pressed:text-white">
                {r}%
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      {'error' in result ? <p role="alert" className="error">{result.error}</p> : (
        <>
          <dl className="grid gap-4 sm:grid-cols-2">
            {[
              { label: 'Đơn giá trước thuế', ...result.net },
              { label: 'Đơn giá đã gồm VAT', ...result.gross },
              { label: 'Tiền trước thuế', value: result.preTax.toLocaleString('vi-VN'), delta: 0n },
              { label: 'VAT (' + rate + '%)', value: result.vat.toLocaleString('vi-VN'), delta: 0n },
            ].map(({ label, value, delta }) => (
              <div key={label} className="min-w-0 rounded-lg border border-slate-200 bg-[#F4F5F7]/70 p-4">
                <dt className="text-sm text-slate-600">{label}</dt>
                <dd className="mt-1 flex items-center justify-between gap-2">
                  <span className="break-all text-lg font-semibold tabular-nums text-[#1E3A5F]">{value} đ</span>
                  <button type="button" aria-label={'Sao chép ' + label} onClick={() => copy(label, value)}
                    className="shrink-0 rounded border border-slate-200 bg-white p-2.5 hover:border-[#1E3A5F]">
                    <Copy size={16} />
                  </button>
                </dd>
                {delta !== 0n && <dd className="mt-2 text-sm text-amber-800">
                  Nhân lại với số lượng lệch {difference(delta)} do đơn giá làm tròn đến 4 chữ số thập phân.
                </dd>}
              </div>
            ))}
          </dl>
          {result.vatDelta !== 0n && <p className="text-sm text-amber-800">
            Tính lại VAT từ tiền trước thuế lệch {difference(result.vatDelta)} do làm tròn. VAT hiển thị bằng tổng trừ tiền trước thuế.
          </p>}
          <p role="status" className="text-sm text-slate-600">{message || 'Đơn giá làm tròn đến 4 chữ số thập phân. Nút sao chép chỉ lấy phần số.'}</p>
        </>
      )}
    </section>
  );
}
