import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { renderAsync } from 'docx-preview';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Download,
  FileArchive,
  FileImage,
  FileText,
  Layers,
  Minimize2,
  PenTool,
  Printer,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '@/shared/api/httpClient';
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

export type SignTab = 'merge' | 'to-png' | 'from-img' | 'compress' | 'word-pdf' | 'sign';

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

export default function PdfWorkspace({ tab }: { tab: SignTab }) {
  if (tab === 'merge') return <MergePdfPanel />;
  if (tab === 'to-png') return <PdfToPngPanel />;
  if (tab === 'from-img') return <ImagesToPdfPanel />;
  if (tab === 'compress') return <CompressPdfPanel />;
  if (tab === 'word-pdf') return <WordToPdfPanel />;
  return <RemoteSignPanel />;
}

function MergePdfPanel() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; pageCount: number; name: string } | null>(null);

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
      setResult({ ...merged, name: 'ghep-tai-lieu.pdf' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không ghép được PDF.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel space-y-5 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-slate-900">Ghép nhiều tệp PDF (xử lý tại trình duyệt)</h2>
        <p className="text-sm text-slate-600">Chọn 2 hoặc nhiều tệp PDF, sắp xếp thứ tự trang rồi ghép thành một tệp tải về. Tệp không gửi lên máy chủ.</p>
      </div>

      <label className="field max-w-md">
        <span>Thêm tệp PDF</span>
        <input type="file" accept=".pdf,application/pdf" multiple onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
      </label>

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f, idx) => (
            <li key={`${f.name}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <span className="mr-2 font-mono text-xs text-slate-500">#{idx + 1}</span>
                <span className="font-medium text-slate-900">{f.name}</span>
                <span className="ml-2 text-xs text-slate-500">({formatBytes(f.size)})</span>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className="btn p-1.5" aria-label="Đưa lên" disabled={idx === 0} onClick={() => setFiles(p => moveItem(p, idx, idx - 1))}>
                  <ArrowUp size={14} />
                </button>
                <button type="button" className="btn p-1.5" aria-label="Đưa xuống" disabled={idx === files.length - 1} onClick={() => setFiles(p => moveItem(p, idx, idx + 1))}>
                  <ArrowDown size={14} />
                </button>
                <button type="button" className="btn p-1.5" aria-label="Xóa tệp" onClick={() => setFiles(p => p.filter((_, i) => i !== idx))}>
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {error && <p role="alert" className="error">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn primary" disabled={files.length < 2 || busy} onClick={() => void handleMerge()}>
          <Layers size={15} />
          {busy ? 'Đang ghép PDF…' : `Ghép ${files.length} tệp PDF`}
        </button>
        {result && (
          <button type="button" className="btn" onClick={() => triggerDownload(result.blob, result.name)}>
            <Download size={15} />
            Tải về ({result.pageCount} trang · {formatBytes(result.blob.size)})
          </button>
        )}
      </div>
    </section>
  );
}

function PdfToPngPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [scale, setScale] = useState(2);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [pages, setPages] = useState<{ page: number; blob: Blob; url: string; width: number; height: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      pages.forEach(p => URL.revokeObjectURL(p.url));
    };
  }, [pages]);

  async function handleConvert() {
    if (!file) return;
    setError('');
    setBusy(true);
    pages.forEach(p => URL.revokeObjectURL(p.url));
    setPages([]);
    setProgress({ done: 0, total: 0 });
    try {
      const buf = await file.arrayBuffer();
      const rendered = await pdfToPngs(buf, scale, (done, total) => setProgress({ done, total }));
      setPages(rendered.map(item => ({ ...item, url: URL.createObjectURL(item.blob) })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không chuyển được PDF sang PNG.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function handleDownloadZip() {
    if (!file || !pages.length) return;
    const zip = await packPngZip(pages, file.name);
    const base = file.name.replace(/\.pdf$/i, '') || 'trang-pdf';
    triggerDownload(zip, `${base}-png.zip`);
  }

  return (
    <section className="panel space-y-5 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-slate-900">Chuyển PDF sang ảnh PNG</h2>
        <p className="text-sm text-slate-600">Chuyển từng trang PDF thành ảnh PNG sắc nét ngay tại trình duyệt. Hỗ trợ tải lẻ từng trang hoặc đóng gói ZIP.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 max-w-2xl">
        <label className="field">
          <span>Chọn tệp PDF</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={e => {
              setError('');
              setFile(e.target.files?.[0] ?? null);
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

      {error && <p role="alert" className="error">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void handleConvert()}>
          <FileImage size={15} />
          {busy && progress?.total ? `Đang xuất trang ${progress.done}/${progress.total}…` : busy ? 'Đang xử lý…' : 'Chuyển sang PNG'}
        </button>
        {pages.length > 1 && (
          <button type="button" className="btn" onClick={() => void handleDownloadZip()}>
            <FileArchive size={15} />
            Tải tất cả ({pages.length} ảnh · ZIP)
          </button>
        )}
      </div>

      {pages.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pages.map(p => (
            <div key={p.page} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <img src={p.url} alt={`Trang ${p.page}`} className="max-h-56 w-full rounded border border-slate-200 bg-white object-contain" />
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Trang {p.page} ({p.width}×{p.height})</span>
                <button
                  type="button"
                  className="btn py-1 text-xs"
                  onClick={() => triggerDownload(p.blob, `${(file?.name.replace(/\.pdf$/i, '') || 'trang')}-trang-${p.page}.png`)}
                >
                  <Download size={13} /> Tải PNG
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ImagesToPdfPanel() {
  const [files, setFiles] = useState<File[]>([]);
  const [orientation, setOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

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
      setResult(out);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tạo được tệp PDF từ ảnh.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel space-y-5 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-slate-900">Chuyển nhiều ảnh thành 1 PDF chuẩn A4</h2>
        <p className="text-sm text-slate-600">Hỗ trợ PNG, JPG, JPEG, WebP. Ảnh được tự động căn vừa khổ A4 không cắt xén nội dung.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 max-w-2xl">
        <label className="field">
          <span>Thêm tệp ảnh</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e => { addImages(e.target.files); e.target.value = ''; }} />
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

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f, idx) => (
            <li key={`${f.name}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <span className="mr-2 font-mono text-xs text-slate-500">#{idx + 1}</span>
                <span className="font-medium text-slate-900">{f.name}</span>
                <span className="ml-2 text-xs text-slate-500">({formatBytes(f.size)})</span>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className="btn p-1.5" aria-label="Đưa lên" disabled={idx === 0} onClick={() => setFiles(p => moveItem(p, idx, idx - 1))}>
                  <ArrowUp size={14} />
                </button>
                <button type="button" className="btn p-1.5" aria-label="Đưa xuống" disabled={idx === files.length - 1} onClick={() => setFiles(p => moveItem(p, idx, idx + 1))}>
                  <ArrowDown size={14} />
                </button>
                <button type="button" className="btn p-1.5" aria-label="Xóa ảnh" onClick={() => setFiles(p => p.filter((_, i) => i !== idx))}>
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {error && <p role="alert" className="error">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn primary" disabled={!files.length || busy} onClick={() => void handleBuild()}>
          <FileText size={15} />
          {busy ? 'Đang tạo PDF…' : `Tạo PDF A4 (${files.length} ảnh)`}
        </button>
        {result && (
          <button type="button" className="btn" onClick={() => triggerDownload(result.blob, 'anh-sang-pdf-a4.pdf')}>
            <Download size={15} />
            Tải PDF ({result.pageCount} trang · {formatBytes(result.blob.size)})
          </button>
        )}
      </div>
    </section>
  );
}

function CompressPdfPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [preset, setPreset] = useState<CompressPreset>('medium');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; pageCount: number; originalSize: number; compressedSize: number } | null>(null);

  async function handleCompress() {
    if (!file) return;
    setError('');
    setResult(null);
    setBusy(true);
    setProgress({ done: 0, total: 0 });
    try {
      const buf = await file.arrayBuffer();
      const out = await compressPdf(buf, preset, (done, total) => setProgress({ done, total }));
      setResult(out);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không nén được tệp PDF.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const savedPercent = result
    ? Math.round(((result.originalSize - result.compressedSize) / Math.max(1, result.originalSize)) * 100)
    : 0;

  return (
    <section className="panel space-y-5 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-slate-900">Nén giảm dung lượng PDF</h2>
        <p className="text-sm text-slate-600">
          Dựng lại từng trang ở mức nén phù hợp để giảm dung lượng khi gửi qua email/cổng thuế.
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
        <span>Lưu ý: Phương pháp nén bằng dựng lại trang sẽ làm phẳng lớp chọn chữ và mất chữ ký số điện tử sẵn có trên tệp gốc (nếu có).</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 max-w-2xl">
        <label className="field">
          <span>Chọn tệp PDF</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={e => {
              setError('');
              setResult(null);
              setFile(e.target.files?.[0] ?? null);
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

      {error && <p role="alert" className="error">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void handleCompress()}>
          <Minimize2 size={15} />
          {busy && progress?.total ? `Đang nén trang ${progress.done}/${progress.total}…` : busy ? 'Đang nén…' : 'Nén PDF'}
        </button>
      </div>

      {result && file && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="flex flex-wrap gap-6 tabular-nums">
            <div><span className="text-slate-500">Dung lượng gốc:</span> <strong>{formatBytes(result.originalSize)}</strong></div>
            <div><span className="text-slate-500">Sau nén ({result.pageCount} trang):</span> <strong>{formatBytes(result.compressedSize)}</strong></div>
            <div>
              <span className="text-slate-500">Chênh lệch:</span>{' '}
              <strong className={savedPercent > 0 ? 'text-emerald-700' : 'text-amber-700'}>
                {savedPercent > 0 ? `Giảm ${savedPercent}%` : `Lớn hơn ${Math.abs(savedPercent)}%`}
              </strong>
            </div>
          </div>

          {result.compressedSize >= result.originalSize ? (
            <p className="text-xs font-medium text-amber-800">
              Tệp gốc đã được tối ưu sẵn nên bản nén không nhỏ hơn. Bạn nên giữ nguyên tệp gốc thay vì tải bản nén.
            </p>
          ) : (
            <button
              type="button"
              className="btn primary"
              onClick={() => triggerDownload(result.blob, `${file.name.replace(/\.pdf$/i, '')}-nen.pdf`)}
            >
              <Download size={15} />
              Tải bản đã nén ({formatBytes(result.compressedSize)})
            </button>
          )}
        </div>
      )}
    </section>
  );
}

const wordPrintPage = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'">
<style>body{margin:0}a{pointer-events:none}
@page{size:A4;margin:0}
@media print{.docx-wrapper{display:block!important;padding:0!important;background:white!important}
section.docx{box-shadow:none!important;margin:0!important;break-after:page}section.docx:last-child{break-after:auto}}</style><body></body>`;

function WordToPdfPanel() {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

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
    setStatus('Đang dựng bản xem trước A4…');
    setFile(selected);
  }

  return (
    <section className="panel space-y-5 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-slate-900">Chuyển Word (.docx) sang PDF khổ A4</h2>
        <p className="text-sm text-slate-600">
          Dựng bố cục chuẩn A4 giữ nguyên font tiếng Việt và bảng biểu, sau đó chọn <strong>In / Lưu PDF A4</strong> để lưu thành tệp PDF.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="field max-w-md flex-1">
          <span>Chọn tệp Word (.docx)</span>
          <input type="file" accept=".docx,.doc,.odt" onChange={e => handleSelect(e.target.files?.[0] ?? null)} />
        </label>
        {file && !status && !error && (
          <button type="button" className="btn primary" onClick={() => frameRef.current?.contentWindow?.print()}>
            <Printer size={15} />
            In / Lưu PDF A4
          </button>
        )}
      </div>

      {error && <p role="alert" className="error">{error}</p>}
      {status && <p role="status" className="text-sm text-slate-600">{status}</p>}

      {file && (
        <iframe
          key={file.name + '-' + file.size + '-' + file.lastModified}
          ref={frameRef}
          title="Xem trước Word để lưu PDF"
          className="h-[68vh] w-full rounded-lg border border-slate-200"
          sandbox="allow-same-origin allow-modals"
          srcDoc={wordPrintPage}
          onLoad={async e => {
            const doc = e.currentTarget.contentDocument;
            if (!doc?.body || doc.body.dataset.started) return;
            doc.body.dataset.started = '1';
            try {
              const buf = await file.arrayBuffer();
              await renderAsync(buf, doc.body, doc.head, { renderAltChunks: false, useBase64URL: true });
              if (!doc.querySelector('section.docx')) throw new Error();
              doc.querySelectorAll('a').forEach(a => a.removeAttribute('href'));
              await doc.fonts.ready;
              setStatus('');
            } catch {
              setStatus('');
              setError('Không đọc được bố cục tệp Word này. Kiểm tra lại tệp .docx.');
            }
          }}
        />
      )}
    </section>
  );
}

function RemoteSignPanel() {
  const health = useQuery({
    queryKey: ['signing-health'],
    queryFn: () => apiFetch<{ module: string; status: string }>('/signing/health'),
  });

  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Ký số USB Token &amp; Liên kết ký từ xa</h2>
          <p className="text-sm text-slate-600">Chức năng SIGN-001 và SIGN-002 chờ chốt nhà cung cấp chữ ký số trước khi tích hợp.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded bg-[#EDF2F7] px-2.5 py-1 text-xs font-semibold text-[#1E3A5F]">
          <PenTool size={13} />
          Backend: {health.isPending ? 'Đang kiểm tra…' : health.isError ? 'Lỗi kết nối' : (health.data?.status ?? 'READY')}
        </span>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Các thông tin cần chốt trước khi tích hợp ký số thật:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Nhà cung cấp chữ ký số (VNPT-CA, Viettel-CA, BKAV, MISA...) và phương thức ký (USB Token qua plugin cục bộ hay Remote Signing API).</li>
          <li>Cơ chế xác thực người ký khi mở liên kết ký từ xa (`signing_links`) và thời hạn hiệu lực link (TTL).</li>
          <li>Định dạng trả về bản PDF đã ký và lưu trữ lại trên MinIO.</li>
        </ul>
      </div>
    </section>
  );
}
