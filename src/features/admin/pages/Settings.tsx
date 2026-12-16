import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '@/shared/api/httpClient';
import { MoneyInput } from '@/shared/components/MoneyInput';

type Config = {
  vatRate: number;
  packages: { label: string; price: number }[];
  legalEntities: { name: string; taxCode: string; address: string }[];
};

export function Settings() {
  const client = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: ['settings'], queryFn: () => apiFetch<Config>('/admin/settings'), staleTime: 0,
  });
  const [draft, setDraft] = useState<Config>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const config = draft ?? data;
  if (isError) return <p className="error">Không tải được cấu hình. <button className="btn" onClick={() => refetch()}>Thử lại</button></p>;
  if (!config) return <p>Đang tải cấu hình…</p>;
  function edit(change: Partial<Config>) {
    if (!config) return;
    setDraft({ ...config, ...change });
    setSaved(false);
    setError('');
  }
  const { packages, legalEntities } = config;
  return <form onSubmit={async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const result = await apiFetch<Config>('/admin/settings', { method: 'PUT', body: JSON.stringify(config) });
      client.setQueryData(['settings'], result);
      client.invalidateQueries({ queryKey: ['vat'] });
      setDraft(undefined);
      setSaved(true);
      setError('');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }}>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="panel p-5">
        <label className="field max-w-xs">Thuế suất VAT mặc định
          <select value={config.vatRate} onChange={e => edit({ vatRate: Number(e.target.value) })}>
            {[0, 5, 8, 10].map(rate => <option key={rate} value={rate}>{rate}%</option>)}
          </select>
        </label>
      </div>
      <section className="panel space-y-4 p-5">
        <h2 className="font-semibold">Bảng giá gói dịch vụ</h2>
        {packages.map((pkg, i) => <div key={i} className="grid grid-cols-[1fr_auto] items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <label className="field col-span-2 sm:col-span-1">Tên gói
            <input required maxLength={120} value={pkg.label} onChange={e => edit({ packages: packages.map((p, n) => n === i ? { ...p, label: e.target.value } : p) })} />
          </label>
          <div className="field">
            <label htmlFor={`pkg-price-${i}`}>Giá (VND)</label>
            <MoneyInput
              id={`pkg-price-${i}`}
              required
              maxDigits={12}
              value={Number.isNaN(pkg.price) ? '' : String(pkg.price)}
              onValueChange={v => edit({ packages: packages.map((p, n) => n === i ? { ...p, price: v === '' ? Number.NaN : Number(v) } : p) })}
            />
          </div>
          <button className="btn" type="button" aria-label={'Xóa gói ' + (i + 1)} disabled={packages.length === 1}
            onClick={() => edit({ packages: packages.filter((_, n) => n !== i) })}><Trash2 size={16} /></button>
        </div>)}
        <button type="button" className="btn" onClick={() => edit({ packages: [...packages, { label: '', price: 0 }] })}>Thêm gói</button>
      </section>
      <section className="panel space-y-4 p-5">
        <h2 className="font-semibold">Pháp nhân bên A</h2>
        {legalEntities.map((entity, i) => <div key={i} className="grid items-end gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
          {(['name', 'taxCode', 'address'] as const).map((key, k) => <label key={key} className="field">
            {['Tên pháp nhân', 'Mã số thuế', 'Địa chỉ'][k]}
            <input required maxLength={[200, 30, 300][k]} value={entity[key]}
              onChange={e => edit({ legalEntities: legalEntities.map((p, n) => n === i ? { ...p, [key]: e.target.value } : p) })} />
          </label>)}
          <button className="btn" type="button" aria-label={'Xóa pháp nhân ' + (i + 1)}
            onClick={() => edit({ legalEntities: legalEntities.filter((_, n) => n !== i) })}><Trash2 size={16} /></button>
        </div>)}
        <button type="button" className="btn" onClick={() => edit({ legalEntities: [...legalEntities, { name: '', taxCode: '', address: '' }] })}>Thêm pháp nhân</button>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p role="status" className="text-sm text-emerald-800">Đã lưu cấu hình.</p>}
      <button className="btn primary" disabled={!draft}>Lưu cấu hình</button>
    </fieldset>
  </form>;
}
