import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiFetch } from '@/shared/api/httpClient';
import { foldVietnamese } from '@/shared/utils/format';
import { CopyButton } from './CopyButton';

type Province = { code: string; name: string; count: number };
type Commune = { code: string; name: string; agency: string; office: string };
type Preview = { previous: number; added: number; updated: number; removed: number; unchanged: number;
  sample: string[][]; revision: string };
const header = 'ma_tinh,ten_tinh,ma_xa,ten_xa,ma_cq,ten_cq';
const template = 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + header + '\r\n');

export function BhxhPanel({ admin }: { admin: boolean }) {
  const [province, setProvince] = useState('');
  const [filter, setFilter] = useState('');
  const [term, setTerm] = useState('');
  const [limit, setLimit] = useState(30);
  const provinces = useQuery({ queryKey: ['bhxh'], queryFn: () => apiFetch<Province[]>('/tax/bhxh/provinces') });
  const options = provinces.data?.filter(p => foldVietnamese(p.code + ' ' + p.name).includes(foldVietnamese(filter)));
  const selected = options?.find(p => p.code === province);
  const communes = useQuery({ queryKey: ['bhxh', province], enabled: !!selected,
    queryFn: () => apiFetch<Commune[]>('/tax/bhxh?province=' + encodeURIComponent(province)) });
  const matches = communes.data?.filter(c => foldVietnamese([c.code,c.name,c.agency,c.office].join(' ')).includes(foldVietnamese(term)));
  if (provinces.isPending) return <p role="status">Đang tải danh mục…</p>;
  if (provinces.isError) return <button className="btn" onClick={() => provinces.refetch()}>Không tải được tỉnh. Thử lại</button>;
  return <section className="panel space-y-4 p-5">
    {admin && <Link to="/tax?tool=csv" className="text-sm font-semibold underline">Nhập danh mục BHXH</Link>}
    {!provinces.data.length ? <p>Chưa có danh mục BHXH. Quản trị viên cần nhập tệp CSV hoặc TSV.</p> : <>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="field">Lọc tỉnh theo tên hoặc mã
          <input value={filter} onChange={e => { setFilter(e.target.value); setProvince(''); setTerm(''); }} />
        </label>
        <label className="field">Tỉnh / thành phố
          <select value={selected?.code ?? ''} onChange={e => { setProvince(e.target.value); setTerm(''); setLimit(30); }}>
            <option value="">{options?.length ? 'Chọn tỉnh / thành phố' : 'Không tìm thấy tỉnh'}</option>
            {options?.map(p => <option key={p.code} value={p.code}>{p.code} · {p.name} ({p.count})</option>)}
          </select>
        </label>
        <label className="field">Xã, phường hoặc cơ quan
          <input disabled={!selected} value={term} placeholder="Tên hoặc mã, có thể gõ không dấu" onChange={e => { setTerm(e.target.value); setLimit(30); }} />
        </label>
      </div>
      {selected && (communes.isError ? <button className="btn" onClick={() => communes.refetch()}>Lỗi tải địa bàn. Thử lại</button> :
        communes.isPending ? <p role="status">Đang tải địa bàn…</p> : <>
          <p className="text-sm text-slate-600">{matches?.length} kết quả tại {selected.name}</p>
          {matches?.slice(0,limit).map(c => <article key={province + '/' + c.code}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
            <div className="space-y-1">
              <h2 className="font-semibold">{c.name} · {c.code}</h2>
              <p className="text-sm">{c.agency} · {c.office}</p>
            </div>
            <CopyButton value={c.agency} label="Sao chép mã cơ quan" />
          </article>)}
          {(matches?.length ?? 0) > limit && <button className="btn" onClick={() => setLimit(limit + 30)}>Xem thêm</button>}
        </>)}
    </>}
  </section>;
}

export function ImportPanel() {
  const cache = useQueryClient();
  const [file, setFile] = useState<File>();
  const [confirmed, setConfirmed] = useState(false);
  const [replace, setReplace] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function reset() {
    setConfirmed(false);
    setPreview(undefined);
    setError('');
    setNotice('');
  }
  async function upload() {
    if (!file || busy || (preview && !confirmed)) return;
    const form = new FormData();
    form.append('file', file);
    form.append('replace', String(replace));
    if (preview) form.append('revision', preview.revision);
    setBusy(true);
    reset();
    try {
      const data = await apiFetch<Preview>('/admin/bhxh/import', { method: 'POST', body: form });
      if (!preview) setPreview(data);
      else {
        cache.removeQueries({ queryKey: ['bhxh'] });
        setNotice('Đã cập nhật danh mục. Hiện có ' + (data.previous + data.added - data.removed) + ' địa bàn.');
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Lỗi nhập tệp.'); }
    finally { setBusy(false); }
  }
  return <section className="panel space-y-4 p-5 text-sm">
    <p>CSV hoặc TSV UTF-8, tối đa 5 MB và 20.000 dòng dữ liệu. Giữ số 0 đầu mã. <a className="font-semibold underline" download="bhxh.csv" href={template}>Tải mẫu CSV</a></p>
    <p className="break-all font-mono text-xs">{header}</p>
    <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
      <label className="field">Tệp danh mục<input type="file" accept=".csv,.tsv" onChange={e => { reset(); setFile(e.target.files?.[0]); }} /></label>
      <label className="field">Cách cập nhật
        <select value={replace ? 'replace' : 'merge'} onChange={e => { reset(); setReplace(e.target.value === 'replace'); }}>
          <option value="merge">Bổ sung và sửa theo mã tỉnh, mã xã</option>
          <option value="replace">Thay thế toàn bộ</option>
        </select>
      </label>
    </fieldset>
    {replace && <p className="rounded bg-amber-50 p-3 text-amber-900">Các địa bàn vắng mặt trong tệp sẽ bị xóa khi xác nhận thay thế.</p>}
    {preview && <>
      <p className="font-semibold">Hiện có {preview.previous} · Thêm {preview.added} · Sửa {preview.updated} · Xóa {preview.removed} · Giữ nguyên trong tệp {preview.unchanged}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="pb-2 text-left">Xem trước tối đa 5 dòng đầu</caption>
          <thead><tr>{header.split(',').map(h => <th className="bg-slate-100 p-2" key={h}>{h}</th>)}</tr></thead>
          <tbody>{preview.sample.map(row => <tr key={row[0] + '/' + row[2]}>{row.map((v,i) => <td className="border-b p-2" key={i}>{v}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        Tôi đã kiểm tra tệp và đồng ý {replace ? 'thay thế toàn bộ danh mục' : 'cập nhật danh mục'}.
      </label>
    </>}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="text-emerald-800" role="status">{notice}</p>}
    <div className="flex flex-wrap items-center gap-4">
      <button className="btn primary" disabled={!file || busy || !!notice || (!!preview && !confirmed)} onClick={upload}>
        {busy ? 'Đang xử lý…' : preview ? (replace ? 'Xác nhận thay thế toàn bộ' : 'Xác nhận cập nhật') : 'Xem trước'}
      </button>
      {preview && <button className="btn" onClick={reset}>Hủy</button>}
      <Link className="underline" to="/tax?tool=bhxh">Tra cơ quan BHXH</Link>
    </div>
  </section>;
}
