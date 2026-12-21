import { PreferencesButton } from './PreferencesButton';
import { ReviewButton } from './DocumentReview';
import type { LookupMode } from './aiApi';

type Props = { mode: LookupMode; busy: boolean; setMode: (value: LookupMode) => void };

export function LookupSelect({ mode, busy, setMode }: Props) {
  return (
    <>
    <select aria-label="Chế độ tra cứu" value={mode} disabled={busy}
        onChange={e=>setMode(e.target.value as LookupMode)}
        className="min-w-0 max-w-[52%] rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500">
        <option value="AUTO">Tự động</option>
        <option value="INTERNAL">Tài liệu nội bộ</option>
        <option value="GENERAL">Chat thường</option>
      </select>
    <ReviewButton busy={busy} /><PreferencesButton busy={busy} />
    </>
  );
}
