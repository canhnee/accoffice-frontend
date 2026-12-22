import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { apiFetch, ApiError } from '@/shared/api/httpClient';
import { AiQuotaStatus } from './AiQuotaStatus';
import { quotaErrorMessage } from './quota';
import { notifyAiUsageChanged, useAiUsage } from './useAiUsage';

import { types, labels, type Extraction } from './documentFields';
import { DocumentQuestions, DocumentChecks } from './OcrReview';
import { useDocumentTransfer } from './DocumentTransfer';

const FileAnalysis = lazy(() => import('./FileAnalysis').then(module => ({ default: module.FileAnalysis })));

export function ChatOcr({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" title="Đọc chứng từ" aria-label="Đọc chứng từ" disabled={disabled}
      onClick={() => setOpen(true)} className="rounded-lg p-2 text-sky-800 hover:bg-sky-50 disabled:opacity-40">
      <Paperclip size={18}/>
    </button>
    {open && <Review onClose={() => setOpen(false)}/>}
  </>;
}

function Review({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const usage = useAiUsage();
  const [analysis, setAnalysis] = useState(false);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [kind, setKind] = useState('AUTO_DOCUMENT');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Extraction>();
  const transfer = useDocumentTransfer();

  useEffect(() => {
    dialog.current?.showModal();
    return () => request.current?.abort();
  }, []);
  useEffect(() => {
    const url = file ? URL.createObjectURL(file) : '';
    setPreview(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [file]);

  function reset() {
    request.current?.abort();
    setConsent(false);
    setBusy(false);
    setResult(undefined);
    setError('');
  }

  async function read() {
    if (!file || !consent || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    const form = new FormData();
    form.append('files', file);
    form.append('request', new Blob([JSON.stringify({ documentType: kind, consent, requestId: crypto.randomUUID() })],
      { type: 'application/json' }));
    try {
      const data = await apiFetch<Extraction>('/ai/ocr', { method: 'POST', body: form, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!Object.hasOwn(types, data.documentType) || !data.fields) throw new Error('Hãy chọn loại chứng từ và thử lại.');
      setResult(data);
    } catch (e) {
      if (!controller.signal.aborted) setError(quotaErrorMessage(e instanceof ApiError ? e.code : undefined,
        e instanceof Error ? e.message : 'Không đọc được chứng từ.'));
    } finally {
      if (!controller.signal.aborted) { setBusy(false); setConsent(false); }
      notifyAiUsageChanged();
    }
  }

  return <dialog ref={dialog} onClose={onClose} aria-label="Đọc chứng từ"
    className="m-auto max-h-[90dvh] w-[min(46rem,94vw)] overflow-auto rounded-2xl bg-white text-sm text-slate-800 shadow-xl backdrop:bg-slate-950/40">
    <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-4 py-3">
      <h2 className="font-semibold">Đọc chứng từ</h2>
      {!analysis && <AiQuotaStatus query={usage} kind="ocr" compact/>}
      <button type="button" aria-label="Đóng chứng từ" className="p-1" onClick={onClose}><X size={18}/></button>
    </header>
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="Cách đọc tài liệu">
        {['OCR chứng từ', 'Phân tích tệp'].map((label, index) => <button key={label} type="button"
          className="flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-sky-900 aria-pressed:shadow-sm"
          aria-pressed={analysis === Boolean(index)} onClick={() => {
            if (analysis === Boolean(index)) return;
            reset();
            setFile(undefined);
            setAnalysis(Boolean(index));
          }}>{label}</button>)}
      </div>
      {analysis ? <Suspense fallback={<p role="status">Đang mở trình đọc tệp…</p>}><FileAnalysis /></Suspense> : <>
      <p className="text-xs text-slate-600">Chọn một ảnh hoặc PDF. Kết quả chỉ hiển thị ở đây và sẽ mất khi đóng.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <select className="rounded-lg border p-2" aria-label="Loại chứng từ" value={kind}
          onChange={e => { reset(); setKind(e.target.value); }}>
          <option value="AUTO_DOCUMENT">Tự nhận diện</option>
          {Object.entries(types).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="file" aria-label="Chọn chứng từ" accept=".pdf,.png,.jpg,.jpeg,.webp"
          className="min-w-0 max-w-full self-center file:mr-2 file:rounded file:bg-sky-50 file:p-2"
          onChange={e => {
            reset();
            const selected = e.target.files?.[0];
            if (selected && !['image/jpeg','image/png','image/webp','application/pdf'].includes(selected.type)) {
              setFile(undefined); setError('Chọn tệp PNG, JPEG, WebP hoặc PDF.'); e.target.value = ''; return;
            }
            setFile(selected);
          }}/>
      </div>
      {preview && file && (file.type === 'application/pdf'
        ? <iframe title="Xem trước PDF" src={preview} className="h-52 w-full"/>
        : <img alt="Xem trước chứng từ" src={preview} className="mx-auto max-h-48 max-w-full object-contain"/>)}
      {!result && <>
        <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" disabled={!file || busy}
          checked={consent} onChange={e => setConsent(e.target.checked)}/>Tôi đồng ý gửi chứng từ này đến dịch vụ AI bên ngoài để đọc một lần.</label>
        <button type="button" disabled={!file || !consent || busy} className="btn primary" onClick={read}>
          {busy ? 'Đang đọc…' : 'Phân tích chứng từ'}
        </button>
      </>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {result && <>
        <h3 className="font-semibold">{types[result.documentType]} · Đối chiếu với bản gốc</h3>
        <dl className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
          {Object.entries(labels[result.documentType]).map(([key,label]) =>
            <div key={key}><dt className="text-xs text-slate-500">{label}</dt>
              <dd className="break-words">{result.fields[key] || 'Không đọc được'}</dd></div>)}
        </dl>
        <DocumentQuestions result={result}/>
        <DocumentChecks result={result}/>
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs text-slate-600">Chuyển các trường đã đọc sang Biểu mẫu để xem trước. Không chuyển tệp gốc. Dữ liệu chờ điền tự xóa sau 5 phút hoặc khi rời trang.</p>
          <button type="button" className="btn primary" onClick={() => { transfer.send(result); onClose(); }}>
            Chuyển sang Biểu mẫu
          </button>
        </div>
      </>}
      </>}
    </div>
  </dialog>;
}
