import { useState } from 'react';
import { apiFetch, ApiError } from '@/shared/api/httpClient';
import { labels, type Extraction } from './documentFields';
import { askDocument, fold, type Turn } from './documentQuestions';
import { invoiceChecks } from './documentChecks';

export function DocumentQuestions({ result }: { result: Extraction }) {
  const [history, setHistory] = useState<Turn[]>([]);
  return <section className="space-y-2">
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">Hỏi về chứng từ</h3>
      {history.length > 0 && <button type="button" className="text-xs text-sky-800" onClick={() => setHistory([])}>Xóa lượt hỏi</button>}
    </div>
    <p className="text-xs text-slate-600">Chỉ dùng các trường đã đọc trên máy. Giữ 10 lượt gần nhất đến khi đóng.</p>
    <div aria-live="polite" className="space-y-2">
      {history.map(({question,reply},i) => <div key={i} className="break-words rounded-lg bg-sky-50 p-2">
        <p className="text-xs text-slate-600">{question}</p>
        <p className="whitespace-pre-line text-sky-900">{reply}</p>
      </div>)}
    </div>
    <form className="flex gap-2" onSubmit={e => {
      e.preventDefault();
      const input = e.currentTarget.elements.namedItem('question') as HTMLInputElement;
      const question = input.value.trim();
      if (!question) return;
      setHistory(old => [...old.slice(-9), askDocument(result, question, old.at(-1)?.topic)]);
      input.value = '';
      input.focus();
    }}>
      <input name="question" required maxLength={500} autoComplete="off" aria-label="Hỏi theo trường"
        placeholder="Hỏi về thông tin vừa đọc" className="min-w-0 flex-1 rounded-lg border p-2"/>
      <button className="btn">Hỏi</button>
    </form>
  </section>;
}

type Company = { mst?: string; name?: string; address?: string; status?: string; source?: string };
function CompareCompany({ label, code, name }: { label: string; code: string; name?: string }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  if (!code || !/^\d{10}(-\d{3})?$/.test(code)) return <p className="text-xs text-amber-800">{label} · {code ? 'Sai định dạng mã doanh nghiệp' : 'Thiếu mã'}</p>;
  async function lookup() {
    setBusy(true);
    setNotice('');
    try {
      const biz = await apiFetch<Company>('/tax/mst/' + code);
      const sameCode = biz.mst === code;
      const sameName = name?.trim() && biz.name?.trim() && sameCode;
      setNotice([
        biz.source === 'cache' ? 'VietQR (bộ nhớ đệm)' : 'VietQR',
        !biz.mst ? 'Thiếu MST trả về' : sameCode ? 'MST khớp' : 'MST khác chứng từ: ' + biz.mst,
        !sameName ? 'Chưa đủ dữ liệu đối chiếu tên' :
          fold(name!) === fold(biz.name!) ? 'Tên khớp khi bỏ dấu và dấu câu' : 'Tên khác chứng từ, cần kiểm tra',
        biz.name, biz.address, biz.status,
      ].filter(Boolean).join(' · '));
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Chưa tra được doanh nghiệp. Vui lòng thử lại.');
    } finally { setBusy(false); }
  }
  return <div className="space-y-1">
    <button type="button" disabled={busy} className="btn h-auto max-w-full whitespace-normal" onClick={lookup}>Tra VietQR · {label} {code}</button>
    <p role="status" className="break-words text-xs">{busy ? 'Đang tra cứu…' : notice}</p>
  </div>;
}

const owners: Record<string, string> = { sellerTaxId: 'sellerName', buyerTaxId: 'buyerName', partyATaxId: 'partyA', partyBTaxId: 'partyB', mst: 'companyName' };

export function DocumentChecks({ result }: { result: Extraction }) {
  const [rate, setRate] = useState('');
  const fields = result.fields;
  const codes = Object.keys(labels[result.documentType]).filter(key => Object.hasOwn(owners,key));
  if (!codes.length) return null;
  return <section className="space-y-2 rounded-xl border p-3">
    <h3 className="font-semibold">Đối chiếu chứng từ</h3>
    {result.documentType === 'INVOICE' && <>
      <label className="block text-xs">Thuế suất trên hóa đơn một mức (VND)
        <select className="mt-1 block w-full rounded-lg border p-2" value={rate} onChange={e => setRate(e.target.value)}>
          <option value="">Chỉ kiểm tra tổng thanh toán</option>
          {[0,5,8,10].map(r => <option key={r} value={r}>{r}%</option>)}
        </select>
      </label>
      <ul className="list-disc space-y-1 pl-4 text-sm">
        {invoiceChecks(fields,rate === '' ? null : Number(rate)).map(line => <li key={line}>{line}</li>)}
      </ul>
      <p className="text-xs text-slate-600">Kiểm tra tiền trước thuế cộng VAT. Đối chiếu bản gốc nếu có phí, giảm giá hoặc nhiều mức thuế.</p>
    </>}
    <p className="text-xs text-slate-600">Chỉ bấm tra khi đã kiểm tra đây là MST doanh nghiệp. Chỉ gửi mã đã chọn tới VietQR. Có thể dùng dữ liệu lưu đệm 24 giờ.</p>
    {codes.map(key => <CompareCompany key={JSON.stringify([key, fields[key], fields[owners[key]]])}
      code={fields[key]?.trim() || ''} name={fields[owners[key]]} label={labels[result.documentType][key]}/>)}
  </section>;
}
