import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, Eye, FileText, Folder, Pencil, Trash2 } from 'lucide-react';
import { apiFetch, type Profile } from '@/shared/api/httpClient';
import { BankSelect } from './BankSelect';
import { previewType, readFile, sizeText, type Banks, type Item } from './library';

type FilePage = { items: Item[]; totalElements: number; totalPages: number; totalSize: number; branchCount: number };

function Preview({ file, close }: { file: Item; close: () => void }) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    let url = '';
    readFile(file, true).then(result => {
      url = result ?? '';
      if (disposed) URL.revokeObjectURL(url);
      else setSrc(url);
    }).catch(e => setError(e.message));
    return () => { disposed = true; URL.revokeObjectURL(url); };
  }, [file]);
  return <div className="space-y-3 rounded-lg border border-slate-200 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="break-all">{file.name}</strong><button className="btn" onClick={close}>Đóng xem trước</button>
    </div>
    {error ? <p role="alert" className="error">{error}</p> : !src ? <p>Đang mở…</p> :
      previewType(file) === 'application/pdf' ? <iframe src={src} title={file.name} className="h-[60vh] w-full" /> :
      <img className="mx-auto max-h-[60vh] max-w-full object-contain" alt={file.name} src={src} />}
  </div>;
}

export function Files({ mode, user, banks }: { mode: string; user: Profile; banks: Banks }) {
  const admin = user.role === 'ADMIN';
  const bank = mode === 'bank';
  const restricted = mode === 'internal';
  const cache = useQueryClient();
  const [term, setTerm] = useState('');
  const [debouncedTerm, setDebouncedTerm] = useState('');
  const [folder, setFolder] = useState('');
  const [fileType, setFileType] = useState('all');
  const [sort, setSort] = useState('newest');
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(0);
  const [moving, setMoving] = useState(false);
  const [target, setTarget] = useState('');
  const [editing, setEditing] = useState<Item>();
  const [preview, setPreview] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const trimmed = term.trim();
    if (!trimmed) {
      setDebouncedTerm('');
      return;
    }
    const id = setTimeout(() => setDebouncedTerm(trimmed), 1500);
    return () => clearTimeout(id);
  }, [term]);

  useEffect(() => {
    setPage(0);
  }, [mode, folder, fileType, sort, pageSize, debouncedTerm]);

  const section = restricted ? 'all' : (bank ? 'bieumau' : 'phanmem');

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['library-files', user.id, user.role, mode, folder, fileType, sort, pageSize, debouncedTerm, page],
    queryFn: () => {
      const qs = new URLSearchParams({
        section,
        internal: String(restricted),
        page: String(page),
        size: String(pageSize),
      });
      if (folder) qs.set('folder', folder);
      if (fileType !== 'all') qs.set('fileType', fileType);
      if (sort) qs.set('sort', sort);
      if (debouncedTerm) qs.set('q', debouncedTerm);
      return apiFetch<FilePage>('/files/search?' + qs.toString());
    },
    staleTime: 0,
  });

  const foldersQuery = useQuery({
    queryKey: ['library-folders', user.id, user.role, mode],
    queryFn: () => {
      const qs = new URLSearchParams({ section, internal: String(restricted) });
      return apiFetch<string[]>('/files/folders?' + qs.toString());
    },
    enabled: !bank,
    staleTime: 0,
  });

  const shown = data?.items ?? [];
  const totalElements = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const totalSize = data?.totalSize ?? 0;
  const branchSize = data?.branchCount ?? 0;
  const location = (f: Item) => f.section === 'bieumau'
    ? f.prefixPath + ' · ' + (banks[f.prefixPath] ?? 'Ngân hàng') : f.prefixPath || 'Thư mục gốc';
  const visible = shown.find(f => f.id === preview);

  async function action(fn: () => Promise<unknown>, refresh = true) {
    setBusy(true); setError('');
    try {
      await fn();
      if (refresh) {
        setMoving(false); setEditing(undefined); setPreview(undefined); setFolder('');
        await Promise.all([
          cache.invalidateQueries({ queryKey: ['library-files'] }),
          cache.invalidateQueries({ queryKey: ['library-folders'] }),
        ]);
      }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="panel min-w-0 space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-end gap-3">
      <label className="field grow">Tìm kiếm
        <input
          type="search"
          placeholder={bank ? 'Tên, mã ngân hàng hoặc tên biểu mẫu' : 'Tên tệp hoặc thư mục'}
          value={term}
          onChange={e => setTerm(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') setDebouncedTerm(term.trim()); }}
        />
      </label>
      {bank ? <div className="w-full min-w-0 sm:w-64">
        <BankSelect filter banks={banks} code={folder} change={setFolder} />
      </div> : <label className="field w-full sm:w-52">Thư mục
        <select value={folder} onChange={e => { setFolder(e.target.value); setMoving(false); }}>
          <option value="">Tất cả</option>
          {(foldersQuery.data ?? []).map(f => <option value={f} key={f}>{f}</option>)}
        </select>
      </label>}
      <label className="field w-full sm:w-40">Loại tệp
        <select value={fileType} onChange={e => setFileType(e.target.value)}>
          <option value="all">Tất cả</option>
          <option value="pdf">PDF</option>
          <option value="doc">Word / Excel</option>
          <option value="image">Hình ảnh</option>
          <option value="archive">ZIP / RAR</option>
          <option value="other">Khác</option>
        </select>
      </label>
      <label className="field w-full sm:w-48">Sắp xếp
        <select value={sort} onChange={e => setSort(e.target.value)}>
          <option value="newest">Mới nhất</option>
          <option value="oldest">Cũ nhất</option>
          <option value="name_asc">Tên A → Z</option>
          <option value="name_desc">Tên Z → A</option>
          <option value="size_desc">Dung lượng lớn nhất</option>
          <option value="size_asc">Dung lượng nhỏ nhất</option>
          <option value="folder">Theo thư mục &amp; tên</option>
        </select>
      </label>
      {admin && <Link className="btn primary" to="/library?tool=upload">Tải tệp lên</Link>}
    </div>
    {isPending ? <p role="status">Đang tải danh sách…</p> : isError ?
      <button className="btn" onClick={() => refetch()}>Không tải được kho. Thử lại</button> : <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <span>{totalElements} tệp · {sizeText(totalSize)}</span>
        <button className="underline" onClick={() => refetch()}>Làm mới</button>
      </div>
      {admin && !bank && folder && branchSize > 0 && (moving ?
        <form className="flex flex-wrap items-end gap-3 rounded bg-slate-50 p-3" onSubmit={e => {
          e.preventDefault();
          if (confirm('Chuyển toàn bộ ' + branchSize + ' tệp từ ' + folder + ' sang ' + target + '?')) {
            void action(() => apiFetch('/files/folder', { method: 'PATCH', body: JSON.stringify({ from: folder, to: target, internal: restricted }) }));
          }
        }}>
          <label className="field grow">Đường dẫn thư mục mới<input required maxLength={300} value={target} onChange={e => setTarget(e.target.value)} /></label>
          <button className="btn primary" disabled={busy}>Chuyển {branchSize} tệp</button>
          <button className="btn" type="button" onClick={() => setMoving(false)}>Hủy</button>
        </form> :
        <button className="btn" onClick={() => { setEditing(undefined); setTarget(folder); setMoving(true); }}>Đổi tên hoặc chuyển thư mục</button>)}
      {editing && <form className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-2" onSubmit={e => {
        e.preventDefault();
        void action(() => apiFetch('/files/' + editing.id, { method: 'PATCH', body: JSON.stringify({
          fileName: editing.name, prefixPath: editing.prefixPath, internal: editing.internal,
        }) }));
      }}>
        <label className="field">Tên tệp<input required maxLength={255} value={editing.name} onChange={e => setEditing({...editing, name: e.target.value})} /></label>
        {editing.section === 'bieumau' ? <BankSelect banks={banks} code={editing.prefixPath} change={prefixPath => setEditing({...editing, prefixPath})} /> :
          <label className="field">Chuyển đến thư mục<input value={editing.prefixPath} onChange={e => setEditing({...editing, prefixPath: e.target.value})} /></label>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.internal} onChange={e => setEditing({...editing, internal: e.target.checked})} />Chỉ Admin được xem và tải</label>
        <div className="flex gap-2"><button className="btn primary" disabled={busy}>Lưu thay đổi</button>
          <button type="button" className="btn" onClick={() => setEditing(undefined)}>Hủy</button></div>
      </form>}
      {error && <p role="alert" className="error">{error}</p>}
      {visible && <Preview key={visible.id} file={visible} close={() => setPreview(undefined)} />}
      {!shown.length && <div className="rounded-lg border border-dashed border-slate-300 px-4 py-12 text-center text-sm text-slate-600">
        <Folder className="mx-auto mb-2" size={28} />
        {term || folder || fileType !== 'all' ? 'Không có tệp khớp bộ lọc.' : bank ? 'Chưa có biểu mẫu ngân hàng được tải lên.' : 'Kho này chưa có tệp.'}
      </div>}
      <ul className="divide-y divide-slate-200">
        {shown.map(f => <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
            <FileText className="mt-1 shrink-0 text-[#1E3A5F]" />
            <div className="min-w-0 space-y-1 break-words">
              <p className="font-semibold text-slate-900">{f.name}</p>
              <p className="text-sm text-slate-600">{location(f)}</p>
              <p className="text-xs text-slate-500">{sizeText(f.size)} · Tải lên {new Date(f.createdAt).toLocaleString('vi-VN')} · #{f.id}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {previewType(f) && <button className="btn" onClick={() => setPreview(f.id)}><Eye size={15} />Xem</button>}
            <button className="btn" disabled={busy} onClick={() => action(() => readFile(f, false), false)}><Download size={15} />Tải về</button>
            {admin && <>
              <button className="btn" aria-label={'Sửa ' + f.name} disabled={busy} onClick={() => { setMoving(false); setEditing(f); }}><Pencil size={15} /></button>
              <button className="btn" aria-label={'Xóa ' + f.name} disabled={busy} onClick={() => {
                if (confirm('Xóa tệp ' + f.name + ' (#' + f.id + ')?')) void action(() => apiFetch('/files/' + f.id, { method: 'DELETE' }));
              }}><Trash2 size={15} /></button>
            </>}
          </div>
        </li>)}
      </ul>
      {totalElements > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-3 text-sm">
          <span className="mr-auto text-slate-600">{totalElements} tệp</span>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <span>Hiển thị</span>
            <select
              className="rounded border border-slate-200 bg-white px-2 py-1 text-xs"
              aria-label="Số tệp mỗi trang"
              value={pageSize}
              onChange={e => setPageSize(Number(e.target.value))}
            >
              <option value={10}>10 / trang</option>
              <option value={20}>20 / trang</option>
              <option value={50}>50 / trang</option>
            </select>
          </label>
          <button type="button" className="btn" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Trước</button>
          <span>Trang {page + 1} / {Math.max(1, totalPages)}</span>
          <button type="button" className="btn" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>Sau</button>
        </div>
      )}
    </>}
  </section>;
}
