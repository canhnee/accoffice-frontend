import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { renderWordPreview, wordPrintPage } from '@/engines/docx/print';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileArchive,
  FileImage,
  FileText,
  GripVertical,
  Layers,
  Minimize2,
  PenTool,
  Pencil,
  Printer,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { apiFetch } from '@/shared/api/httpClient';
import { foldVietnamese } from '@/shared/utils/format';
import {
  compressPdf,
  formatBytes,
  imagesToPdf,
  mergePdfs,
  packPngZip,
  pdfToPngs,
  triggerDownload,
  type CompressPreset,
} from '@/engines/pdf/pdfTools';
import { RadialPdfWheel } from './RadialPdfWheel';
import { SaveToPersonalModal } from '@/features/personal-storage/SaveToPersonalModal';
import {
  clearSigningHistory,
  deleteSigningHistoryItem,
  downloadSigningHistoryFile,
  fetchSigningHistory,
  renameSigningHistory,
  saveSigningHistory,
  type SigningHistoryItem,
} from './signingHistoryApi';

export type SignTab = 'merge' | 'to-png' | 'from-img' | 'compress' | 'word-pdf' | 'sign';

type DropSeed = {
  id: number;
  files: File[];
};

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

function formatHistoryTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

function stripExtension(name: string, ext: string) {
  const escaped = ext.replace('.', '\\.');
  return name.replace(new RegExp(`${escaped}$`, 'i'), '');
}

function buildOutputFilename(stem: string, ext: string, fallbackStem: string) {
  const cleanStem = stripExtension(stem.trim(), ext)
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const finalStem = cleanStem || fallbackStem;
  return `${finalStem}${ext}`;
}

function SaveToPersonalButton({
  blob,
  filename,
  onLocalDownload,
}: {
  blob: Blob;
  filename: string;
  onLocalDownload: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => setOpen(true)}>
        <Upload size={14} />
        Lưu vào Tệp của tôi
      </button>
      <SaveToPersonalModal
        open={open}
        onClose={() => setOpen(false)}
        blob={blob}
        defaultFileName={filename}
        sourceModule="SIGN"
        onLocalDownload={onLocalDownload}
      />
    </>
  );
}

function FilenameField({
  value,
  onChange,
  ext,
  placeholder,
  label = 'Tên tệp khi tải xuống',
}: {
  value: string;
  onChange: (next: string) => void;
  ext: string;
  placeholder: string;
  label?: string;
}) {
  return (
    <label className="field max-w-md">
      <span>{label}</span>
      <div className="flex items-stretch overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-[#1E3A5F] focus-within:ring-2 focus-within:ring-[#1E3A5F]/15">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={e => onChange(e.target.value)}
          className="min-w-0 flex-1 border-0 bg-transparent px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-0"
        />
        <span className="inline-flex items-center border-l border-slate-200 bg-slate-50 px-2.5 font-mono text-xs font-semibold text-slate-600">
          {ext}
        </span>
      </div>
    </label>
  );
}

const BEAUTIFUL_SM =
  'shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.1),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.08)]';
const BEAUTIFUL_MD =
  'shadow-[0px_0px_0px_1px_rgba(0,0,0,0.06),0px_1px_1px_-0.5px_rgba(0,0,0,0.06),0px_3px_3px_-1.5px_rgba(0,0,0,0.06),_0px_6px_6px_-3px_rgba(0,0,0,0.06),0px_12px_12px_-6px_rgba(0,0,0,0.06),0px_24px_24px_-12px_rgba(0,0,0,0.06)]';

export default function PdfWorkspace({
  tab,
  onTabChange,
  userId,
}: {
  tab: SignTab;
  onTabChange: (next: SignTab) => void;
  userId?: number;
}) {
  const queryClient = useQueryClient();
  const [dragOver, setDragOver] = useState(false);
  const [dropError, setDropError] = useState('');
  const [pendingSinglePdf, setPendingSinglePdf] = useState<File | null>(null);
  const [dropSeed, setDropSeed] = useState<DropSeed>({ id: 0, files: [] });
  const [historyNotice, setHistoryNotice] = useState('');
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyPage, setHistoryPage] = useState(0);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const historyQueryKey = ['signing-history', userId ?? 'me'] as const;
  const historyQueryObj = useQuery({
    queryKey: historyQueryKey,
    queryFn: fetchSigningHistory,
  });
  const history = historyQueryObj.data ?? [];

  useEffect(() => {
    setHistoryPage(0);
  }, [historyQuery]);

  const hq = foldVietnamese(historyQuery);
  const filteredHistory = hq
    ? history.filter(item => foldVietnamese(`${item.tool} ${item.filename} ${item.detail}`).includes(hq))
    : history;
  const HISTORY_PAGE_SIZE = 5;
  const historyTotalPages = Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE);
  const safeHistoryPage = historyTotalPages > 0 ? Math.min(historyPage, historyTotalPages - 1) : 0;
  const visibleHistory = filteredHistory.slice(
    safeHistoryPage * HISTORY_PAGE_SIZE,
    (safeHistoryPage + 1) * HISTORY_PAGE_SIZE
  );

  useEffect(() => {
    if (!panelRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        panelRef.current,
        { y: 10, autoAlpha: 0 },
        { y: 0, autoAlpha: 1, duration: 0.28, ease: 'power2.out' }
      );
    }, panelRef);
    return () => ctx.revert();
  }, [tab]);

  async function recordHistory(tool: string, filename: string, detail: string, size?: number, mime?: string): Promise<number | null> {
    setHistoryNotice('');
    try {
      const saved = await saveSigningHistory({ tool, filename, detail, size, mime });
      queryClient.setQueryData<SigningHistoryItem[]>(historyQueryKey, prev => [
        saved,
        ...(prev ?? []).filter(item => item.id !== saved.id).slice(0, 49),
      ]);
      return saved.id;
    } catch (e) {
      setHistoryNotice(e instanceof Error ? e.message : 'Không lưu được lịch sử thao tác lên tài khoản.');
      return null;
    }
  }

  async function syncHistoryFilename(id: number | null, filename: string) {
    if (!id) return;
    try {
      const updated = await renameSigningHistory(id, filename);
      queryClient.setQueryData<SigningHistoryItem[]>(historyQueryKey, prev =>
        (prev ?? []).map(item => (item.id === id ? updated : item))
      );
    } catch {
      // Keep local download smooth even if rename sync fails
    }
  }

  async function handleSaveInlineRename(item: SigningHistoryItem) {
    const clean = editingName.trim().replace(/[\\/:*?"<>|]+/g, '-');
    if (!clean) {
      setEditingId(null);
      return;
    }
    try {
      const updated = await renameSigningHistory(item.id, clean);
      queryClient.setQueryData<SigningHistoryItem[]>(historyQueryKey, prev =>
        (prev ?? []).map(entry => (entry.id === item.id ? updated : entry))
      );
      setEditingId(null);
      setHistoryNotice('');
    } catch (e) {
      setHistoryNotice(e instanceof Error ? e.message : 'Không đổi được tên tệp.');
    }
  }

  async function handleDownloadHistory(item: SigningHistoryItem) {
    setHistoryNotice('');
    setDownloadingId(item.id);
    try {
      await downloadSigningHistoryFile(item.id, item.filename);
    } catch (e) {
      setHistoryNotice(e instanceof Error ? e.message : 'Không tải được tệp từ lịch sử.');
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDeleteHistoryItem(id: number) {
    setHistoryNotice('');
    try {
      await deleteSigningHistoryItem(id);
      queryClient.setQueryData<SigningHistoryItem[]>(historyQueryKey, prev =>
        (prev ?? []).filter(item => item.id !== id)
      );
    } catch (e) {
      setHistoryNotice(e instanceof Error ? e.message : 'Không xóa được mục lịch sử.');
    }
  }

  async function handleClearHistory() {
    setHistoryNotice('');
    try {
      await clearSigningHistory();
      queryClient.setQueryData<SigningHistoryItem[]>(historyQueryKey, []);
    } catch (e) {
      setHistoryNotice(e instanceof Error ? e.message : 'Không xóa được lịch sử.');
    }
  }

  function handleSmartFiles(list: FileList | null) {
    if (!list?.length) return;
    setDropError('');
    setPendingSinglePdf(null);
    const all = Array.from(list);
    const pdfs = all.filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    const imgs = all.filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name));
    const words = all.filter(f => /\.(docx|doc|odt)$/i.test(f.name));

    if (pdfs.length === all.length) {
      if (pdfs.length >= 2) {
        setDropSeed({ id: Date.now(), files: pdfs });
        onTabChange('merge');
      } else {
        setPendingSinglePdf(pdfs[0]);
      }
      return;
    }

    if (imgs.length === all.length) {
      setDropSeed({ id: Date.now(), files: imgs });
      onTabChange('from-img');
      return;
    }

    if (words.length === all.length && words.length === 1) {
      setDropSeed({ id: Date.now(), files: words });
      onTabChange('word-pdf');
      return;
    }

    setDropError('Vui lòng thả cùng loại tệp: nhiều PDF, 1 PDF, nhiều Ảnh (PNG/JPG/WebP) hoặc 1 tệp Word (.docx).');
  }

  function pickSinglePdfAction(target: 'to-png' | 'compress') {
    if (!pendingSinglePdf) return;
    setDropSeed({ id: Date.now(), files: [pendingSinglePdf] });
    setPendingSinglePdf(null);
    onTabChange(target);
  }

  return (
    <div className="sk-chassis rounded-2xl p-4 sm:p-6">
      <div className="grid gap-5 lg:grid-cols-[360px_1fr] lg:items-start">
        {/* Left: Tactile Skeuomorphic Wheel Housing */}
        <div className={`flex flex-col items-center gap-3.5 rounded-2xl bg-[#f4f6fa] p-4 ${BEAUTIFUL_MD}`}>
          <RadialPdfWheel
            activeTab={tab}
            dragOver={dragOver}
            onSelect={next => onTabChange(next)}
            onDropFiles={files => handleSmartFiles(files)}
            onDragState={setDragOver}
          />

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <label className="sk-surface sk-label inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 hover:-translate-y-0.5">
              <UploadCloud size={14} className="text-[#1E3A5F]" />
              <span>Chọn tệp nhanh</span>
              <input
                type="file"
                className="sr-only"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.doc,.odt"
                onChange={e => {
                  handleSmartFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => onTabChange('sign')}
              className={
                'sk-surface sk-label inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ' +
                (tab === 'sign' ? 'is-pressed text-[#1E3A5F]' : 'text-slate-700 hover:-translate-y-0.5')
              }
            >
              <PenTool size={13} />
              Ký số từ xa
            </button>
          </div>

          {pendingSinglePdf && (
            <div className={`w-full space-y-2 rounded-xl bg-white p-3 text-xs ${BEAUTIFUL_SM}`}>
              <p className="font-medium text-[#1E3A5F]">
                Đã nhận <strong>{pendingSinglePdf.name}</strong> ({formatBytes(pendingSinglePdf.size)})
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn primary py-1.5 text-xs" onClick={() => pickSinglePdfAction('to-png')}>
                  <FileImage size={13} /> Tách sang PNG
                </button>
                <button type="button" className="btn primary py-1.5 text-xs" onClick={() => pickSinglePdfAction('compress')}>
                  <Minimize2 size={13} /> Nén dung lượng
                </button>
              </div>
            </div>
          )}

          {dropError && <p role="alert" className="error w-full text-xs">{dropError}</p>}
        </div>

        {/* Right: Active Tool Panel + Account History */}
        <div className="space-y-4">
          <div ref={panelRef} className={`rounded-2xl bg-white p-5 sm:p-6 ${BEAUTIFUL_MD}`}>
            {tab === 'merge' && <MergePdfPanel seed={dropSeed} onDone={recordHistory} onRenameHistory={syncHistoryFilename} />}
            {tab === 'to-png' && <PdfToPngPanel seed={dropSeed} onDone={recordHistory} onRenameHistory={syncHistoryFilename} />}
            {tab === 'from-img' && <ImagesToPdfPanel seed={dropSeed} onDone={recordHistory} onRenameHistory={syncHistoryFilename} />}
            {tab === 'compress' && <CompressPdfPanel seed={dropSeed} onDone={recordHistory} onRenameHistory={syncHistoryFilename} />}
            {tab === 'word-pdf' && <WordToPdfPanel seed={dropSeed} onDone={recordHistory} />}
            {tab === 'sign' && <RemoteSignPanel />}
          </div>

          <section className={`rounded-2xl bg-white p-4 sm:p-5 ${BEAUTIFUL_MD}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                <Clock size={14} className="text-[#1E3A5F]" />
                Lịch sử thao tác &amp; tệp ({filteredHistory.length}/{history.length} · tối đa 50 mục gần nhất)
              </h2>
              {history.length > 0 && (
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={historyQuery}
                    onChange={e => setHistoryQuery(e.target.value)}
                    placeholder="Tìm tên tệp hoặc công cụ…"
                    aria-label="Tìm trong lịch sử thao tác PDF"
                    className="control min-h-8 w-48 py-1 text-xs"
                  />
                  <button
                    type="button"
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 hover:underline"
                    onClick={() => void handleClearHistory()}
                  >
                    Xóa tất cả
                  </button>
                </div>
              )}
            </div>

            {historyNotice && <p role="alert" className="error mb-3 text-xs">{historyNotice}</p>}

            {historyQueryObj.isPending ? (
              <p className="text-xs text-slate-500">Đang tải lịch sử tài khoản…</p>
            ) : historyQueryObj.isError ? (
              <p className="text-xs text-amber-700">Không tải được lịch sử tài khoản.</p>
            ) : history.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-xs text-slate-500">
                Chưa có thao tác nào. Kết quả ghép, nén, tách ảnh hoặc chuyển đổi sẽ được lưu riêng theo tài khoản để bạn tải lại bất cứ lúc nào.
              </p>
            ) : visibleHistory.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-3.5 py-4 text-center text-xs text-slate-500">
                Không có mục lịch sử khớp bộ lọc.
              </p>
            ) : (
              <>
              <ul className={`divide-y divide-slate-200 rounded-xl bg-slate-50/70 ${BEAUTIFUL_SM}`}>
                {visibleHistory.map(item => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#EDF2F7] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1E3A5F]">
                          {item.tool}
                        </span>
                        {editingId === item.id ? (
                          <form
                            className="inline-flex items-center gap-1"
                            onSubmit={e => {
                              e.preventDefault();
                              void handleSaveInlineRename(item);
                            }}
                          >
                            <input
                              type="text"
                              value={editingName}
                              onChange={e => setEditingName(e.target.value)}
                              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-900 focus:border-[#1E3A5F] focus:outline-none"
                              autoFocus
                            />
                            <button type="submit" className="rounded p-1 text-emerald-700 hover:bg-emerald-50" aria-label="Lưu tên">
                              <Check size={13} />
                            </button>
                            <button type="button" className="rounded p-1 text-slate-500 hover:bg-slate-200" aria-label="Hủy đổi tên" onClick={() => setEditingId(null)}>
                              <X size={13} />
                            </button>
                          </form>
                        ) : (
                          <>
                            <span className="font-semibold text-slate-900 break-all">{item.filename}</span>
                            <button
                              type="button"
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                              aria-label="Đổi tên tệp"
                              title="Đổi tên tệp"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditingName(item.filename);
                              }}
                            >
                              <Pencil size={12} />
                            </button>
                          </>
                        )}
                        <span className="font-mono text-[11px] text-slate-500">· {formatHistoryTime(item.createdAt)}</span>
                      </div>
                      <p className="text-slate-600">
                        {item.detail}{item.size > 0 ? ` (${formatBytes(item.size)})` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {item.hasFile && (
                        <button
                          type="button"
                          disabled={downloadingId === item.id}
                          className="sk-surface sk-label rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 disabled:opacity-50"
                          onClick={() => void handleDownloadHistory(item)}
                        >
                          <span className="inline-flex items-center gap-1">
                            <Download size={12} />
                            {downloadingId === item.id ? 'Đang tải…' : 'Tải lại'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-rose-600"
                        aria-label="Xóa khỏi lịch sử"
                        title="Xóa khỏi lịch sử"
                        onClick={() => void handleDeleteHistoryItem(item.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {historyTotalPages > 1 && (
                <div className="mt-3 flex items-center justify-end gap-2 text-xs text-slate-600">
                  <button type="button" className="btn px-2.5 py-1" disabled={safeHistoryPage === 0} onClick={() => setHistoryPage(p => p - 1)}>Trước</button>
                  <span>{safeHistoryPage + 1} / {historyTotalPages}</span>
                  <button type="button" className="btn px-2.5 py-1" disabled={safeHistoryPage + 1 >= historyTotalPages} onClick={() => setHistoryPage(p => p + 1)}>Sau</button>
                </div>
              )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

type HistoryRecorder = (tool: string, filename: string, detail: string, size?: number, mime?: string) => Promise<number | null>;
type HistoryRenamer = (id: number | null, filename: string) => Promise<void>;

function MergePdfPanel({
  seed,
  onDone,
  onRenameHistory,
}: {
  seed: DropSeed;
  onDone: HistoryRecorder;
  onRenameHistory: HistoryRenamer;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [outputStem, setOutputStem] = useState('ghep-tai-lieu');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; pageCount: number; savedName: string; historyId: number | null } | null>(null);

  useEffect(() => {
    if (!seed.id || !seed.files.length) return;
    const pdfs = seed.files.filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (pdfs.length) {
      setFiles(pdfs);
      setError('');
      setResult(null);
    }
  }, [seed]);

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    setError('');
    setResult(null);
    const added = Array.from(list).filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (!added.length) {
      setError('Vui lòng chọn tệp định dạng PDF (.pdf).');
      return;
    }
    setFiles(prev => [...prev, ...added]);
  }

  async function handleMerge() {
    setError('');
    setResult(null);
    setBusy(true);
    try {
      const payload = await Promise.all(files.map(async f => ({ name: f.name, buffer: await f.arrayBuffer() })));
      const merged = await mergePdfs(payload);
      const outName = buildOutputFilename(outputStem, '.pdf', 'ghep-tai-lieu');
      const historyId = await onDone('Ghép PDF', outName, `Đã ghép ${files.length} tệp (${merged.pageCount} trang)`, merged.blob.size, 'application/pdf');
      setResult({ ...merged, savedName: outName, historyId });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không ghép được PDF.');
    } finally {
      setBusy(false);
    }
  }

  function handleDownload() {
    if (!result) return;
    const finalName = buildOutputFilename(outputStem, '.pdf', 'ghep-tai-lieu');
    triggerDownload(result.blob, finalName);
    if (result.historyId && finalName !== result.savedName) {
      setResult(prev => (prev ? { ...prev, savedName: finalName } : prev));
      void onRenameHistory(result.historyId, finalName);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-slate-900">Ghép nhiều tệp PDF</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Thêm tệp PDF</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            multiple
            className="file:mr-3 file:rounded file:border-0 file:bg-[#EDF2F7] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#1E3A5F] hover:file:bg-slate-200"
            onChange={e => { addFiles(e.target.files); e.target.value = ''; }}
          />
        </label>
        <FilenameField value={outputStem} onChange={setOutputStem} ext=".pdf" placeholder="ghep-tai-lieu" />
      </div>

      {files.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">Kéo thả hoặc dùng nút mũi tên để sắp xếp thứ tự ghép tệp.</p>
          <ul className="space-y-2">
            {files.map((f, idx) => {
              const isDragging = dragIndex === idx;
              const isDragOver = dragOverIndex === idx && dragIndex !== idx;
              return (
                <li
                  key={`${f.name}-${f.size}-${idx}`}
                  draggable
                  onDragStart={e => {
                    setDragIndex(idx);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(idx));
                  }}
                  onDragOver={e => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverIndex !== idx) {
                      setDragOverIndex(idx);
                    }
                  }}
                  onDragEnter={e => {
                    e.preventDefault();
                    setDragOverIndex(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverIndex === idx) {
                      setDragOverIndex(null);
                    }
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    const rawFrom = e.dataTransfer.getData('text/plain');
                    const fromIdx = dragIndex !== null ? dragIndex : Number.parseInt(rawFrom, 10);
                    if (!Number.isNaN(fromIdx) && fromIdx !== idx && fromIdx >= 0 && fromIdx < files.length) {
                      setFiles(p => moveItem(p, fromIdx, idx));
                      setResult(null);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors cursor-grab active:cursor-grabbing ${
                    isDragOver
                      ? 'border-[#1E3A5F] bg-[#EDF2F7]/70 ring-1 ring-[#1E3A5F]/30'
                      : 'border-slate-200 bg-slate-50'
                  } ${isDragging ? 'opacity-50' : ''}`}
                >
                  <div className="flex min-w-0 flex-1 items-center">
                    <GripVertical size={14} className="mr-1.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="mr-2 font-mono text-[#1E3A5F]">#{idx + 1}</span>
                    <span className="truncate font-semibold text-slate-900">{f.name}</span>
                    <span className="ml-2 shrink-0 font-mono text-slate-500">({formatBytes(f.size)})</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" className="btn p-1.5" aria-label="Đưa lên" disabled={idx === 0} onClick={() => { setFiles(p => moveItem(p, idx, idx - 1)); setResult(null); }}>
                      <ArrowUp size={13} />
                    </button>
                    <button type="button" className="btn p-1.5" aria-label="Đưa xuống" disabled={idx === files.length - 1} onClick={() => { setFiles(p => moveItem(p, idx, idx + 1)); setResult(null); }}>
                      <ArrowDown size={13} />
                    </button>
                    <button type="button" className="btn p-1.5" aria-label="Xóa tệp" onClick={() => { setFiles(p => p.filter((_, i) => i !== idx)); setResult(null); }}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {error && <p role="alert" className="error text-xs">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn primary" disabled={files.length < 2 || busy} onClick={() => void handleMerge()}>
          <Layers size={15} />
          {busy ? 'Đang ghép PDF…' : `Ghép ${files.length} tệp PDF`}
        </button>
        {result && (
          <>
            <button type="button" className="btn" onClick={handleDownload}>
              <Download size={15} />
              Tải về ({result.pageCount} trang · {formatBytes(result.blob.size)})
            </button>
            <SaveToPersonalButton
              blob={result.blob}
              filename={buildOutputFilename(outputStem, '.pdf', 'ghep-tai-lieu')}
              onLocalDownload={handleDownload}
            />
          </>
        )}
      </div>

      {result && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 size={15} />
          <span>Đã ghép xong {result.pageCount} trang ({formatBytes(result.blob.size)}).</span>
        </div>
      )}
    </div>
  );
}

function PdfToPngPanel({
  seed,
  onDone,
  onRenameHistory,
}: {
  seed: DropSeed;
  onDone: HistoryRecorder;
  onRenameHistory: HistoryRenamer;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [outputStem, setOutputStem] = useState('trang-pdf');
  const [scale, setScale] = useState(2);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [pages, setPages] = useState<{ page: number; blob: Blob; url: string; width: number; height: number }[]>([]);
  const [savedMeta, setSavedMeta] = useState<{ historyId: number | null; savedName: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!seed.id || !seed.files.length) return;
    const pdf = seed.files.find(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (pdf) {
      setFile(pdf);
      setOutputStem(stripExtension(pdf.name, '.pdf') || 'trang-pdf');
      setSavedMeta(null);
      setError('');
    }
  }, [seed]);

  useEffect(() => {
    return () => {
      pages.forEach(p => URL.revokeObjectURL(p.url));
    };
  }, [pages]);

  async function handleConvert() {
    if (!file) return;
    setError('');
    setBusy(true);
    setSavedMeta(null);
    pages.forEach(p => URL.revokeObjectURL(p.url));
    setPages([]);
    setProgress({ done: 0, total: 0 });
    try {
      const buf = await file.arrayBuffer();
      const rendered = await pdfToPngs(buf, scale, (done, total) => setProgress({ done, total }));
      setPages(rendered.map(item => ({ ...item, url: URL.createObjectURL(item.blob) })));
      if (rendered.length === 1) {
        const name = buildOutputFilename(outputStem, '.png', 'trang-1');
        const historyId = await onDone('PDF → PNG', name, `1 trang (${rendered[0].width}×${rendered[0].height})`, rendered[0].blob.size, 'image/png');
        setSavedMeta({ historyId, savedName: name });
      } else if (rendered.length > 1) {
        const zip = await packPngZip(rendered, outputStem || file.name);
        const zipName = buildOutputFilename(outputStem, '.zip', 'trang-pdf-png');
        const historyId = await onDone('PDF → PNG', zipName, `${rendered.length} trang ảnh PNG`, zip.size, 'application/zip');
        setSavedMeta({ historyId, savedName: zipName });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không chuyển được PDF sang PNG.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function handleDownloadZip() {
    if (!file || !pages.length) return;
    const cleanPrefix = stripExtension(outputStem.trim(), '.zip').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'trang-pdf';
    const zip = await packPngZip(pages, cleanPrefix);
    const zipName = buildOutputFilename(outputStem, '.zip', 'trang-pdf-png');
    triggerDownload(zip, zipName);
    if (savedMeta?.historyId && zipName !== savedMeta.savedName) {
      setSavedMeta({ historyId: savedMeta.historyId, savedName: zipName });
      void onRenameHistory(savedMeta.historyId, zipName);
    }
  }

  function handleDownloadPage(p: { page: number; blob: Blob }) {
    const pageName = pages.length === 1
      ? buildOutputFilename(outputStem, '.png', 'trang-1')
      : `${stripExtension(outputStem.trim(), '.png').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'trang'}-trang-${p.page}.png`;
    triggerDownload(p.blob, pageName);
    if (pages.length === 1 && savedMeta?.historyId && pageName !== savedMeta.savedName) {
      setSavedMeta({ historyId: savedMeta.historyId, savedName: pageName });
      void onRenameHistory(savedMeta.historyId, pageName);
    }
  }

  const pct = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const targetExt = pages.length === 1 ? '.png' : '.zip';

  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-slate-900">Chuyển PDF sang ảnh PNG</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Chọn tệp PDF {file ? `(${file.name})` : ''}</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            className="file:mr-3 file:rounded file:border-0 file:bg-[#EDF2F7] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#1E3A5F] hover:file:bg-slate-200"
            onChange={e => {
              const selected = e.target.files?.[0] ?? null;
              setError('');
              setFile(selected);
              setSavedMeta(null);
              if (selected) setOutputStem(stripExtension(selected.name, '.pdf') || 'trang-pdf');
            }}
          />
        </label>
        <label className="field">
          <span>Độ phân giải xuất</span>
          <select value={scale} onChange={e => setScale(Number(e.target.value))}>
            <option value={1}>Tiêu chuẩn (72 DPI · 1x)</option>
            <option value={1.5}>Rõ nét (108 DPI · 1.5x)</option>
            <option value={2}>Sắc nét (144 DPI · 2x)</option>
            <option value={3}>Siêu nét (216 DPI · 3x)</option>
          </select>
        </label>
      </div>

      <FilenameField
        value={outputStem}
        onChange={setOutputStem}
        ext={targetExt}
        placeholder="trang-pdf"
        label={pages.length === 1 ? 'Tên ảnh PNG khi tải xuống' : 'Tên tệp ZIP / tiền tố ảnh khi tải xuống'}
      />

      {busy && progress && progress.total > 0 && (
        <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex justify-between font-medium text-slate-700">
            <span>Đang xuất ảnh PNG…</span>
            <span className="font-mono tabular-nums">{progress.done}/{progress.total} trang ({pct}%)</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-[#1E3A5F] transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {error && <p role="alert" className="error text-xs">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void handleConvert()}>
          <FileImage size={15} />
          {busy ? 'Đang xử lý…' : 'Chuyển sang PNG'}
        </button>
        {pages.length === 1 && (
          <SaveToPersonalButton
            blob={pages[0].blob}
            filename={buildOutputFilename(outputStem, '.png', 'trang-pdf')}
            onLocalDownload={() => handleDownloadPage(pages[0])}
          />
        )}
        {pages.length > 1 && (
          <button type="button" className="btn" onClick={() => void handleDownloadZip()}>
            <FileArchive size={15} />
            Tải tất cả ({pages.length} ảnh · ZIP)
          </button>
        )}
      </div>

      {pages.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {pages.map(p => (
            <div key={p.page} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <img src={p.url} alt={`Trang ${p.page}`} className="max-h-48 w-full rounded border border-slate-200 bg-white object-contain" />
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-slate-700">T{p.page} · {p.width}×{p.height}</span>
                <button
                  type="button"
                  className="btn px-2 py-1 text-xs"
                  onClick={() => handleDownloadPage(p)}
                >
                  <Download size={12} /> PNG
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ImagesToPdfPanel({
  seed,
  onDone,
  onRenameHistory,
}: {
  seed: DropSeed;
  onDone: HistoryRecorder;
  onRenameHistory: HistoryRenamer;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [outputStem, setOutputStem] = useState('anh-sang-pdf-a4');
  const [orientation, setOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; pageCount: number; savedName: string; historyId: number | null } | null>(null);

  useEffect(() => {
    if (!seed.id || !seed.files.length) return;
    const imgs = seed.files.filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name));
    if (imgs.length) {
      setFiles(imgs);
      setError('');
      setResult(null);
    }
  }, [seed]);

  function addImages(list: FileList | null) {
    if (!list?.length) return;
    setError('');
    setResult(null);
    const imgs = Array.from(list).filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name));
    if (!imgs.length) {
      setError('Vui lòng chọn tệp ảnh (.png, .jpg, .jpeg, .webp).');
      return;
    }
    setFiles(prev => [...prev, ...imgs]);
  }

  async function handleBuild() {
    setError('');
    setResult(null);
    setBusy(true);
    try {
      const payload = await Promise.all(files.map(async f => ({ name: f.name, type: f.type, buffer: await f.arrayBuffer() })));
      const out = await imagesToPdf(payload, orientation);
      const outName = buildOutputFilename(outputStem, '.pdf', 'anh-sang-pdf-a4');
      const historyId = await onDone('Ảnh → PDF A4', outName, `${out.pageCount} trang ảnh`, out.blob.size, 'application/pdf');
      setResult({ ...out, savedName: outName, historyId });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tạo được tệp PDF từ ảnh.');
    } finally {
      setBusy(false);
    }
  }

  function handleDownload() {
    if (!result) return;
    const finalName = buildOutputFilename(outputStem, '.pdf', 'anh-sang-pdf-a4');
    triggerDownload(result.blob, finalName);
    if (result.historyId && finalName !== result.savedName) {
      setResult(prev => (prev ? { ...prev, savedName: finalName } : prev));
      void onRenameHistory(result.historyId, finalName);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-slate-900">Chuyển nhiều ảnh thành 1 PDF A4</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Thêm tệp ảnh</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="file:mr-3 file:rounded file:border-0 file:bg-[#EDF2F7] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#1E3A5F] hover:file:bg-slate-200"
            onChange={e => { addImages(e.target.files); e.target.value = ''; }}
          />
        </label>
        <label className="field">
          <span>Hướng giấy A4</span>
          <select value={orientation} onChange={e => setOrientation(e.target.value as 'auto' | 'portrait' | 'landscape')}>
            <option value="auto">Tự động theo từng ảnh</option>
            <option value="portrait">Cố định khổ dọc (Portrait)</option>
            <option value="landscape">Cố định khổ ngang (Landscape)</option>
          </select>
        </label>
      </div>

      <FilenameField value={outputStem} onChange={setOutputStem} ext=".pdf" placeholder="anh-sang-pdf-a4" />

      {files.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">Kéo thả hoặc dùng nút mũi tên để sắp xếp thứ tự ảnh.</p>
          <ul className="space-y-2">
            {files.map((f, idx) => {
              const isDragging = dragIndex === idx;
              const isDragOver = dragOverIndex === idx && dragIndex !== idx;
              return (
                <li
                  key={`${f.name}-${f.size}-${idx}`}
                  draggable
                  onDragStart={e => {
                    setDragIndex(idx);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(idx));
                  }}
                  onDragOver={e => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverIndex !== idx) {
                      setDragOverIndex(idx);
                    }
                  }}
                  onDragEnter={e => {
                    e.preventDefault();
                    setDragOverIndex(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverIndex === idx) {
                      setDragOverIndex(null);
                    }
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    const rawFrom = e.dataTransfer.getData('text/plain');
                    const fromIdx = dragIndex !== null ? dragIndex : Number.parseInt(rawFrom, 10);
                    if (!Number.isNaN(fromIdx) && fromIdx !== idx && fromIdx >= 0 && fromIdx < files.length) {
                      setFiles(p => moveItem(p, fromIdx, idx));
                      setResult(null);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors cursor-grab active:cursor-grabbing ${
                    isDragOver
                      ? 'border-[#1E3A5F] bg-[#EDF2F7]/70 ring-1 ring-[#1E3A5F]/30'
                      : 'border-slate-200 bg-slate-50'
                  } ${isDragging ? 'opacity-50' : ''}`}
                >
                  <div className="flex min-w-0 flex-1 items-center">
                    <GripVertical size={14} className="mr-1.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="mr-2 font-mono text-emerald-700">#{idx + 1}</span>
                    <span className="truncate font-semibold text-slate-900">{f.name}</span>
                    <span className="ml-2 shrink-0 font-mono text-slate-500">({formatBytes(f.size)})</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" className="btn p-1.5" aria-label="Đưa lên" disabled={idx === 0} onClick={() => { setFiles(p => moveItem(p, idx, idx - 1)); setResult(null); }}>
                      <ArrowUp size={13} />
                    </button>
                    <button type="button" className="btn p-1.5" aria-label="Đưa xuống" disabled={idx === files.length - 1} onClick={() => { setFiles(p => moveItem(p, idx, idx + 1)); setResult(null); }}>
                      <ArrowDown size={13} />
                    </button>
                    <button type="button" className="btn p-1.5" aria-label="Xóa ảnh" onClick={() => { setFiles(p => p.filter((_, i) => i !== idx)); setResult(null); }}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {error && <p role="alert" className="error text-xs">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn primary" disabled={!files.length || busy} onClick={() => void handleBuild()}>
          <FileText size={15} />
          {busy ? 'Đang tạo PDF…' : `Tạo PDF A4 (${files.length} ảnh)`}
        </button>
        {result && (
          <>
            <button type="button" className="btn" onClick={handleDownload}>
              <Download size={15} />
              Tải PDF ({result.pageCount} trang · {formatBytes(result.blob.size)})
            </button>
            <SaveToPersonalButton
              blob={result.blob}
              filename={buildOutputFilename(outputStem, '.pdf', 'anh-sang-pdf-a4')}
              onLocalDownload={handleDownload}
            />
          </>
        )}
      </div>
    </div>
  );
}

function CompressPdfPanel({
  seed,
  onDone,
  onRenameHistory,
}: {
  seed: DropSeed;
  onDone: HistoryRecorder;
  onRenameHistory: HistoryRenamer;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [outputStem, setOutputStem] = useState('tai-lieu-nen');
  const [preset, setPreset] = useState<CompressPreset>('medium');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    blob: Blob;
    pageCount: number;
    originalSize: number;
    compressedSize: number;
    savedName: string;
    historyId: number | null;
  } | null>(null);

  useEffect(() => {
    if (!seed.id || !seed.files.length) return;
    const pdf = seed.files.find(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (pdf) {
      setFile(pdf);
      setOutputStem(`${stripExtension(pdf.name, '.pdf') || 'tai-lieu'}-nen`);
      setResult(null);
      setError('');
    }
  }, [seed]);

  async function handleCompress() {
    if (!file) return;
    setError('');
    setResult(null);
    setBusy(true);
    setProgress({ done: 0, total: 0 });
    try {
      const buf = await file.arrayBuffer();
      const out = await compressPdf(buf, preset, (done, total) => setProgress({ done, total }));
      let historyId: number | null = null;
      const outName = buildOutputFilename(outputStem, '.pdf', `${stripExtension(file.name, '.pdf') || 'tai-lieu'}-nen`);
      if (out.compressedSize < out.originalSize) {
        const pct = Math.round(((out.originalSize - out.compressedSize) / Math.max(1, out.originalSize)) * 100);
        historyId = await onDone('Nén PDF', outName, `Giảm ${pct}% (${formatBytes(out.originalSize)} → ${formatBytes(out.compressedSize)})`, out.blob.size, 'application/pdf');
      }
      setResult({ ...out, savedName: outName, historyId });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không nén được tệp PDF.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  function handleDownload() {
    if (!result || !file) return;
    const finalName = buildOutputFilename(outputStem, '.pdf', `${stripExtension(file.name, '.pdf') || 'tai-lieu'}-nen`);
    triggerDownload(result.blob, finalName);
    if (result.historyId && finalName !== result.savedName) {
      setResult(prev => (prev ? { ...prev, savedName: finalName } : prev));
      void onRenameHistory(result.historyId, finalName);
    }
  }

  const savedPercent = result
    ? Math.round(((result.originalSize - result.compressedSize) / Math.max(1, result.originalSize)) * 100)
    : 0;
  const pctProgress = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-slate-900">Nén giảm dung lượng PDF</h2>

      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
        <span>Phương pháp nén bằng dựng lại trang sẽ làm phẳng lớp chọn chữ và mất chữ ký số điện tử sẵn có trên tệp gốc.</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Chọn tệp PDF {file ? `(${file.name})` : ''}</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            className="file:mr-3 file:rounded file:border-0 file:bg-[#EDF2F7] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#1E3A5F] hover:file:bg-slate-200"
            onChange={e => {
              const selected = e.target.files?.[0] ?? null;
              setError('');
              setResult(null);
              setFile(selected);
              if (selected) setOutputStem(`${stripExtension(selected.name, '.pdf') || 'tai-lieu'}-nen`);
            }}
          />
        </label>
        <label className="field">
          <span>Mức nén</span>
          <select value={preset} onChange={e => setPreset(e.target.value as CompressPreset)}>
            <option value="high">Đọc rõ (giảm nhẹ, chất lượng cao)</option>
            <option value="medium">Cân bằng (khuyên dùng)</option>
            <option value="low">Nhẹ nhất (ưu tiên dung lượng nhỏ)</option>
          </select>
        </label>
      </div>

      <FilenameField value={outputStem} onChange={setOutputStem} ext=".pdf" placeholder="tai-lieu-nen" />

      {busy && progress && progress.total > 0 && (
        <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex justify-between font-medium text-slate-700">
            <span>Đang nén trang PDF…</span>
            <span className="font-mono tabular-nums">{progress.done}/{progress.total} trang ({pctProgress}%)</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-[#1E3A5F] transition-all" style={{ width: `${pctProgress}%` }} />
          </div>
        </div>
      )}

      {error && <p role="alert" className="error text-xs">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void handleCompress()}>
          <Minimize2 size={15} />
          {busy ? 'Đang nén…' : 'Nén PDF'}
        </button>
      </div>

      {result && file && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
          <div className="flex flex-wrap gap-6 font-mono tabular-nums">
            <div><span className="text-slate-500">Gốc:</span> <strong className="text-slate-900">{formatBytes(result.originalSize)}</strong></div>
            <div><span className="text-slate-500">Sau nén ({result.pageCount} trang):</span> <strong className="text-slate-900">{formatBytes(result.compressedSize)}</strong></div>
            <div>
              <span className="text-slate-500">Chênh lệch:</span>{' '}
              <strong className={savedPercent > 0 ? 'text-emerald-700' : 'text-amber-700'}>
                {savedPercent > 0 ? `Giảm ${savedPercent}%` : `Lớn hơn ${Math.abs(savedPercent)}%`}
              </strong>
            </div>
          </div>

          {result.compressedSize >= result.originalSize ? (
            <p className="font-medium text-amber-800">
              Tệp gốc đã được tối ưu sẵn nên bản nén không nhỏ hơn. Bạn nên giữ nguyên tệp gốc thay vì tải bản nén.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn primary"
                onClick={handleDownload}
              >
                <Download size={15} />
                Tải bản đã nén ({formatBytes(result.compressedSize)})
              </button>
              <SaveToPersonalButton
                blob={result.blob}
                filename={buildOutputFilename(outputStem, '.pdf', `${stripExtension(file?.name ?? 'tai-lieu', '.pdf') || 'tai-lieu'}-nen`)}
                onLocalDownload={handleDownload}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function WordToPdfPanel({ seed, onDone }: { seed: DropSeed; onDone: HistoryRecorder }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [outputStem, setOutputStem] = useState('tai-lieu-word');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!seed.id || !seed.files.length) return;
    handleSelect(seed.files[0]);
  }, [seed]);

  function handleSelect(selected: File | null) {
    setError('');
    setStatus('');
    setFile(null);
    if (!selected) return;
    if (/\.(doc|odt)$/i.test(selected.name) && !/\.docx$/i.test(selected.name)) {
      setError('Trình duyệt hiện hỗ trợ chuyển trực tiếp định dạng .docx. Với tệp .doc hoặc .odt cũ, vui lòng lưu lại sang .docx bằng Word/LibreOffice trước khi chuyển PDF.');
      return;
    }
    if (!/\.docx$/i.test(selected.name)) {
      setError('Vui lòng chọn tệp Word (.docx).');
      return;
    }
    setOutputStem(stripExtension(selected.name, '.docx') || 'tai-lieu-word');
    setStatus('Đang dựng bản xem trước A4…');
    setFile(selected);
  }

  function handlePrintSavePdf() {
    if (!file || !frameRef.current?.contentWindow) return;
    const outName = buildOutputFilename(outputStem, '.pdf', 'tai-lieu-word');
    const cleanTitle = stripExtension(outName, '.pdf');
    const prevParentTitle = document.title;
    const frameDoc = frameRef.current.contentDocument;
    if (frameDoc) frameDoc.title = cleanTitle;
    document.title = cleanTitle;
    try {
      frameRef.current.contentWindow.print();
    } finally {
      document.title = prevParentTitle;
    }
    void onDone('Word → PDF', outName, `In / Lưu PDF A4 từ ${file.name}`);
  }

  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-slate-900">Chuyển Word (.docx) sang PDF khổ A4</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span>Chọn tệp Word (.docx) {file ? `(${file.name})` : ''}</span>
          <input
            type="file"
            accept=".docx,.doc,.odt"
            className="file:mr-3 file:rounded file:border-0 file:bg-[#EDF2F7] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#1E3A5F] hover:file:bg-slate-200"
            onChange={e => handleSelect(e.target.files?.[0] ?? null)}
          />
        </label>
        <FilenameField value={outputStem} onChange={setOutputStem} ext=".pdf" placeholder="tai-lieu-word" label="Tên tệp gợi ý khi lưu PDF" />
      </div>

      {file && !status && !error && (
        <div>
          <button type="button" className="btn primary" onClick={handlePrintSavePdf}>
            <Printer size={15} />
            In / Lưu PDF A4
          </button>
        </div>
      )}

      {error && <p role="alert" className="error text-xs">{error}</p>}
      {status && <p role="status" className="text-xs text-slate-600">{status}</p>}

      {file && (
        <iframe
          key={file.name + '-' + file.size + '-' + file.lastModified}
          ref={frameRef}
          title="Xem trước Word để lưu PDF"
          className="h-[58vh] w-full rounded-lg border border-slate-200 bg-white"
          sandbox="allow-same-origin allow-modals"
          srcDoc={wordPrintPage}
          onLoad={async e => {
            const doc = e.currentTarget.contentDocument;
            if (!doc?.body || doc.body.dataset.started) return;
            doc.body.dataset.started = '1';
            try {
              await renderWordPreview(doc, file);
              setStatus('');
            } catch {
              setStatus('');
              setError('Không đọc được bố cục tệp Word này. Kiểm tra lại tệp .docx.');
            }
          }}
        />
      )}
    </div>
  );
}

function RemoteSignPanel() {
  const health = useQuery({
    queryKey: ['signing-health'],
    queryFn: () => apiFetch<{ module: string; status: string }>('/signing/health'),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Ký số USB Token &amp; Liên kết ký từ xa</h2>
          <p className="text-xs text-slate-600">Chức năng SIGN-001 và SIGN-002 chờ chốt nhà cung cấp chữ ký số trước khi tích hợp.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded bg-[#EDF2F7] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#1E3A5F]">
          <PenTool size={12} />
          Backend: {health.isPending ? 'CHECKING…' : health.isError ? 'OFFLINE' : (health.data?.status ?? 'READY')}
        </span>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
        <p className="font-semibold">Các thông tin cần chốt trước khi tích hợp ký số thật:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Nhà cung cấp chữ ký số (VNPT-CA, Viettel-CA, BKAV, MISA...) và phương thức ký (USB Token qua plugin cục bộ hay Remote Signing API).</li>
          <li>Cơ chế xác thực người ký khi mở liên kết ký từ xa (<code className="font-mono">signing_links</code>) và thời hạn hiệu lực link (TTL).</li>
          <li>Định dạng trả về bản PDF đã ký và lưu trữ lại trên MinIO.</li>
        </ul>
      </div>
    </div>
  );
}
