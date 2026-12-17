import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Download, FolderInput, X } from 'lucide-react';
import { fetchPersonalFolders, saveToolResultToPersonal, type PersonalFile } from './personalStorageApi';

export function SaveToPersonalModal(props: {
  open: boolean;
  onClose: () => void;
  blob: Blob | null;
  defaultFileName: string;
  sourceModule: 'DOC' | 'SIGN' | 'INV';
  onLocalDownload?: () => void;
}) {
  const { open, onClose, blob, defaultFileName, sourceModule, onLocalDownload } = props;
  const [fileName, setFileName] = useState(defaultFileName);
  const [folderId, setFolderId] = useState<string>('');
  const [retention, setRetention] = useState<'PERMANENT' | 'TEMPORARY'>('PERMANENT');
  const [idempotencyKey] = useState(() => `save-${sourceModule}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedFile, setSavedFile] = useState<PersonalFile | null>(null);

  const folders = useQuery({
    queryKey: ['personal-folders'],
    queryFn: fetchPersonalFolders,
    enabled: open,
  });

  if (!open || !blob) return null;

  async function handleSave() {
    if (!blob) return;
    setError('');
    setBusy(true);
    try {
      const res = await saveToolResultToPersonal({
        blob,
        fileName: fileName.trim() || defaultFileName,
        folderId: folderId ? Number(folderId) : null,
        retention,
        sourceModule,
        idempotencyKey,
      });
      setSavedFile(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được vào Tệp của tôi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 font-semibold text-[#1E3A5F]">
            <FolderInput size={18} />
            <span>Lưu vào Tệp của tôi</span>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:text-slate-700" aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        {savedFile ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
              <div>
                <div className="font-medium">Đã lưu: {savedFile.name}</div>
                <div className="text-xs text-emerald-700">
                  {savedFile.status === 'TEMPORARY' ? 'Lưu tạm 7 ngày trước khi tự dọn.' : 'Lưu lâu dài trong kho cá nhân.'}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Link to="/library?tool=personal" onClick={onClose} className="btn bg-[#1E3A5F] text-white hover:bg-[#162C49]">
                Mở trong Tệp của tôi
              </Link>
              <button type="button" onClick={onClose} className="btn">Đóng</button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="label" htmlFor="save-personal-name">Tên tệp</label>
              <input
                id="save-personal-name"
                className="input"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
              />
            </div>

            <div>
              <label className="label" htmlFor="save-personal-folder">Thư mục đích</label>
              <select
                id="save-personal-folder"
                className="input"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
              >
                <option value="">Thư mục gốc (Tài liệu của tôi)</option>
                {(folders.data ?? []).map((f) => (
                  <option key={f.id} value={String(f.id)}>{f.path}</option>
                ))}
              </select>
            </div>

            <div>
              <span className="label">Chế độ lưu</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRetention('PERMANENT')}
                  className={`rounded-md border px-3 py-2 text-xs font-medium text-left ${
                    retention === 'PERMANENT' ? 'border-[#1E3A5F] bg-[#EDF2F7] text-[#1E3A5F]' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Lưu lâu dài
                </button>
                <button
                  type="button"
                  onClick={() => setRetention('TEMPORARY')}
                  className={`rounded-md border px-3 py-2 text-xs font-medium text-left ${
                    retention === 'TEMPORARY' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Lưu tạm 7 ngày
                </button>
              </div>
              {retention === 'TEMPORARY' && (
                <p className="mt-1 text-xs text-amber-700">Tệp tạm sẽ tự hết hạn sau 7 ngày (không qua thùng rác) nếu không giữ lại.</p>
              )}
            </div>

            {error && <p role="alert" className="error text-xs">{error}</p>}

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              {onLocalDownload && (
                <button type="button" onClick={onLocalDownload} className="btn inline-flex items-center gap-1.5">
                  <Download size={14} /> Tải về máy
                </button>
              )}
              <button type="button" onClick={onClose} className="btn">Hủy</button>
              <button type="button" onClick={handleSave} disabled={busy} className="btn bg-[#1E3A5F] text-white hover:bg-[#162C49]">
                {busy ? 'Đang lưu…' : 'Xác nhận lưu'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
