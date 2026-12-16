import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/httpClient';
import { formatVnd } from '@/shared/utils/format';
import { difference, money } from '@/engines/calc/difference';

export function DifferencePanel({ defaultRate }: { defaultRate: number }) {
  const prices = useQuery({ queryKey: ['tax-packages'], queryFn: () => apiFetch<{label: string; price: number}[]>('/tax/packages') });
  const [gross, setGross] = useState('1080000');
  const [list, setList] = useState('864000');
  const [plan, setPlan] = useState('');
  const [override, setOverride] = useState<string>();
  const [vat, setVat] = useState(defaultRate);
  const [cit, setCit] = useState(20);
  const selected = prices.data?.find(p => p.label === plan);
  const price = selected ? String(selected.price) : list;
  const margin = money(gross) - money(price);
  const extra = override ?? (Number.isFinite(margin) ? String(Math.max(0, margin)) : '');
  const r = difference(money(gross), money(price), money(extra), vat, cit);

  return <section className="panel space-y-5 p-5">
    <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
      Tính thử, chờ kế toán xác nhận. Giả định giá đã gồm VAT. Tiền xuất chênh mặc định là phần giá thu vượt giá niêm yết.
      TNDN ước tính bằng phần xuất chênh đã tách VAT nhân tỷ lệ bạn chọn. Tổng thu giả định thu thêm khoản TNDN này.
    </p>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className="field">Gói dịch vụ
        <select value={selected?.label ?? ''} onChange={e => {
          const price = prices.data?.find(p => p.label === e.target.value);
          setPlan(e.target.value);
          if (price) setList(String(price.price));
          else if (selected) setList(String(selected.price));
        }}>
          <option value="">Nhập tay</option>
          {prices.data?.map(p => <option key={p.label} value={p.label}>{p.label} · {formatVnd(p.price)}</option>)}
        </select>
      </label>
      <label className="field">Giá niêm yết (đ)
        <input inputMode="numeric" value={price} onChange={e => { setPlan(''); setList(e.target.value); }} />
      </label>
      <label className="field">Giá thu khách (đ)<input inputMode="numeric" value={gross} onChange={e => setGross(e.target.value)} /></label>
      <div>
        <label className="field">Tiền xuất chênh (đ)<input inputMode="numeric" value={extra} onChange={e => setOverride(e.target.value)} /></label>
        {override !== undefined && <button className="text-sm underline" onClick={() => setOverride(undefined)}>Dùng lại chênh lệch tự động</button>}
      </div>
      <label className="field">VAT (%)<select value={vat} onChange={e => setVat(Number(e.target.value))}>
        {[0,5,8,10].map(x => <option key={x}>{x}</option>)}
      </select></label>
      <label className="field">TNDN giả định (%)<select value={cit} onChange={e => setCit(Number(e.target.value))}>
        {[10,13,18,20].map(x => <option key={x}>{x}</option>)}
      </select></label>
    </div>
    {prices.isError && <p role="alert">Chưa tải được bảng giá. Bạn có thể nhập tay hoặc <button className="underline" onClick={() => prices.refetch()}>thử lại</button>.</p>}
    {!r ? <p role="alert" className="error">Nhập số tiền nguyên không âm, tối đa 12 chữ số.</p> :
      <dl className="grid gap-x-8 gap-y-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
        {Object.entries({ 'Giá thu chưa VAT': r.net, 'VAT đầu ra': r.vatAmount, 'Chênh giá gồm VAT': r.margin,
          'Xuất chênh chưa VAT': r.base, 'TNDN ước tính': r.incomeTax, 'Tổng thuế': r.taxes, 'Tổng thu dự kiến': r.collection
        }).map(([label, amount]) => <div key={label} className="flex flex-wrap justify-between gap-1 border-b border-slate-200 py-2 text-sm">
          <dt>{label}</dt><dd className="font-semibold tabular-nums text-[#1E3A5F]">{formatVnd(amount)}</dd>
        </div>)}
      </dl>}
  </section>;
}
