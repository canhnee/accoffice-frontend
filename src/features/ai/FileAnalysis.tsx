import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  FileSpreadsheet,
  FileText,
  FileUp,
  LoaderCircle,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  analyzeFile,
  answerQuestion,
  compareFiles,
  normalizeVietnamese,
  searchEntries,
  type AnalyzedFile,
  type FileKind,
  type SearchHit,
} from './fileReader';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 2;
const ACCEPTED_FILES = '.xlsx,.docx,.pdf,.txt,.text';
const KIND_LABELS: Record<FileKind, string> = {
  xlsx: 'Bảng tính XLSX',
  docx: 'Tài liệu DOCX',
  pdf: 'Tài liệu PDF',
  text: 'Văn bản TXT',
};

function formatBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);
}

function ResultList({ hits }: { hits: SearchHit[] }) {
  if (!hits.length) return <p className="text-sm text-slate-500">Chưa có kết quả phù hợp.</p>;
  return (
    <ol className="max-h-80 space-y-2 overflow-auto">
      {hits.slice(0, 50).map((hit, index) => (
        <li key={`${hit.fileName}-${hit.position}-${index}`} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
          <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-sky-800">
            <span className="max-w-full break-all">{hit.fileName}</span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="break-words text-slate-600">{hit.position}</span>
          </div>
          <p className="break-words text-sm leading-5 text-slate-800">{hit.text}</p>
        </li>
      ))}
      {hits.length > 50 && (
        <li className="px-1 text-xs text-slate-500">Đang hiển thị 50 trên {hits.length} kết quả.</li>
      )}
    </ol>
  );
}

function FileCard({ file }: { file: AnalyzedFile }) {
  const Icon = file.kind === 'xlsx' ? FileSpreadsheet : FileText;
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 rounded-lg bg-sky-50 p-2 text-sky-800" aria-hidden="true">
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-all font-semibold text-slate-900">{file.name}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{KIND_LABELS[file.kind]}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-4">
            <span>{formatNumber(file.wordCount)} từ</span>
            {file.kind === 'xlsx' && <span>{formatNumber(file.rowCount)} dòng</span>}
            {file.kind === 'pdf' && <span>{formatNumber(file.pageCount)} trang</span>}
            {file.kind === 'docx' && <span>{formatNumber(file.paragraphCount)} đoạn</span>}
            {file.kind === 'text' && <span>{formatNumber(file.lineCount)} dòng</span>}
          </div>
        </div>
      </div>
      {file.notes.map(note => (
        <p key={note} className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
          {note}
        </p>
      ))}
      {file.truncated && (
        <p className="mt-2 text-xs text-amber-800">Chỉ đọc được một phần tệp. Số liệu bên dưới chỉ áp dụng cho phần đã đọc.</p>
      )}
      {file.sheets.map(sheet => (
        <section key={sheet.name} className="mt-4 border-t border-slate-100 pt-3">
          <h4 className="break-words text-sm font-medium text-slate-800">
            {sheet.name} <span className="font-normal text-slate-500">· {sheet.rows.length} dòng dữ liệu</span>
          </h4>
          {sheet.totals.length > 0 && (
            <dl className="mt-2 grid min-w-0 gap-2 sm:grid-cols-2">
              {sheet.totals.map((total, index) => (
                <div key={`${total.header}-${index}`} className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
                  <dt className="break-words text-xs text-slate-500">Tổng · {total.header}</dt>
                  <dd className="break-words text-sm font-semibold text-slate-800">{formatNumber(total.value)}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      ))}
    </article>
  );
}

function Comparison({ files }: { files: AnalyzedFile[] }) {
  const [first, second] = files;
  if (!first || !second) return null;
  const comparison = useMemo(() => compareFiles(first, second), [first, second]);
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4" aria-label="So sánh hai tệp">
      <div className="flex items-center gap-2">
        <ArrowLeftRight size={17} className="shrink-0 text-sky-800" aria-hidden="true" />
        <h3 className="font-semibold text-slate-900">Đối chiếu hai tệp</h3>
      </div>
      <p className="break-words text-xs text-slate-600">
        {first.name} <span aria-hidden="true">↔</span> {second.name}
      </p>
      <p className="text-xs text-slate-600">So sánh các nội dung khác nhau, bỏ qua dấu, chữ hoa và các dòng lặp.</p>
      {comparison.totals.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium text-slate-800">Tổng theo tên cột trên tất cả trang tính</h4>
          {comparison.totals.map(total => (
            <div key={normalizeVietnamese(total.header)} className="grid min-w-0 gap-1 rounded-lg bg-white p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <span className="break-words text-sm font-medium text-slate-800">{total.header}</span>
              <span className={`break-words text-xs ${total.matches ? 'text-emerald-800' : 'text-amber-800'}`}>
                {formatNumber(total.first)} · {formatNumber(total.second)} {total.matches ? '— khớp' : '— khác'}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <ComparisonGroup
          title={`Nội dung khớp (${comparison.matches.length})`}
          values={comparison.matches.map(match => ({
            text: match.text,
            position: `${first.name} · ${match.firstPosition} ↔ ${second.name} · ${match.secondPosition}`,
          }))}
        />
        <ComparisonGroup title={`Chỉ có ở ${first.name} (${comparison.onlyInFirst.length})`} values={comparison.onlyInFirst} />
        <ComparisonGroup title={`Chỉ có ở ${second.name} (${comparison.onlyInSecond.length})`} values={comparison.onlyInSecond} />
      </div>
      {!comparison.matches.length && !comparison.onlyInFirst.length && !comparison.onlyInSecond.length && !comparison.totals.length && (
        <p className="text-xs text-slate-600">Chưa có đoạn văn hoặc cột số để đối chiếu.</p>
      )}
    </section>
  );
}

function ComparisonGroup({
  title,
  values,
}: {
  title: string;
  values: Array<{ text: string; position: string }>;
}) {
  return (
    <div className="min-w-0 rounded-lg bg-white p-3">
      <h4 className="break-words text-xs font-semibold text-slate-700">{title}</h4>
      {values.length > 0 ? (
        <ul className="mt-2 max-h-40 space-y-2 overflow-auto">
          {values.slice(0, 15).map((value, index) => (
            <li key={`${index}-${value.position}`} className="break-words text-xs leading-5 text-slate-600">
              <span className="mb-0.5 block font-medium text-slate-500">{value.position}</span>{value.text}
            </li>
          ))}
          {values.length > 15 && <li className="text-xs text-slate-500">Còn {values.length - 15} mục.</li>}
        </ul>
      ) : <p className="mt-2 text-xs text-slate-500">Không có.</p>}
    </div>
  );
}

export function FileAnalysis() {
  const inputRef = useRef<HTMLInputElement>(null);
  const generationRef = useRef(0);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [analyses, setAnalyses] = useState<AnalyzedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [question, setQuestion] = useState('');
  const [questionResult, setQuestionResult] = useState<ReturnType<typeof answerQuestion>>();

  useEffect(() => () => { generationRef.current += 1; }, []);

  function invalidateRead(): void {
    generationRef.current += 1;
    setBusy(false);
  }

  function chooseFiles(files: FileList | null): void {
    invalidateRead();
    setAnalyses([]);
    setQuestionResult(undefined);
    setError('');
    setQuestion('');
    setSearch('');
    const list = Array.from(files ?? []);
    if (list.length > MAX_FILES) {
      setSelectedFiles([]);
      setError('Chỉ chọn tối đa 2 tệp mỗi lần.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    const oversized = list.find(file => file.size > MAX_FILE_BYTES);
    if (oversized) {
      setSelectedFiles([]);
      setError(`“${oversized.name}” vượt giới hạn 5 MB.`);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    const unsupported = list.find(file => !/\.(xlsx|docx|pdf|txt|text)$/iu.test(file.name));
    if (unsupported) {
      setSelectedFiles([]);
      setError(`“${unsupported.name}” không đúng định dạng. Chọn XLSX, DOCX, PDF hoặc TXT.`);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setSelectedFiles(list);
  }

  function reset(): void {
    invalidateRead();
    setSelectedFiles([]);
    setAnalyses([]);
    setSearch('');
    setQuestion('');
    setQuestionResult(undefined);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  }

  async function analyze(): Promise<void> {
    if (selectedFiles.length < 1 || selectedFiles.length > MAX_FILES || busy) return;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    setBusy(true);
    setError('');
    setAnalyses([]);
    setQuestionResult(undefined);
    try {
      const results: AnalyzedFile[] = [];
      for (const file of selectedFiles) {
        const result = await analyzeFile(file, { isCurrent: () => generationRef.current === generation });
        if (generationRef.current !== generation) return;
        results.push(result);
      }
      setAnalyses(results);
    } catch (reason) {
      if (generationRef.current === generation) {
        setError(reason instanceof Error ? reason.message : 'Không thể phân tích tệp. Hãy thử tệp khác.');
      }
    } finally {
      if (generationRef.current === generation) setBusy(false);
    }
  }

  function askQuestion(): void {
    setQuestionResult(answerQuestion(question, analyses));
  }

  const hits = useMemo(() => searchEntries(analyses, search), [analyses, search]);

  return (
    <section className="min-w-0 space-y-4 text-sm text-slate-800 [overflow-wrap:anywhere]">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-slate-950">Phân tích tệp</h2>
          <p className="mt-1 max-w-2xl text-sm leading-5 text-slate-600">
            Đọc XLSX, DOCX, PDF có chữ và TXT ngay trên thiết bị. Không gửi tệp lên mạng hoặc lưu lại.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
          <ShieldCheck size={14} aria-hidden="true" /> Xử lý cục bộ
        </span>
      </header>

      <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 sm:p-4">
        <label htmlFor="file-analysis-input" className="block font-medium text-slate-800">
          Chọn 1 hoặc 2 tệp · tối đa 5 MB mỗi tệp
        </label>
        <input
          ref={inputRef}
          id="file-analysis-input"
          type="file"
          multiple
          accept={ACCEPTED_FILES}
          disabled={busy}
          onChange={event => chooseFiles(event.currentTarget.files)}
          className="block w-full min-w-0 text-sm text-slate-700 file:mr-2 file:max-w-full file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:font-medium file:text-slate-800 file:shadow-sm hover:file:bg-sky-50 disabled:opacity-60"
        />
        {selectedFiles.length > 0 && (
          <ul className="space-y-1 text-xs text-slate-600">
            {selectedFiles.map(file => (
              <li key={`${file.name}-${file.lastModified}`} className="flex min-w-0 items-center gap-2">
                <FileText size={14} className="shrink-0 text-sky-800" aria-hidden="true" />
                <span className="min-w-0 break-all">{file.name}</span>
                <span className="shrink-0 text-slate-500">{formatBytes(file.size)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={selectedFiles.length === 0 || busy}
            onClick={() => void analyze()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-sky-800 px-4 py-2 font-medium text-white transition-colors hover:bg-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <FileUp size={16} aria-hidden="true" />}
            {busy ? 'Đang phân tích…' : 'Đọc tệp'}
          </button>
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2"
          >
            <RotateCcw size={15} aria-hidden="true" /> Đặt lại
          </button>
        </div>
        {busy && (
          <p role="status" aria-live="polite" className="text-xs text-sky-900">
            Đang đọc trong trình duyệt. Có thể đặt lại để dừng và bỏ kết quả của lượt này.
          </p>
        )}
      </div>

      {error && <p role="alert" className="break-words rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {analyses.length > 0 && (
        <>
          <section className="space-y-3" aria-label="Tóm tắt tệp đã phân tích">
            <h3 className="font-semibold text-slate-900">Kết quả đọc</h3>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              {analyses.map(file => <FileCard key={`${file.name}-${file.kind}`} file={file} />)}
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
            <div className="flex items-center gap-2">
              <Search size={17} className="shrink-0 text-sky-800" aria-hidden="true" />
              <h3 className="font-semibold text-slate-900">Tìm trong nội dung</h3>
            </div>
            <label htmlFor="file-analysis-search" className="sr-only">Từ khóa tìm kiếm</label>
            <input
              id="file-analysis-search"
              type="search"
              value={search}
              onChange={event => setSearch(event.currentTarget.value)}
              placeholder="Nhập từ khóa, không phân biệt dấu…"
              className="min-h-10 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none placeholder:text-slate-400 focus:border-sky-700 focus:ring-2 focus:ring-sky-700/20"
            />
            {search.trim() && <ResultList hits={hits} />}
          </section>

          <section className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
            <h3 className="font-semibold text-slate-900">Hỏi về tệp</h3>
            <p className="text-xs leading-5 text-slate-600">Câu trả lời dựa trên nội dung đã trích xuất, không dùng dịch vụ AI hay mạng.</p>
            <form
              className="flex min-w-0 flex-col gap-2 sm:flex-row"
              onSubmit={event => { event.preventDefault(); askQuestion(); }}
            >
              <label htmlFor="file-analysis-question" className="sr-only">Câu hỏi về nội dung và số liệu</label>
              <input
                id="file-analysis-question"
                value={question}
                onChange={event => setQuestion(event.currentTarget.value)}
                placeholder="Có bao nhiêu dòng? Tổng doanh thu là bao nhiêu?"
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none placeholder:text-slate-400 focus:border-sky-700 focus:ring-2 focus:ring-sky-700/20"
              />
              <button
                type="submit"
                disabled={!question.trim()}
                className="min-h-10 shrink-0 rounded-lg bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Trả lời
              </button>
            </form>
            {questionResult && (
              <div className="space-y-2 rounded-lg bg-sky-50 p-3" aria-live="polite">
                <p className="break-words text-sm leading-5 text-sky-950">{questionResult.answer}</p>
                {questionResult.evidence.length > 0 && <ResultList hits={questionResult.evidence} />}
              </div>
            )}
          </section>
          {analyses.length === 2 && <Comparison files={analyses} />}
        </>
      )}
    </section>
  );
}
