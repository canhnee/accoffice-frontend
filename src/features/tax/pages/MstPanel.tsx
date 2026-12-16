import { CopyButton } from './CopyButton';
import { useState } from 'react';
import { apiFetch } from '@/shared/api/httpClient';

type Business = { mst: string; name: string; address: string; status: string; shortName: string;
  internationalName: string; disclaimer: string };

export function MstPanel() {
  const [personal, setPersonal] = useState(false);
  const [input, setInput] = useState('');
  const [data, setData] = useState<Business>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mst = input.trim();
  const valid = (personal ? /^([0-9]{10}|[0-9]{12})$/ : /^[0-9]{10}(-[0-9]{3})?$/).test(mst);
  function reset(value: string) {
    setInput(value);
    setError('');
    setData(undefined);
  }
  async function search() {
    if (!valid || busy || personal) return;
    setBusy(true);
    reset(input);
    try { setData(await apiFetch<Business>('/tax/mst/' + mst)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không kết nối được máy chủ.'); }
    finally { setBusy(false); }
  }
  const fields = data && { 'Mã số thuế': data.mst, 'Tên': data.name, 'Tên viết tắt': data.shortName,
    'Tên quốc tế': data.internationalName, 'Địa chỉ': data.address, 'Trạng thái': data.status };
  return <section className="panel space-y-4 p-5">
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void search(); }}>
      <label className="field">Đối tượng
        <select disabled={busy} value={personal ? 'person' : 'company'} onChange={e => { setPersonal(e.target.value === 'person'); reset(''); }}>
          <option value="company">Doanh nghiệp</option><option value="person">Cá nhân</option>
        </select>
      </label>
      <label className="field min-w-0 flex-1">Mã số thuế
        <input autoComplete="off" disabled={busy} value={input} onChange={e => reset(e.target.value)} placeholder={personal ? '10 hoặc 12 số' : '10 số hoặc 10 số-xxx'} />
      </label>
      {!personal && <button className="btn primary" disabled={!valid || busy}>{busy ? 'Đang tra…' : 'Tra cứu'}</button>}
    </form>
    {input && !valid && <p role="alert" className="error">{personal ? 'Nhập 10 hoặc 12 chữ số.' : 'Nhập 10 chữ số hoặc 10 chữ số kèm -xxx.'}</p>}
    {personal ? <div className="space-y-3 text-sm">
      <p>Mã cá nhân chỉ nằm trên trình duyệt. Sao chép mã, mở cổng Cục Thuế, dán vào ô tương ứng và tự nhập mã xác nhận.</p>
      {valid && <CopyButton key={mst} value={mst} label="Sao chép mã" />}
      <a className="block font-semibold underline" href="https://tracuunnt.gdt.gov.vn/tcnnt/mstcn.jsp" target="_blank" rel="noreferrer">Mở cổng tra cứu cá nhân ↗</a>
    </div> : <p className="text-sm text-slate-600">Mã doanh nghiệp được gửi đến VietQR khi bạn bấm Tra cứu. {data?.disclaimer || 'Dữ liệu có thể cập nhật chậm.'}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {fields && <>
      <dl className="rounded-lg bg-slate-50 p-4 text-sm">
        {Object.entries(fields).map(([k,v]) => <div key={k} className="grid gap-1 border-b border-slate-200 py-3 sm:grid-cols-[10rem_1fr]">
          <dt className="text-slate-600">{k}</dt><dd className="break-words font-medium">{v || 'Nguồn chưa cung cấp'}</dd>
        </div>)}
      </dl>
      <CopyButton value={Object.values(fields).filter(Boolean).join('\n')} label="Sao chép thông tin" />
    </>}
  </section>;
}
