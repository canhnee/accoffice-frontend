import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useOutletContext } from 'react-router-dom';
import { FolderPlus, UploadCloud } from 'lucide-react';
import { apiFetch, type Profile } from '@/shared/api/httpClient';
import { sizeText, upload, type Banks } from './library';
import { BankSelect } from './BankSelect';

export function Upload({ banks }: { banks: Banks }) {
  const cache = useQueryClient();
  const [bank, setBank] = useState(false);
  const [batch, setBatch] = useState(0);
  const [directory, setDirectory] = useState(false);
  const [path, setPath] = useState('');
  const [internal, setInternal] = useState(false);
  const user = useOutletContext<Profile>();
  const [creating, setCreating] = useState(false);
  const [newFolder, setNewFolder] = useState('');
  const folders = useQuery({
    queryKey: ['library-folders', user.id, user.role, 'destinations'],
    queryFn: () => apiFetch<string[]>('/files/folders?section=phanmem'),
    enabled: !bank,
    staleTime: 0,
  });
  const destination = creating ? [path, newFolder.trim()].filter(Boolean).join('/') : path;
  const duplicate = creating && folders.data?.includes(destination);
  const badName = creating && newFolder.trim().split('/').some(part =>
    !part || part.trim() !== part || part === '.' || part === '..' || part.includes('\\'));
  const stalePath = !bank && !!path && folders.data && !folders.data.includes(path);
  const invalid = bank ? !banks[path] : stalePath || badName || duplicate;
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
    if (!files.length || busy || invalid) return;
    const task = new AbortController();
    controller.current = task;
    setBusy(true); setError(''); setSent(0);
    let completed = 0;
    let bytes = 0;
    try {
      for (const file of files) {
        task.signal.throwIfAborted();
        setMessage('Đang tải ' + (completed + 1) + '/' + files.length + ' · ' + file.name);
        await upload(file, bank ? 'bieumau' : 'phanmem', destination, internal, task.signal, n => setSent(bytes + n));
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
      // A partial batch may already have created the destination. Retry only missing files.
      if (creating && completed > 0) {
        setPath(destination);
        setCreating(false);
        setNewFolder('');
      }
      controller.current = null;
      setBusy(false);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['library-files'] }),
        cache.invalidateQueries({ queryKey: ['library-folders'] }),
      ]);
    }
  }

  return <form className="panel mx-auto max-w-3xl space-y-5 p-5 sm:p-7" onSubmit={e => { e.preventDefault(); void submit(); }}>
    <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
      <label className="field">Kho đích<select value={bank ? 'bank' : 'files'} onChange={e => {
        setBank(e.target.value === 'bank'); setDirectory(false); setCreating(false); setNewFolder(''); setPath(''); reset();
      }}>
        <option value="files">Phần mềm và tài liệu</option><option value="bank">Biểu mẫu ngân hàng</option>
      </select></label>
      {bank ? <BankSelect banks={banks} code={path} change={setPath} /> :
        <div className="min-w-0 space-y-2">
          <label className="field">{creating ? 'Thư mục cha' : 'Thư mục đích'}
            <select value={path} onChange={e => setPath(e.target.value)}>
              <option value="">Thư mục gốc</option>
              {stalePath && <option disabled value={path}>{path} (không còn trong kho)</option>}
              {folders.data?.map(folder => <option key={folder} value={folder}>{folder}</option>)}
            </select>
          </label>
          {folders.isError && <button type="button" className="text-sm underline" onClick={() => folders.refetch()}>Tải lại danh sách thư mục</button>}
          {creating && <label className="field">Tên thư mục mới
            <input autoFocus required maxLength={Math.max(0, 300 - path.length - (path ? 1 : 0))}
              value={newFolder} onChange={e => setNewFolder(e.target.value)} placeholder="Ví dụ Driver/Token" />
          </label>}
          {badName && newFolder && <p role="alert" className="text-sm text-red-700">Kiểm tra tên và dùng dấu / giữa các cấp thư mục.</p>}
          {duplicate && <p role="alert" className="text-sm text-red-700">Thư mục đã có. Hãy chọn từ danh sách.</p>}
          <button type="button" className="inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-[#1E3A5F] hover:underline"
            onClick={() => { setCreating(!creating); setNewFolder(''); }}>
            <FolderPlus size={16} />{creating ? 'Dùng thư mục có sẵn' : 'Tạo thư mục mới'}
          </button>
        </div>}
      {creating && <p className="break-words rounded bg-slate-50 p-3 text-sm text-slate-600 sm:col-span-2">
        Thư mục <strong>{destination || 'mới'}</strong> sẽ xuất hiện khi tải tệp thành công.
      </p>}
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
      <button className="btn primary" disabled={!files.length || busy || invalid}>{busy ? 'Đang tải…' : 'Bắt đầu tải'}</button>
      {busy && <button type="button" className="btn" onClick={() => controller.current?.abort()}>Dừng tải</button>}
      <Link className="text-sm underline" to={internal ? '/library?tool=internal' : bank ? '/library?tool=bank' : '/library'}>Mở kho đích</Link>
    </div>
  </form>;
}
