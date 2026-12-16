import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { UploadCloud } from 'lucide-react';
import { sizeText, upload, type Banks } from './library';

export function BankSelect({ banks, code, change }: { banks: Banks; code: string; change: (code: string) => void }) {
  return <label className="field">Ngân hàng
    <select required value={code} onChange={e => change(e.target.value)}>
      <option value="">Chọn ngân hàng</option>
      {Object.entries(banks).map(([id, name]) => <option key={id} value={id}>{id} · {name}</option>)}
    </select>
  </label>;
}

export function Upload({ banks }: { banks: Banks }) {
  const cache = useQueryClient();
  const [bank, setBank] = useState(false);
  const [batch, setBatch] = useState(0);
  const [directory, setDirectory] = useState(false);
  const [path, setPath] = useState('');
  const [internal, setInternal] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const total = files.reduce((sum, f) => sum + f.size, 0);

  function reset() {
    setMessage(''); setError(''); setSent(0); setFiles([]);
  }

  async function submit() {
    if (!files.length || busy) return;
    const task = new AbortController();
    controller.current = task;
    setBusy(true); setError(''); setSent(0);
    let completed = 0;
    let bytes = 0;
    try {
      for (const file of files) {
        task.signal.throwIfAborted();
        setMessage('Đang tải ' + (completed + 1) + '/' + files.length + ' · ' + file.name);
        await upload(file, bank ? 'bieumau' : 'phanmem', path, internal, task.signal, n => setSent(bytes + n));
        bytes += file.size;
        setSent(bytes);
        completed++;
      }
      setMessage('Đã tải lên ' + completed + ' tệp.');
      setFiles([]);
      setBatch(n => n + 1);
    } catch (e) {
      setMessage('Đã hoàn tất ' + completed + '/' + files.length + ' tệp. Chỉ tải lại các tệp còn thiếu.');
      setError(task.signal.aborted ? 'Đã dừng tải lên.' : (e as Error).message);
      setFiles(files.slice(completed));
      setSent(0);
    } finally {
      controller.current = null;
      setBusy(false);
      await cache.invalidateQueries({ queryKey: ['library-files'] });
    }
  }

  return <form className="panel mx-auto max-w-3xl space-y-5 p-5 sm:p-7" onSubmit={e => { e.preventDefault(); void submit(); }}>
    <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
      <label className="field">Kho đích<select value={bank ? 'bank' : 'files'} onChange={e => {
        setBank(e.target.value === 'bank'); setDirectory(false); setPath(''); reset();
      }}>
        <option value="files">Phần mềm và tài liệu</option><option value="bank">Biểu mẫu ngân hàng</option>
      </select></label>
      {bank ? <BankSelect banks={banks} code={path} change={setPath} /> :
        <label className="field">Thư mục đích<input placeholder="Ví dụ Driver/Token" maxLength={300} value={path} onChange={e => setPath(e.target.value)} /></label>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={internal} onChange={e => setInternal(e.target.checked)} />Chỉ Admin được xem và tải</label>
      {!bank && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={directory} onChange={e => { setDirectory(e.target.checked); reset(); }} />Chọn cả thư mục</label>}
      <label className="flex min-w-0 flex-col items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-sm sm:col-span-2">
        <UploadCloud className="text-[#1E3A5F]" size={28} />
        {directory ? 'Chọn thư mục nguồn' : 'Chọn tệp từ máy'}
        <input key={String(bank) + directory + batch} type="file" multiple
          ref={el => { if (el) el.webkitdirectory = directory; }}
          className="w-full max-w-sm file:mr-2 file:rounded file:border file:bg-white file:px-3 file:py-2"
          onChange={e => { reset(); setFiles(Array.from(e.target.files ?? [])); }} />
        <span className="text-xs text-slate-500">Tối đa 5 GiB mỗi tệp. Tệp trùng tên được lưu riêng.</span>
      </label>
    </fieldset>
    {files.length > 0 && <p className="break-words text-sm">{files.length} tệp · {sizeText(total)} · {files[0].name}{files.length > 1 && '…'}</p>}
    {busy && <progress className="w-full" max={total} value={sent} aria-label="Tiến độ tải lên" />}
    {message && <p role="status" className="break-words text-sm">{message}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <button className="btn primary" disabled={!files.length || busy}>{busy ? 'Đang tải…' : 'Bắt đầu tải'}</button>
      {busy && <button type="button" className="btn" onClick={() => controller.current?.abort()}>Dừng tải</button>}
      <Link className="text-sm underline" to={internal ? '/library?tool=internal' : bank ? '/library?tool=bank' : '/library'}>Mở kho đích</Link>
    </div>
  </form>;
}
