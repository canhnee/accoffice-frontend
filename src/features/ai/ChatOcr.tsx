import { useEffect, useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { apiFetch, ApiError } from '@/shared/api/httpClient';
import { AiQuotaStatus } from './AiQuotaStatus';
import { quotaErrorMessage } from './quota';
import { notifyAiUsageChanged, useAiUsage } from './useAiUsage';

const types = {
  INVOICE: 'Hóa đơn', CONTRACT: 'Hợp đồng',
  BUSINESS_LICENSE: 'Đăng ký doanh nghiệp', IDENTITY_CARD: 'Giấy tờ tùy thân',
};
type Kind = keyof typeof types;
type Extraction = { documentType: Kind; fields: Record<string, string> };
const labels: Record<Kind, Record<string, string>> = {
  INVOICE: {
    invoiceNumber: 'Số hóa đơn', invoiceSeries: 'Ký hiệu', invoiceDate: 'Ngày hóa đơn',
    sellerName: 'Người bán', sellerTaxId: 'MST người bán', buyerName: 'Người mua',
    buyerTaxId: 'MST người mua', subtotal: 'Tiền trước thuế', vatAmount: 'Tiền VAT', totalAmount: 'Tổng thanh toán',
  },
  CONTRACT: {
    contractNumber: 'Số hợp đồng', contractDate: 'Ngày ký', partyA: 'Bên A', partyATaxId: 'MST bên A',
    partyB: 'Bên B', partyBTaxId: 'MST bên B', value: 'Giá trị hợp đồng', startDate: 'Ngày bắt đầu', endDate: 'Ngày kết thúc',
  },
  BUSINESS_LICENSE: {
    companyName: 'Tên doanh nghiệp', mst: 'MST', address: 'Địa chỉ', representative: 'Người đại diện',
    position: 'Chức vụ', phone: 'Điện thoại', email: 'Email',
  },
  IDENTITY_CARD: {
    idNumber: 'Số giấy tờ', dateOfBirth: 'Ngày sinh', issueDate: 'Ngày cấp', issuePlace: 'Nơi cấp',
    permanentAddress: 'Thường trú',
  },
};

function answer(result: Extraction, question: string) {
  const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
  const q = fold(question).replace(/ma so thue/g, 'mst').replace(/ban hang/g, 'ban')
    .replace(/(?:cong ty|don vi|ben) (ban|mua)/g, 'nguoi $1').replace(/thue gtgt/g, 'vat');
  const entries = Object.entries(labels[result.documentType]);
  if (q.includes('mst') && /tra cuu|tra mst/.test(q) && result.documentType !== 'IDENTITY_CARD')
    return 'Kiểm tra mã và bấm Tra VietQR bên dưới cho đúng doanh nghiệp.';
  const matches = entries.filter(([key, label]) => {
    const name = fold(label);

    if (q.includes('mst')) {
      if (key === 'mst') return true;
      if (key.endsWith('TaxId')) return !/ban|mua|ben a|ben b/.test(q) || q.includes(name.replace('mst ', '').replace('nguoi ', ''));
      return false;
    }
    if ((' ' + q + ' ').includes(' ' + name + ' ')) return true;
    return (key === 'vatAmount' && /\bvat\b/.test(q)) ||
      (key === 'totalAmount' && /tong tien|tong cong/.test(q)) ||
      (key === 'idNumber' && /cccd|can cuoc/.test(q));
  });
  const ids = matches.filter(([key]) => key.endsWith('TaxId'));
  const fields = ids.length ? ids : matches;
  if (!fields.length) return 'Hãy hỏi theo tên trường trong bảng, ví dụ “' + entries[0][1] + ' là gì?”.';
  return fields.map(([key, label]) => label + ' · ' + (result.fields[key] || 'Không đọc được')).join('\n');
}

function BusinessLookup({ result }: { result: Extraction }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const codes = Object.entries(labels[result.documentType])
    .filter(([key]) => key === 'mst' || key.endsWith('TaxId'))
    .map(([key, label]) => ({ label, code: result.fields[key]?.trim() }))
    .filter(({ code }) => /^\d{10}(-\d{3})?$/.test(code));
  if (!codes.length) return null;

  async function lookup(code: string) {
    setBusy(true);
    setNotice('');
    try {
      const biz = await apiFetch<{ name: string; address: string; status: string }>('/tax/mst/' + code);
      setNotice([code, biz.name, biz.address, biz.status].filter(Boolean).join(' · '));
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Chưa tra được doanh nghiệp. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-2 border-t pt-3">
    <p className="text-xs text-slate-600">Kiểm tra MST doanh nghiệp trước khi bấm tra. Chỉ mã đã chọn được gửi tới VietQR. Hệ thống có thể dùng kết quả lưu đệm trong 24 giờ.</p>
    {codes.map(({ label, code }) => <button key={label} type="button" disabled={busy}
      className="btn mr-2 flex-wrap" onClick={() => lookup(code)}>Tra VietQR · {label} {code}</button>)}
    <p role="status" className="break-words">{busy ? 'Đang tra cứu…' : notice}</p>
  </section>;
}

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
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [kind, setKind] = useState('AUTO_DOCUMENT');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Extraction>();
  const [reply, setReply] = useState('');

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
    setReply('');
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
      <AiQuotaStatus query={usage} kind="ocr" compact/>
      <button type="button" aria-label="Đóng chứng từ" className="p-1" onClick={onClose}><X size={18}/></button>
    </header>
    <div className="space-y-3 p-4">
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
        <form className="flex gap-2" onSubmit={e => {
          e.preventDefault();
          setReply(answer(result, String(new FormData(e.currentTarget).get('question'))));
        }}>
          <input name="question" required autoComplete="off" aria-label="Hỏi theo trường" placeholder="Hỏi theo tên trường vừa đọc"
            className="min-w-0 flex-1 rounded-lg border p-2"/>
          <button className="btn">Hỏi</button>
        </form>
        {reply && <p role="status" className="whitespace-pre-line break-words text-sky-900">{reply}</p>}
        <BusinessLookup result={result}/>
      </>}
    </div>
  </dialog>;
}
