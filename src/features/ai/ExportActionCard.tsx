import { useState } from 'react';
import { Check, Download, FileSpreadsheet, Loader2, X, AlertCircle, Ban } from 'lucide-react';
import { aiApi, type ExportSummary } from './aiApi';

type Props = {
  item: ExportSummary;
  onUpdated: (updated: ExportSummary) => void;
  compact?: boolean;
};

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExportActionCard({ item, onUpdated, compact = false }: Props) {
  const [submitting, setSubmitting] = useState<'confirm' | 'cancel' | 'download' | null>(null);
  const [localError, setLocalError] = useState('');
  const [downloaded, setDownloaded] = useState(false);

  async function handleConfirm() {
    if (submitting) return;
    setSubmitting('confirm');
    setLocalError('');
    try {
      const updated = await aiApi.confirmExport(item.id);
      onUpdated(updated);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Không thể xác nhận tạo file.');
    } finally {
      setSubmitting(null);
    }
  }

  async function handleCancel() {
    if (submitting) return;
    setSubmitting('cancel');
    setLocalError('');
    try {
      const updated = await aiApi.cancelExport(item.id);
      onUpdated(updated);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Không thể hủy yêu cầu xuất file.');
    } finally {
      setSubmitting(null);
    }
  }

  async function handleDownload() {
    if (submitting) return;
    setSubmitting('download');
    setLocalError('');
    setDownloaded(false);
    try {
      await aiApi.downloadExport(item.id, item.filename);
      setDownloaded(true);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Không thể tải file Excel.');
    } finally {
      setSubmitting(null);
    }
  }

  const isGenerating = item.status === 'GENERATING' || submitting === 'confirm';

  return (
    <div
      data-testid="ai-export-card"
      data-export-status={item.status}
      className={`mt-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50/40 ${compact ? 'p-2.5 text-xs' : 'p-3.5 text-sm'} text-slate-800`}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white shadow-sm">
          <FileSpreadsheet size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">
              Xuất {item.format === 'XLSX' ? 'Excel (.xlsx)' : item.format} · {item.scopeLabel}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200">
              {item.rowCount} dòng{item.errorRowCount > 0 ? ` · ${item.errorRowCount} lỗi` : ''}
            </span>
          </div>

          <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
            <div>
              <span className="font-medium text-slate-700">Cột:</span> {item.columns.join(', ')}
            </div>
            {item.filterCriteria && (
              <div>
                <span className="font-medium text-slate-700">Điều kiện lọc:</span> {item.filterCriteria}
              </div>
            )}
            <div>
              <span className="font-medium text-slate-700">Nguồn:</span> {item.sourceLabel}
              {item.lookupTimeLabel ? ` · ${item.lookupTimeLabel}` : ''}
            </div>
          </div>

          {localError && (
            <div role="alert" className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
              <AlertCircle size={13} className="mt-0.5 shrink-0" />
              <span>{localError}</span>
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {item.status === 'PENDING_CONFIRMATION' && !isGenerating && (
              <>
                <button
                  type="button"
                  data-testid="ai-export-confirm"
                  disabled={submitting !== null}
                  onClick={() => void handleConfirm()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#162d4b] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Check size={13} /> Xác nhận
                </button>
                <button
                  type="button"
                  data-testid="ai-export-cancel"
                  disabled={submitting !== null}
                  onClick={() => void handleCancel()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <X size={13} /> Hủy
                </button>
              </>
            )}

            {isGenerating && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                <Loader2 size={13} className="animate-spin" /> Đang tạo file Excel…
              </span>
            )}

            {item.status === 'READY' && (
              <>
                <button
                  type="button"
                  data-testid="ai-export-download"
                  disabled={submitting !== null}
                  onClick={() => void handleDownload()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting === 'download' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                  Tải Excel (.xlsx){item.fileSize ? ` · ${formatBytes(item.fileSize)}` : ''}
                </button>
                {downloaded && (
                  <span className="text-[11px] font-medium text-emerald-700">Đã tải xuống thành công.</span>
                )}
              </>
            )}

            {item.status === 'CANCELLED' && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <Ban size={13} /> Đã hủy — không tạo file.
              </span>
            )}

            {item.status === 'EXPIRED' && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                <AlertCircle size={13} /> File tạm đã hết hạn.
              </span>
            )}

            {item.status === 'FAILED' && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                <AlertCircle size={13} /> {item.errorMessage || 'Tạo file thất bại.'}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
