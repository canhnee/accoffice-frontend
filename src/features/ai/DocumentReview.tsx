import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, post } from '@/shared/api/httpClient';

type Approval = { version: string; family: string; validFrom: string; validUntil: string | null };
export type Source = Partial<Approval> & { id: number; title: string; version: string; ambiguous: boolean };
type Result = {
  document: Source;
  checkedAt: string;
  passages: { id: number; number: number; heading: string; content: string }[];
};
const input = 'block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
export const display = (date: string) => date.split('-').reverse().join('/');

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return createPortal(
    <dialog ref={ref} aria-label={title} onCancel={close} onKeyDown={e => e.stopPropagation()}
      className="m-auto max-h-[85dvh] w-[min(94vw,36rem)] space-y-4 overflow-auto rounded-2xl p-5 text-sm text-slate-800 shadow-xl backdrop:bg-slate-950/40">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" className="btn" onClick={close}>Đóng</button>
      </div>
      {children}
    </dialog>, document.body);
}

export function ReviewButton({ busy }: { busy: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" disabled={busy} onClick={() => setOpen(true)}
      className="px-1 text-xs font-medium text-blue-800 hover:underline">Tra văn bản</button>
    {open && <ReviewDialog close={() => setOpen(false)} />}
  </>;
}

function ReviewDialog({ close }: { close: () => void }) {
  const [date, setDate] = useState(today);
  const [sources, setSources] = useState<Source[]>([]);
  const [id, setId] = useState(0);
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result>();
  const selected = sources.find(s => s.id === id);

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    setError('');
    apiFetch<Source[]>('/ai/documents?date=' + encodeURIComponent(date)).then(list => {
      if (cancelled) return;
      setSources(list);
      if (!list.length) setError('Chưa có nguồn được phép tra cho ngày này.');
    }).catch(() => { if (!cancelled) setError('Không tải được danh sách văn bản.'); });
    return () => { cancelled = true; };
  }, [date]);

  const [expanded, setExpanded] = useState<number>();
  async function review(passageId?: number) {
    if (!selected || selected.ambiguous || !date || !phrase.trim()) return;
    setBusy(true);
    setError('');
    setResult(undefined);
    setExpanded(passageId);
    try {
      setResult(await post<Result>('/ai/documents/review', {
        id, version: selected.version, date, phrase: phrase.trim(), consent: true,
      }));
    } catch {
      setError('Không xác minh được nguồn. Đóng và mở lại để cập nhật danh sách.');
    } finally { setBusy(false); }
  }

  return <Modal title="Tra văn bản" close={close}>
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <label className="block">Ngày áp dụng
        <input className={input} type="date" value={date} onChange={e => {
          setDate(e.target.value); setSources([]); setId(0); setResult(undefined); setError('');
        }} />
      </label>
      <label className="block">Văn bản
        <select className={input} value={id} onChange={e => { setId(Number(e.target.value)); setResult(undefined); }}>
          <option value={0}>Chọn nguồn tra cứu</option>
          {sources.map(s => <option key={s.id} value={s.id} disabled={s.ambiguous}>
            {s.family ? s.family + ' · ' : ''}{s.title}{s.ambiguous ? ' (trùng hiệu lực)' : ''}
          </option>)}
        </select>
      </label>
      {sources.some(s => s.ambiguous) && <p className="text-amber-800">Nguồn trùng hiệu lực cần Admin kiểm tra lại trước khi tra.</p>}
      <label className="block">Điều khoản hoặc cụm từ
        <input className={input} maxLength={150} placeholder="Ví dụ, Điều 2" value={phrase}
          onChange={e => { setPhrase(e.target.value); setResult(undefined); }} />
      </label>
      <p className="text-xs text-slate-600">Chỉ tìm trong văn bản đã chọn cho lần này. Nội dung được xử lý nội bộ, không gửi ra ngoài.</p>
      <button type="button" className="btn primary" onClick={() => void review()}
        disabled={!selected || !phrase.trim() || !date}>{busy ? 'Đang tra…' : 'Đồng ý và tra cứu'}</button>
    </fieldset>
    {error && <p role="alert" className="text-amber-800">{error}</p>}
    {result && <section aria-live="polite" className="space-y-2 break-words border-t pt-3">
      <h3 className="font-semibold">{result.document.title}</h3>
      <p>{result.document.validFrom
        ? 'Hiệu lực theo kho nội bộ từ ' + display(result.document.validFrom) + (result.document.validUntil ? ' đến ' + display(result.document.validUntil) : '')
        : 'Chưa xác minh được hiệu lực của nguồn này.'}</p>
      <p className="text-xs text-slate-600">Kiểm tra lúc {new Date(result.checkedAt).toLocaleString('vi-VN')}</p>
      {!result.passages.length && <p>Không tìm thấy cụm từ trong văn bản đã chọn.</p>}
      {result.passages.map(p => <article key={p.id} className="rounded-lg bg-slate-50 p-3">
        <h4 className="font-medium">{p.heading || 'Nguồn'} · Đoạn {p.number}</h4>
        <blockquote className="my-2 whitespace-pre-wrap border-l-2 border-blue-300 pl-3">
          {expanded === p.id || p.content.length <= 240 ? p.content : p.content.slice(0, 240) + '…'}
        </blockquote>
        <button type="button" className="text-blue-800 underline" disabled={busy}
          onClick={() => expanded === p.id ? setExpanded(undefined) : void review(p.id)}>
          {expanded === p.id ? 'Thu gọn' : 'Mở đoạn nguồn'}
        </button>
      </article>)}
      {result.passages.length === 5 && <p>Hiển thị tối đa 5 đoạn. Hãy nhập cụm từ cụ thể hơn để thu hẹp kết quả.</p>}
    </section>}
  </Modal>;
}

export function ValidityButton({ id, version, title }: { id: number; version: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<Approval>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = '/admin/ai/documents/' + id;
  async function edit() {
    setOpen(true); setBusy(true); setValue(undefined); setError('');
    try {
      const previous = await apiFetch<Approval | null>(path);
      setValue(previous ?? { version, family: '', validFrom: '', validUntil: null });
    } catch { setError('Không tải được thông tin hiệu lực.'); }
    finally { setBusy(false); }
  }
  async function save(remove: boolean) {
    setBusy(true);
    try {
      if (remove) await apiFetch(path + '?version=' + encodeURIComponent(version), { method: 'DELETE' });
      else await apiFetch(path, { method: 'PUT', body: JSON.stringify(value) });
      setOpen(false);
    } catch { setError('Không cập nhật được. Kiểm tra ngày và tải lại nguồn.'); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" className="btn text-xs" disabled={busy} onClick={() => void edit()}>Hiệu lực</button>
    {open && <Modal title="Duyệt hiệu lực" close={() => setOpen(false)}>
      <p className="break-words">{title}</p>
      {value && <fieldset className="space-y-3" disabled={busy}>
        <label className="block">Mã dùng chung cho các phiên bản
          <input className={input} maxLength={80} value={value.family} onChange={e => setValue({...value, family: e.target.value})} />
        </label>
        <label className="block">Từ ngày<input type="date" className={input} value={value.validFrom}
          onChange={e => setValue({...value, validFrom: e.target.value})} /></label>
        <label className="block">Đến hết ngày (có thể bỏ trống)<input type="date" className={input} min={value.validFrom}
          value={value.validUntil || ''} onChange={e => setValue({...value, validUntil: e.target.value || null})} /></label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn primary" disabled={!value.family.trim() || !value.validFrom || !!(value.validUntil && value.validUntil < value.validFrom)}
            onClick={() => void save(false)}>Lưu hiệu lực</button>
          <button type="button" className="btn" onClick={() => void save(true)}>Gỡ mốc hiệu lực</button>
        </div>
      </fieldset>}
      {error && <p role="alert">{error}</p>}
    </Modal>}
  </>;
}
