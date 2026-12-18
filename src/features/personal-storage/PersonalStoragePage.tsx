import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArchiveRestore,
  Clock,
  Download,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  confirmPersonalCleanup,
  createPersonalFolder,
  downloadPersonalFile,
  fetchMyPublications,
  fetchPersonalFiles,
  fetchPersonalFolders,
  fetchPersonalTrash,
  fetchQuotaSummary,
  movePersonalToTrash,
  previewPersonalCleanup,
  purgePersonalTrashFile,
  restorePersonalTrash,
  submitPublication,
  updatePersonalFile,
  updatePersonalFolder,
  uploadPersonalFile,
  withdrawPublication,
  type CleanupPreviewResponse,
  type PersonalFile,
  type PersonalFolder,
} from './personalStorageApi';
import { sizeText, type Banks } from '@/features/library/pages/library';
import { apiFetch } from '@/shared/api/httpClient';
import { StorageDonut } from './StorageDonut';

type SectionTab = 'docs' | 'drafts' | 'generated' | 'temp' | 'trash' | 'publications';

function formatVnDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

export function PersonalStoragePage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<SectionTab>('docs');
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const searchTimer = useRef<number | null>(null);
  const [page, setPage] = useState(0);

  // Modals & action states
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [uploadRetention, setUploadRetention] = useState<'PERMANENT' | 'TEMPORARY'>('PERMANENT');
  const [uploadConflict, setUploadConflict] = useState<'RENAME' | 'FAIL'>('RENAME');
  const [uploadProgress, setUploadProgress] = useState<{ name: string; loaded: number; total: number } | null>(null);
  const uploadAbort = useRef<AbortController | null>(null);

  const [previewUrl, setPreviewUrl] = useState<{ url: string; name: string; mime: string } | null>(null);
  const [editingFile, setEditingFile] = useState<PersonalFile | null>(null);
  const [editName, setEditName] = useState('');
  const [editFolderId, setEditFolderId] = useState<string>('');

  const [editingFolder, setEditingFolder] = useState<PersonalFolder | null>(null);
  const [editFolderName, setEditFolderName] = useState('');
  const [editFolderParent, setEditFolderParent] = useState<string>('');

  const [cleanupPreview, setCleanupPreview] = useState<CleanupPreviewResponse | null>(null);
  const [cleanupResult, setCleanupResult] = useState<{ deletedCount: number; actualFreedBytes: number } | null>(null);

  const [pubFile, setPubFile] = useState<PersonalFile | null>(null);
  const [pubSection, setPubSection] = useState<'phanmem' | 'bieumau'>('phanmem');
  const [pubPrefix, setPubPrefix] = useState('');
  const [pubInternal, setPubInternal] = useState(false);
  const [pubReason, setPubReason] = useState('');

  const [restoreTarget, setRestoreTarget] = useState<{ id: number; type: 'FILE' | 'FOLDER'; name: string } | null>(null);
  const [restoreFolderId, setRestoreFolderId] = useState<string>('');

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const quota = useQuery({ queryKey: ['personal-quota'], queryFn: fetchQuotaSummary });
  const folders = useQuery({ queryKey: ['personal-folders'], queryFn: fetchPersonalFolders });
  const banks = useQuery({ queryKey: ['banks'], queryFn: () => apiFetch<Banks>('/files/banks') });

  const filesQuery = useQuery({
    queryKey: ['personal-files', tab, selectedFolderId, debouncedQ, page],
    queryFn: () => {
      if (tab === 'temp') return fetchPersonalFiles({ status: 'TEMPORARY', q: debouncedQ || undefined, page, size: 20 });
      if (tab === 'drafts') return fetchPersonalFiles({ status: 'READY', sourceModule: 'DOC_DRAFT', q: debouncedQ || undefined, page, size: 20 });
      if (tab === 'generated') return fetchPersonalFiles({ status: 'READY', sourceModule: 'GENERATED', q: debouncedQ || undefined, page, size: 20 });
      return fetchPersonalFiles({
        folderId: debouncedQ ? undefined : (selectedFolderId ?? 0),
        status: 'READY',
        q: debouncedQ || undefined,
        page,
        size: 20,
      });
    },
    enabled: tab !== 'trash' && tab !== 'publications',
  });

  const trashQuery = useQuery({
    queryKey: ['personal-trash', page],
    queryFn: () => fetchPersonalTrash(page),
    enabled: tab === 'trash',
  });

  const pubQuery = useQuery({
    queryKey: ['personal-publications'],
    queryFn: fetchMyPublications,
    enabled: tab === 'publications',
  });

  const displayFiles = filesQuery.data?.items ?? [];
  const pageData = tab === 'trash' ? trashQuery.data : filesQuery.data;
  const totalPages = pageData?.totalPages ?? 0;
  const totalElements = pageData?.totalElements ?? 0;

  useEffect(() => {
    if (pageData && page > 0 && page >= totalPages) setPage(Math.max(0, totalPages - 1));
  }, [pageData, page, totalPages]);

  const paginationControls = totalPages > 1 && (
    <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100 text-xs">
      <span className="mr-auto text-slate-500">{totalElements} {tab === 'trash' ? 'mục' : 'tệp'}</span>
      <button type="button" className="btn py-1 px-2.5 text-xs" disabled={page <= 0} onClick={() => setPage((p) => p - 1)}>
        Trước
      </button>
      <span className="text-slate-700 font-medium">Trang {page + 1} / {totalPages}</span>
      <button type="button" className="btn py-1 px-2.5 text-xs" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}>
        Sau
      </button>
    </div>
  );

  function refreshAll() {
    qc.invalidateQueries({ queryKey: ['personal-quota'] });
    qc.invalidateQueries({ queryKey: ['personal-folders'] });
    qc.invalidateQueries({ queryKey: ['personal-files'] });
    qc.invalidateQueries({ queryKey: ['personal-trash'] });
    qc.invalidateQueries({ queryKey: ['personal-publications'] });
  }

  function onSearchChange(val: string) {
    setSearchQ(val);
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      setPage(0);
      setDebouncedQ(val.trim());
    }, 450);
  }

  async function handleCreateFolder() {
    if (!newFolderName.trim()) return;
    setError('');
    setNotice('');
    try {
      await createPersonalFolder(selectedFolderId, newFolderName.trim());
      setNewFolderName('');
      setShowNewFolder(false);
      setNotice('Đã tạo thư mục mới.');
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tạo được thư mục.');
    }
  }

  async function handleUploadFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setNotice('');
    const ctrl = new AbortController();
    uploadAbort.current = ctrl;
    try {
      let ok = 0;
      for (const f of Array.from(fileList)) {
        setUploadProgress({ name: f.name, loaded: 0, total: f.size });
        await uploadPersonalFile({
          file: f,
          folderId: selectedFolderId,
          retention: uploadRetention,
          conflictPolicy: uploadConflict,
          signal: ctrl.signal,
          onProgress: (loaded) => setUploadProgress({ name: f.name, loaded, total: f.size }),
        });
        ok++;
      }
      setNotice(`Đã tải lên ${ok} tệp vào Tệp của tôi.`);
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Tải tệp thất bại.');
    } finally {
      setUploadProgress(null);
      uploadAbort.current = null;
    }
  }

  async function handlePreview(f: PersonalFile) {
    setError('');
    try {
      const url = await downloadPersonalFile(f, true);
      if (url) setPreviewUrl({ url, name: f.name, mime: f.mime });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không mở được bản xem trước.');
    }
  }

  async function handleSaveEditFile() {
    if (!editingFile) return;
    setError('');
    try {
      await updatePersonalFile(editingFile.id, {
        name: editName.trim(),
        folderId: editFolderId ? Number(editFolderId) : undefined,
        moveToRoot: editFolderId === '',
      });
      setEditingFile(null);
      setNotice('Đã cập nhật tệp.');
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không cập nhật được tệp.');
    }
  }

  async function handleSaveEditFolder() {
    if (!editingFolder) return;
    setError('');
    try {
      await updatePersonalFolder(editingFolder.id, {
        name: editFolderName.trim(),
        parentId: editFolderParent ? Number(editFolderParent) : undefined,
        moveToRoot: editFolderParent === '',
      });
      setEditingFolder(null);
      setNotice('Đã cập nhật thư mục.');
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không cập nhật được thư mục.');
    }
  }

  async function handleKeepPermanent(f: PersonalFile) {
    setError('');
    try {
      await updatePersonalFile(f.id, { keepPermanent: true });
      setNotice(`Đã chuyển "${f.name}" sang lưu lâu dài.`);
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể chuyển sang lưu lâu dài.');
    }
  }

  async function handleMoveToTrash(payload: { fileIds?: number[]; folderIds?: number[] }) {
    setError('');
    try {
      await movePersonalToTrash(payload);
      setNotice('Đã chuyển vào Thùng rác (lưu 30 ngày).');
      if (payload.folderIds?.includes(selectedFolderId ?? -1)) setSelectedFolderId(null);
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không chuyển được vào thùng rác.');
    }
  }

  async function handleRestore(id: number, type: 'FILE' | 'FOLDER', targetFolderId?: number | null, toRoot = false) {
    setError('');
    try {
      await restorePersonalTrash(id, type, { targetFolderId: targetFolderId ?? undefined, toRoot, conflictPolicy: 'RENAME' });
      setRestoreTarget(null);
      setNotice('Đã khôi phục thành công.');
      refreshAll();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không khôi phục được.';
      if (msg.includes('chọn thư mục đích') || msg.includes('Thư mục cha')) {
        setRestoreTarget({ id, type, name: `#${id}` });
      } else {
        setError(msg);
      }
    }
  }

  async function handlePurgePermanent(id: number) {
    setError('');
    try {
      const res = await purgePersonalTrashFile(id);
      setNotice(`Đã xóa vĩnh viễn và giải phóng ${sizeText(res.freedBytes)}.`);
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không xóa vĩnh viễn được.');
    }
  }

  async function handleOpenCleanupPreview(scope: 'TEMPORARY' | 'TRASH') {
    setError('');
    setCleanupResult(null);
    try {
      const res = await previewPersonalCleanup(scope);
      setCleanupPreview(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được bản xem trước dọn dẹp.');
    }
  }

  async function handleConfirmCleanup() {
    if (!cleanupPreview) return;
    setError('');
    try {
      const res = await confirmPersonalCleanup(cleanupPreview.confirmationToken);
      setCleanupPreview(null);
      setCleanupResult({ deletedCount: res.deletedCount, actualFreedBytes: res.actualFreedBytes });
      setNotice(`Đã dọn ${res.deletedCount} tệp, giải phóng thực tế ${sizeText(res.actualFreedBytes)}.`);
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Xác nhận dọn dẹp thất bại.');
    }
  }

  async function handleSubmitPublication() {
    if (!pubFile) return;
    setError('');
    try {
      await submitPublication({
        fileId: pubFile.id,
        targetSection: pubSection,
        targetPrefix: pubPrefix,
        targetInternal: pubInternal,
        reason: pubReason,
      });
      setPubFile(null);
      setPubReason('');
      setNotice('Đã gửi đề xuất công bố bản sao ra kho chung.');
      refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không gửi được đề xuất công bố.');
    }
  }

  const qData = quota.data;
  const usedPct = qData && qData.quotaBytes > 0 ? Math.min(100, Math.round((qData.usedBytes / qData.quotaBytes) * 100)) : 0;
  const [cleanTemp, setCleanTemp] = useState(true);
  const [cleanTrash, setCleanTrash] = useState(false);
  const selectedCleanBytes = (qData ? (cleanTemp ? qData.breakdown.temp : 0) + (cleanTrash ? qData.breakdown.trash : 0) : 0);

  return (
    <div className="space-y-5">
      {/* Quota Summary Bar */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-[#1E3A5F]">
            <HardDrive size={18} />
            <span>Dung lượng kho cá nhân</span>
          </div>
          {qData ? (
            <span className="text-xs font-medium text-slate-600">
              Đã dùng <strong>{sizeText(qData.usedBytes)}</strong> / {sizeText(qData.quotaBytes)}
              {qData.reservedBytes > 0 && ` · Đang giữ chỗ ${sizeText(qData.reservedBytes)}`}
              {` · Còn lại `}
              <strong className="text-emerald-700">{sizeText(qData.remainingBytes)}</strong>
            </span>
          ) : quota.isError ? (
            <button type="button" className="btn text-xs" onClick={() => quota.refetch()}>Thử lại</button>
          ) : (
            <span className="text-xs text-slate-400">Đang tải dung lượng…</span>
          )}
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full transition-all ${usedPct >= 90 ? 'bg-rose-500' : 'bg-[#1E3A5F]'}`}
            style={{ width: `${usedPct}%` }}
          />
        </div>
        {qData && (
          <div className="space-y-3 pt-1">
            <StorageDonut
              centerValue={sizeText(qData.usedBytes)}
              centerSub={`${usedPct}% hạn mức`}
              totalForPct={qData.usedBytes}
              subtitle={`Còn trống ${sizeText(qData.remainingBytes)} / ${sizeText(qData.quotaBytes)}`}
              segments={[
                { key: 'docs', label: 'Tài liệu', bytes: qData.breakdown.docs, color: '#2563eb' },
                { key: 'drafts', label: 'Bản nháp DOC', bytes: qData.breakdown.drafts, color: '#7c3aed' },
                { key: 'generated', label: 'Tệp đã tạo', bytes: qData.breakdown.generated, color: '#0ea5e9' },
                {
                  key: 'temp',
                  label: 'Tệp tạm (7 ngày)',
                  bytes: qData.breakdown.temp,
                  color: '#f59e0b',
                  cleanable: true,
                  checked: cleanTemp,
                  onToggle: () => setCleanTemp((v) => !v),
                },
                {
                  key: 'trash',
                  label: 'Thùng rác (30 ngày)',
                  bytes: qData.breakdown.trash,
                  color: '#ef4444',
                  cleanable: true,
                  checked: cleanTrash,
                  onToggle: () => setCleanTrash((v) => !v),
                },
              ]}
            />
            {(qData.breakdown.temp > 0 || qData.breakdown.trash > 0) && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {cleanTemp && qData.breakdown.temp > 0 && (
                  <button
                    type="button"
                    className="btn primary text-xs"
                    onClick={() => handleOpenCleanupPreview('TEMPORARY')}
                  >
                    Dọn tệp tạm ({sizeText(qData.breakdown.temp)})
                  </button>
                )}
                {cleanTrash && qData.breakdown.trash > 0 && (
                  <button
                    type="button"
                    className="btn text-xs text-rose-700"
                    onClick={() => handleOpenCleanupPreview('TRASH')}
                  >
                    Dọn thùng rác ({sizeText(qData.breakdown.trash)})
                  </button>
                )}
                {selectedCleanBytes === 0 && (
                  <span className="text-[11px] text-slate-400">Tích chọn Tệp tạm hoặc Thùng rác để dọn nhanh</span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1">
          {[
            ['docs', 'Tài liệu của tôi'],
            ['drafts', 'Bản nháp'],
            ['generated', 'Tệp đã tạo'],
            ['temp', 'Tệp tạm'],
            ['trash', 'Thùng rác'],
            ['publications', 'Đề xuất công bố'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => { setTab(id as SectionTab); setPage(0); setNotice(''); setError(''); }}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === id ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:text-[#1E3A5F]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'docs' && (
            <>
              <button type="button" onClick={() => setShowNewFolder((v) => !v)} className="btn inline-flex items-center gap-1.5 text-xs">
                <FolderPlus size={14} /> Tạo thư mục
              </button>
              <label className="btn bg-[#1E3A5F] text-white hover:bg-[#162C49] inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <Upload size={14} /> Tải tệp lên
                <input type="file" multiple className="hidden" onChange={(e) => handleUploadFiles(e.target.files)} />
              </label>
            </>
          )}
          {tab === 'temp' && (
            <button type="button" onClick={() => handleOpenCleanupPreview('TEMPORARY')} className="btn text-xs inline-flex items-center gap-1.5">
              <Sparkles size={14} /> Dọn tệp tạm
            </button>
          )}
          {tab === 'trash' && (
            <button type="button" onClick={() => handleOpenCleanupPreview('TRASH')} className="btn text-xs inline-flex items-center gap-1.5 text-rose-700 border-rose-200">
              <Trash2 size={14} /> Làm trống thùng rác
            </button>
          )}
        </div>
      </div>

      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{notice}</div>}
      {error && <div role="alert" className="error text-xs flex items-center justify-between gap-2"><span>{error}</span><button type="button" className="underline" onClick={() => { setError(''); refreshAll(); }}>Thử lại</button></div>}
      {cleanupResult && (
        <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          Kết quả dọn dẹp: đã xóa {cleanupResult.deletedCount} tệp, dung lượng giải phóng thực tế {sizeText(cleanupResult.actualFreedBytes)}.
        </div>
      )}

      {/* Upload Options & Progress */}
      {tab === 'docs' && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <label className="inline-flex items-center gap-1.5">
            <span>Chế độ lưu:</span>
            <select className="input py-1 text-xs" value={uploadRetention} onChange={(e) => setUploadRetention(e.target.value as 'PERMANENT' | 'TEMPORARY')}>
              <option value="PERMANENT">Lâu dài</option>
              <option value="TEMPORARY">Tạm 7 ngày</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Khi trùng tên:</span>
            <select className="input py-1 text-xs" value={uploadConflict} onChange={(e) => setUploadConflict(e.target.value as 'RENAME' | 'FAIL')}>
              <option value="RENAME">Tự thêm hậu tố (1), (2)</option>
              <option value="FAIL">Báo lỗi để chọn tên khác</option>
            </select>
          </label>
          <input
            type="search"
            className="input py-1 text-xs min-w-[220px]"
            placeholder="Tìm trong Tệp của tôi…"
            value={searchQ}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
      )}

      {uploadProgress && (
        <div className="card p-3 flex items-center justify-between gap-3 text-xs">
          <span>Đang tải <strong>{uploadProgress.name}</strong> ({sizeText(uploadProgress.loaded)} / {sizeText(uploadProgress.total)})</span>
          <button type="button" className="btn text-xs" onClick={() => uploadAbort.current?.abort()}>Hủy tải</button>
        </div>
      )}

      {showNewFolder && (
        <div className="card p-3 flex flex-wrap items-center gap-2">
          <input
            className="input flex-1 min-w-[200px]"
            placeholder="Tên thư mục mới…"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
          />
          <button type="button" onClick={handleCreateFolder} className="btn bg-[#1E3A5F] text-white">Lưu thư mục</button>
          <button type="button" onClick={() => setShowNewFolder(false)} className="btn">Hủy</button>
        </div>
      )}

      {/* Main Content */}
      {tab === 'docs' && (
        <div className="grid gap-4 md:grid-cols-[240px_1fr]">
          {/* Folder Tree */}
          <div className="card p-3 space-y-2 h-fit">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Thư mục</div>
            <button
              type="button"
              onClick={() => { setSelectedFolderId(null); setPage(0); }}
              className={`w-full text-left rounded px-2.5 py-1.5 text-xs font-medium flex items-center gap-2 ${
                selectedFolderId === null ? 'bg-[#EDF2F7] text-[#1E3A5F]' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Folder size={14} /> Tài liệu của tôi (Gốc)
            </button>
            {folders.isLoading && <p className="text-xs text-slate-400">Đang tải thư mục…</p>}
            {(folders.data ?? []).map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => { setSelectedFolderId(f.id); setPage(0); }}
                  className={`flex-1 truncate text-left rounded px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5 ${
                    selectedFolderId === f.id ? 'bg-[#EDF2F7] text-[#1E3A5F]' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                  title={f.path}
                >
                  <Folder size={13} className="shrink-0" />
                  <span className="truncate">{f.path}</span>
                </button>
                <button
                  type="button"
                  className="p-1 text-slate-400 hover:text-slate-700 text-xs"
                  title="Sửa thư mục"
                  onClick={() => { setEditingFolder(f); setEditFolderName(f.name); setEditFolderParent(f.parentId ? String(f.parentId) : ''); }}
                >
                  Sửa
                </button>
                <button
                  type="button"
                  className="p-1 text-slate-400 hover:text-rose-600"
                  title="Đưa thư mục vào thùng rác"
                  onClick={() => handleMoveToTrash({ folderIds: [f.id] })}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>

          {/* File List */}
          <div className="card p-4 space-y-3">
            {filesQuery.isLoading ? (
              <p className="text-sm text-slate-500">Đang tải danh sách tệp…</p>
            ) : filesQuery.isError ? (
              <div className="text-sm text-rose-700 space-y-2">
                <p>Không tải được danh sách tệp.</p>
                <button type="button" className="btn" onClick={() => filesQuery.refetch()}>Thử lại</button>
              </div>
            ) : displayFiles.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 space-y-1">
                <p className="font-medium text-slate-700">Chưa có tệp nào trong mục này</p>
                <p className="text-xs">Hãy bấm &quot;Tải tệp lên&quot; hoặc lưu kết quả từ Phiếu &amp; Hợp đồng / Bộ công cụ PDF.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {displayFiles.map((f) => (
                  <div key={f.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-slate-800 truncate">{f.name}</div>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-2">
                        <span>{sizeText(f.size)}</span>
                        {f.folderPath && <span>· {f.folderPath}</span>}
                        {f.sourceModule && <span>· Nguồn: {f.sourceModule}</span>}
                        <span>· v{f.currentVersion}</span>
                        <span>· {formatVnDate(f.createdAt)}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" className="btn text-xs py-1 px-2" onClick={() => handlePreview(f)} title="Xem"><Eye size={13} /></button>
                      <button type="button" className="btn text-xs py-1 px-2" onClick={() => downloadPersonalFile(f, false)} title="Tải về"><Download size={13} /></button>
                      <button type="button" className="btn text-xs py-1 px-2" onClick={() => { setEditingFile(f); setEditName(f.name); setEditFolderId(f.folderId ? String(f.folderId) : ''); }}>Đổi tên / Chuyển</button>
                      <button type="button" className="btn text-xs py-1 px-2 inline-flex items-center gap-1" onClick={() => setPubFile(f)}><Send size={12} /> Công bố</button>
                      <button type="button" className="btn text-xs py-1 px-2 text-rose-700" onClick={() => handleMoveToTrash({ fileIds: [f.id] })}><Trash2 size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {paginationControls}
          </div>
        </div>
      )}

      {(tab === 'drafts' || tab === 'generated' || tab === 'temp') && (
        <div className="card p-4 space-y-3">
          {filesQuery.isLoading ? (
            <p className="text-sm text-slate-500">Đang tải dữ liệu…</p>
          ) : displayFiles.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Chưa có mục nào.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {displayFiles.map((f) => (
                <div key={f.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-slate-800 truncate">{f.name}</div>
                    <div className="text-xs text-slate-500 flex flex-wrap gap-2">
                      <span>{sizeText(f.size)}</span>
                      {f.sourceModule && <span>· {f.sourceModule}</span>}
                      {f.expiresAt && <span className="text-amber-700 inline-flex items-center gap-1"><Clock size={12} /> Hết hạn: {formatVnDate(f.expiresAt)}</span>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tab === 'drafts' && (
                      <Link to={`/documents?draftId=${f.id}`} className="btn text-xs py-1 px-2 bg-[#1E3A5F] text-white inline-flex items-center gap-1">
                        <FileText size={12} /> Mở tiếp bản nháp
                      </Link>
                    )}
                    {tab === 'temp' && (
                      <button type="button" className="btn text-xs py-1 px-2 inline-flex items-center gap-1 text-emerald-700" onClick={() => handleKeepPermanent(f)}>
                        <ShieldCheck size={13} /> Giữ lại lâu dài
                      </button>
                    )}
                    <button type="button" className="btn text-xs py-1 px-2" onClick={() => downloadPersonalFile(f, false)}><Download size={13} /></button>
                    <button type="button" className="btn text-xs py-1 px-2 text-rose-700" onClick={() => handleMoveToTrash({ fileIds: [f.id] })}><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {paginationControls}
        </div>
      )}

      {tab === 'trash' && (
        <div className="card p-4 space-y-4">
          {trashQuery.isLoading ? (
            <p className="text-sm text-slate-500">Đang tải thùng rác…</p>
          ) : (trashQuery.data?.folders.length ?? 0) === 0 && (trashQuery.data?.files.length ?? 0) === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Thùng rác đang trống.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {trashQuery.data?.folders.map((d) => (
                <div key={`tf-${d.id}`} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-sm text-slate-800 inline-flex items-center gap-1.5"><Folder size={14} /> {d.path}</div>
                    <div className="text-xs text-slate-500">Xóa lúc {formatVnDate(d.deletedAt)} · Hạn xóa hẳn: {formatVnDate(d.purgeAfter)}</div>
                  </div>
                  <button type="button" className="btn text-xs py-1 px-2 inline-flex items-center gap-1" onClick={() => handleRestore(d.id, 'FOLDER')}>
                    <ArchiveRestore size={13} /> Khôi phục cây thư mục
                  </button>
                </div>
              ))}
              {trashQuery.data?.files.map((f) => {
                const isPurging = f.status === 'PURGING';
                return (
                  <div key={`tr-${f.id}`} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-sm text-slate-800 inline-flex items-center gap-2">
                        <span>{f.name}</span>
                        {isPurging && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                            Đang xóa / Xóa lỗi
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {sizeText(f.size)} · Xóa lúc {formatVnDate(f.deletedAt)}
                        {!isPurging && ` · Hạn xóa hẳn: ${formatVnDate(f.purgeAfter)}`}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      {!isPurging && (
                        <button type="button" className="btn text-xs py-1 px-2 inline-flex items-center gap-1" onClick={() => handleRestore(f.id, 'FILE')}>
                          <ArchiveRestore size={13} /> Khôi phục
                        </button>
                      )}
                      <button type="button" className="btn text-xs py-1 px-2 text-rose-700" onClick={() => handlePurgePermanent(f.id)}>
                        {isPurging ? 'Thử lại xóa' : 'Xóa vĩnh viễn'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {paginationControls}
        </div>
      )}

      {tab === 'publications' && (
        <div className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1E3A5F]">Đề xuất công bố bản sao ra kho chung</h2>
            <button type="button" className="btn text-xs py-1 px-2" onClick={() => pubQuery.refetch()}><RefreshCw size={12} /></button>
          </div>
          {(pubQuery.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Chưa có đề xuất công bố nào.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pubQuery.data?.map((p) => (
                <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-sm text-slate-800">{p.sourceFileName} (v{p.sourceVersionNo} · {sizeText(p.sourceSize)})</div>
                    <div className="text-xs text-slate-500">
                      Đích: {p.targetSection}/{p.targetPrefix || 'gốc'} ({p.targetInternal ? 'Nội bộ Admin' : 'Dùng chung'}) · Trạng thái: <strong>{p.status}</strong>
                      {p.decisionReason && ` · Ghi chú duyệt: ${p.decisionReason}`}
                    </div>
                  </div>
                  {p.status === 'PENDING' && (
                    <button
                      type="button"
                      className="btn text-xs py-1 px-2 text-rose-700"
                      onClick={async () => { await withdrawPublication(p.id); setNotice('Đã rút đề xuất công bố.'); refreshAll(); }}
                    >
                      Rút đề xuất
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {paginationControls}
        </div>
      )}

      {/* Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-4xl rounded-lg bg-white p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <strong className="text-sm">{previewUrl.name}</strong>
              <button type="button" className="btn text-xs" onClick={() => { URL.revokeObjectURL(previewUrl.url); setPreviewUrl(null); }}>Đóng</button>
            </div>
            {previewUrl.mime.startsWith('image/') ? (
              <img src={previewUrl.url} alt={previewUrl.name} className="max-h-[70vh] mx-auto object-contain" />
            ) : (
              <iframe title={previewUrl.name} src={previewUrl.url} className="w-full h-[70vh] rounded border border-slate-200" />
            )}
          </div>
        </div>
      )}

      {/* Edit File Modal */}
      {editingFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-5 space-y-3 shadow-xl">
            <h3 className="font-semibold text-[#1E3A5F]">Đổi tên / Chuyển thư mục tệp</h3>
            <div>
              <label className="label">Tên tệp</label>
              <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div>
              <label className="label">Thư mục</label>
              <select className="input" value={editFolderId} onChange={(e) => setEditFolderId(e.target.value)}>
                <option value="">Thư mục gốc</option>
                {(folders.data ?? []).map((d) => <option key={d.id} value={String(d.id)}>{d.path}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setEditingFile(null)}>Hủy</button>
              <button type="button" className="btn bg-[#1E3A5F] text-white" onClick={handleSaveEditFile}>Lưu</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Folder Modal */}
      {editingFolder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-5 space-y-3 shadow-xl">
            <h3 className="font-semibold text-[#1E3A5F]">Sửa thư mục</h3>
            <div>
              <label className="label">Tên thư mục</label>
              <input className="input" value={editFolderName} onChange={(e) => setEditFolderName(e.target.value)} />
            </div>
            <div>
              <label className="label">Thư mục cha</label>
              <select className="input" value={editFolderParent} onChange={(e) => setEditFolderParent(e.target.value)}>
                <option value="">Thư mục gốc</option>
                {(folders.data ?? []).filter((d) => d.id !== editingFolder.id).map((d) => (
                  <option key={d.id} value={String(d.id)}>{d.path}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setEditingFolder(null)}>Hủy</button>
              <button type="button" className="btn bg-[#1E3A5F] text-white" onClick={handleSaveEditFolder}>Lưu</button>
            </div>
          </div>
        </div>
      )}

      {/* Cleanup Preview -> Confirm Modal */}
      {cleanupPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg bg-white p-5 space-y-3 shadow-xl">
            <div className="flex items-center gap-2 font-semibold text-rose-700">
              <AlertTriangle size={18} />
              <span>Xác nhận dọn dẹp vĩnh viễn ({cleanupPreview.items.length} tệp)</span>
            </div>
            <p className="text-xs text-slate-600">
              Dung lượng dự kiến giải phóng: <strong>{sizeText(cleanupPreview.estimatedFreedBytes)}</strong>. Nếu danh sách hoặc phiên bản thay đổi trước khi bấm xác nhận, hệ thống sẽ yêu cầu xem trước lại.
            </p>
            <div className="max-h-48 overflow-y-auto rounded border border-slate-200 divide-y divide-slate-100 text-xs">
              {cleanupPreview.items.length === 0 ? (
                <p className="p-3 text-slate-500">Không có tệp nào cần dọn.</p>
              ) : (
                cleanupPreview.items.map((it) => (
                  <div key={it.fileId} className="px-3 py-2 flex justify-between">
                    <span>{it.name} (v{it.version})</span>
                    <span>{sizeText(it.size)}</span>
                  </div>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setCleanupPreview(null)}>Hủy</button>
              {cleanupPreview.items.length > 0 && (
                <button type="button" className="btn bg-rose-600 text-white hover:bg-rose-700" onClick={handleConfirmCleanup}>
                  Xác nhận xóa vĩnh viễn
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Restore fallback modal when parent folder missing */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-5 space-y-3 shadow-xl">
            <h3 className="font-semibold text-[#1E3A5F]">Chọn thư mục đích để khôi phục</h3>
            <p className="text-xs text-slate-600">Thư mục cha ban đầu không còn tồn tại. Chọn vị trí mới cho {restoreTarget.name}.</p>
            <select className="input" value={restoreFolderId} onChange={(e) => setRestoreFolderId(e.target.value)}>
              <option value="">Thư mục gốc</option>
              {(folders.data ?? []).map((d) => <option key={d.id} value={String(d.id)}>{d.path}</option>)}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setRestoreTarget(null)}>Hủy</button>
              <button
                type="button"
                className="btn bg-[#1E3A5F] text-white"
                onClick={() => handleRestore(restoreTarget.id, restoreTarget.type, restoreFolderId ? Number(restoreFolderId) : null, restoreFolderId === '')}
              >
                Khôi phục vào đây
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Propose Publication Modal */}
      {pubFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-5 space-y-3 shadow-xl">
            <h3 className="font-semibold text-[#1E3A5F]">Đề xuất công bố bản sao ra kho chung</h3>
            <p className="text-xs text-slate-600">
              Tệp: <strong>{pubFile.name}</strong> (v{pubFile.currentVersion}). Bản cá nhân vẫn giữ nguyên; Admin chỉ xem được đúng phiên bản gửi duyệt này.
            </p>
            <div>
              <label className="label">Kho đích</label>
              <select className="input" value={pubSection} onChange={(e) => setPubSection(e.target.value as 'phanmem' | 'bieumau')}>
                <option value="phanmem">Phần mềm và tài liệu</option>
                <option value="bieumau">Biểu mẫu ngân hàng</option>
              </select>
            </div>
            <div>
              <label className="label">{pubSection === 'bieumau' ? 'Mã ngân hàng' : 'Thư mục đích'}</label>
              {pubSection === 'bieumau' ? (
                <select className="input" value={pubPrefix} onChange={(e) => setPubPrefix(e.target.value)}>
                  <option value="">Chọn ngân hàng…</option>
                  {Object.entries(banks.data ?? {}).map(([code, name]) => (
                    <option key={code} value={code}>{code} — {name}</option>
                  ))}
                </select>
              ) : (
                <input className="input" placeholder="VD: HuongDan/Thue" value={pubPrefix} onChange={(e) => setPubPrefix(e.target.value)} />
              )}
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={pubInternal} onChange={(e) => setPubInternal(e.target.checked)} />
              <span>Công bố vào Tài liệu nội bộ (chỉ Admin thấy)</span>
            </label>
            <div>
              <label className="label">Lý do công bố</label>
              <input className="input" placeholder="VD: Mẫu chuẩn cho cả phòng dùng" value={pubReason} onChange={(e) => setPubReason(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setPubFile(null)}>Hủy</button>
              <button type="button" className="btn bg-[#1E3A5F] text-white" onClick={handleSubmitPublication}>Gửi duyệt</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
