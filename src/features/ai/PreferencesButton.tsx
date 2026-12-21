import { Bell } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/shared/api/httpClient';
import { Modal, today, display, type Source } from './DocumentReview';

type Reminder = { id: number; title: string; deadline: string; remindAt: string; due: boolean };
type Settings = { excel: boolean; reminders: Reminder[] };

export function PreferencesButton({ busy }: { busy: boolean }) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>();
  const [sources, setSources] = useState<Source[]>([]);
  const [id, setId] = useState(0);
  const [when, setWhen] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const generation = useRef(0);
  const selected = sources.find(s => s.id === id);
  const due = settings?.reminders.filter(r => r.due).length ?? 0;

  const load = useCallback(async () => {
    const request = ++generation.current;
    try {
      const [data, list] = await Promise.all([
        apiFetch<Settings>('/ai/preferences'),
        open ? apiFetch<Source[]>('/ai/documents?date=' + today()) : Promise.resolve([]),
      ]);
      if (request !== generation.current) return;
      setSettings(data);
      setSources(list.filter(s => s.validUntil && !s.ambiguous));
    } catch {
      if (request === generation.current) { setSettings(undefined); setSources([]); }
    }
  }, [open]);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void load(); };
    refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('ai-settings-changed', refresh);
    return () => {
      generation.current++;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('ai-settings-changed', refresh);
    };
  }, [load]);

  async function save(path: string, method: 'PUT' | 'DELETE', body?: object) {
    setSaving(true);
    setError('');
    try {
      await apiFetch(path, { method, body: JSON.stringify(body) });
      setId(0); setWhen('');
      window.dispatchEvent(new Event('ai-settings-changed'));
    } catch {
      setError('Không lưu được. Kiểm tra quyền và ngày hết hiệu lực rồi thử lại.');
      await load();
    } finally { setSaving(false); }
  }
  const title = 'Tùy chọn và nhắc hạn';
  return <>
    <button type="button" disabled={busy} onClick={() => {
      setSettings(undefined); setId(0); setWhen(''); setError(''); setOpen(true);
    }} aria-label={title} title={title}
      className="inline-flex items-center gap-1 rounded-lg px-1.5 py-2 text-blue-900 hover:bg-slate-100">
      <Bell size={16} />
      {due > 0 && <span className="rounded-full bg-amber-100 px-1 text-xs text-amber-900">{due}</span>}
    </button>
    {open && <Modal title={title} close={() => setOpen(false)}>
      {!settings ? <p>Đang kiểm tra quyền và lịch nhắc. Nếu chưa tải được, hãy mở lại.</p> :
        <fieldset className="min-w-0 space-y-4" disabled={saving}>
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={settings.excel}
              onChange={e => void save('/ai/preferences/excel?enabled=' + e.target.checked, 'PUT')} />
            Dùng Excel mặc định
          </label>
          <p className="text-xs text-slate-600">Ở chế độ Tự động, gõ “Xuất kết quả vừa lọc” để xem trước. Bạn vẫn cần xác nhận trước khi tạo tệp. Bỏ chọn để xóa tùy chọn.</p>
          <h3 className="border-t pt-3 font-semibold">Nhắc hết hiệu lực văn bản</h3>
          <p className="text-xs text-slate-600">Chuông hiện số lịch đến hạn khi mở trợ lý, cập nhật mỗi phút. Giờ Việt Nam. Lịch tự hủy nếu Admin đổi mốc hiệu lực hoặc tắt nguồn.</p>
          {settings.reminders.map(r => <div key={r.id} className="rounded-lg bg-slate-50 p-3">
            <p className="break-words font-medium">{r.title}</p>
            <p>Hết hiệu lực sau ngày {display(r.deadline)}</p>
            <p className={r.due ? 'font-semibold text-amber-800' : ''}>
              {r.due ? 'Đến hạn nhắc' : 'Nhắc lúc'} {r.remindAt.slice(11, 16)} ngày {display(r.remindAt.slice(0, 10))}
            </p>
            <div className="mt-2 flex gap-2">
              <button className="btn" type="button" onClick={() => { setId(r.id); setWhen(r.remindAt.slice(0, 16)); }}>Sửa lịch</button>
              <button className="btn" type="button" onClick={() => void save('/ai/reminders/' + r.id, 'DELETE')}>Tắt nhắc</button>
            </div>
          </div>)}
          {!sources.length ? <p>Chưa có văn bản với ngày hết hiệu lực đã duyệt.</p> : <>
            <select className="w-full rounded-lg border p-2" aria-label="Văn bản cần nhắc" value={id}
              onChange={e => { setId(Number(e.target.value)); setWhen(''); }}>
              <option value={0}>Chọn văn bản cần nhắc</option>
              {sources.map(s => <option key={s.id} value={s.id}>{s.title} · {display(s.validUntil!)}</option>)}
            </select>
            {selected?.validUntil && <>
              <label className="block">Thời điểm nhắc
                <input type="datetime-local" className="block w-full rounded-lg border p-2" value={when}
                  min={today()+'T00:00'} max={selected.validUntil+'T23:59'} onChange={e => setWhen(e.target.value)} />
              </label>
              <button type="button" className="btn primary" disabled={!when || when.slice(0,10) < today() || when.slice(0,10) > selected.validUntil}
                onClick={() => void save('/ai/reminders/' + id, 'PUT', {
                  version: selected.version, deadline: selected.validUntil, remindAt: when,
                })}>Lưu lịch</button>
            </>}
          </>}
        </fieldset>}
      {error && <p role="alert" className="text-amber-800">{error}</p>}
    </Modal>}
  </>;
}
