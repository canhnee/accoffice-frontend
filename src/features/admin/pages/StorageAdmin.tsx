import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Check, Eye, HardDrive, RefreshCw, X } from 'lucide-react';
import {
  confirmAdminTransfer,
  decideAdminPublication,
  downloadAdminPublicationPreview,
  fetchAdminPublications,
  fetchAdminStorageEvents,
  fetchAdminStorageOverview,
  fetchAdminTransfers,
  previewAdminTransfer,
  updateAdminDefaultQuota,
  updateAdminUserQuota,
  type TransferItem,
  type TransferPreviewResponse,
} from '@/features/personal-storage/personalStorageApi';
import { sizeText } from '@/features/library/pages/library';
import { StorageDonut } from '@/features/personal-storage/StorageDonut';
import type { Account } from './Users';

const GIB = 1024 * 1024 * 1024;

function formatGibInput(bytes: number): string {
  return String(bytes / GIB);
}

function parseQuota(raw: string) {
  const gib = Number(raw);
  const bytes = Math.round(gib * GIB);
  if (!raw.trim() || gib < 0 || !Number.isSafeInteger(bytes) || (gib > 0 && bytes === 0)) {
    throw new Error('Nhập hạn mức GiB hợp lệ. Nhập 0 nếu muốn ngừng cấp dung lượng.');
  }
  return bytes;
}

export function StorageAdmin({ accounts }: { accounts: Account[] }) {
  const qc = useQueryClient();
  const [defaultGibDraft, setDefaultGibDraft] = useState<string | null>(null);
  const [savingDefault, setSavingDefault] = useState(false);
  const [savingUserId, setSavingUserId] = useState<number | null>(null);
  const [quotaEdits, setQuotaEdits] = useState<Record<number, string>>({});
  const [pubReasons, setPubReasons] = useState<Record<number, string>>({});

  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [transferReason, setTransferReason] = useState('Nhân viên bàn giao công việc');
  const [transferPreview, setTransferPreview] = useState<TransferPreviewResponse | null>(null);
  const [transferResult, setTransferResult] = useState<{ transferId: number; status: string; items: TransferItem[] } | null>(null);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const overview = useQuery({ queryKey: ['admin-storage'], queryFn: fetchAdminStorageOverview });
  const publications = useQuery({ queryKey: ['admin-publications'], queryFn: fetchAdminPublications });
  const transfers = useQuery({ queryKey: ['admin-transfers'], queryFn: fetchAdminTransfers });
  const events = useQuery({ queryKey: ['admin-storage-events'], queryFn: fetchAdminStorageEvents });

  function refresh() {
    qc.invalidateQueries({ queryKey: ['admin-storage'] });
    qc.invalidateQueries({ queryKey: ['admin-publications'] });
    qc.invalidateQueries({ queryKey: ['admin-transfers'] });
    qc.invalidateQueries({ queryKey: ['admin-storage-events'] });
  }

  const serverDefaultGib = overview.data ? formatGibInput(overview.data.defaultQuotaBytes) : '';
  const displayedDefaultGib = defaultGibDraft ?? serverDefaultGib;

  const sliderMax = Math.max(50, Math.ceil(Number(serverDefaultGib) || 0),
    Number.isFinite(Number(displayedDefaultGib)) ? Math.ceil(Number(displayedDefaultGib)) : 0);

  async function handleSaveDefaultQuota() {
    setError('');
    setNotice('');
    setSavingDefault(true);
    try {
      const bytes = parseQuota(displayedDefaultGib);
      await updateAdminDefaultQuota(bytes);
      const val = formatGibInput(bytes);
      setDefaultGibDraft(null);
      setNotice(`Đã cập nhật hạn mức mặc định (${val} GiB).`);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lỗi cập nhật hạn mức mặc định.');
    } finally {
      setSavingDefault(false);
    }
  }

  async function handleSaveUserQuota(userId: number) {
    setError('');
    setNotice('');
    setSavingUserId(userId);
    try {
      await updateAdminUserQuota(userId, parseQuota(quotaEdits[userId] ?? ''));
      setQuotaEdits((p) => {
        const next = { ...p };
        delete next[userId];
        return next;
      });
      setNotice('Đã cập nhật hạn mức tài khoản.');
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lỗi cập nhật hạn mức tài khoản.');
    } finally {
      setSavingUserId(null);
    }
  }

  async function handleDecidePub(id: number, approve: boolean) {
    setError('');
    setNotice('');
    try {
      await decideAdminPublication(id, approve, pubReasons[id] ?? '');
      setNotice(approve ? 'Đã duyệt công bố bản sao ra kho chung.' : 'Đã từ chối đề xuất công bố.');
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không xử lý được đề xuất công bố.');
    }
  }

  async function handlePreviewTransfer() {
    setError('');
    setNotice('');
    setTransferResult(null);
    try {
      if (!fromUserId || !toUserId) throw new Error('Chọn tài khoản nguồn và tài khoản nhận.');
      const res = await previewAdminTransfer({
        fromUserId: Number(fromUserId),
        toUserId: Number(toUserId),
        reason: transferReason,
      });
      setTransferPreview(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không xem trước được bàn giao.');
    }
  }

  async function handleConfirmTransfer() {
    if (!transferPreview) return;
    setError('');
    try {
      const res = await confirmAdminTransfer({
        previewToken: transferPreview.previewToken,
        reason: transferReason,
      });
      setTransferPreview(null);
      setTransferResult(res);
      setNotice(`Đã thực hiện bàn giao #${res.transferId} (${res.status}).`);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bàn giao thất bại.');
    }
  }

  async function handleRetryFailed(transferId: number) {
    setError('');
    try {
      const res = await confirmAdminTransfer({ transferId, retryFailedOnly: true });
      setTransferResult(res);
      setNotice(`Đã thử lại mục lỗi của phiên bàn giao #${transferId} (${res.status}).`);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Thử lại thất bại.');
    }
  }

  return (
    <div className="space-y-6">
      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{notice}</div>}
      {error && <div role="alert" className="error text-xs">{error}</div>}

      {/* 1. Aggregate Quota & Per-user Config */}
      <section className="card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-[#1E3A5F]">
            <HardDrive size={18} />
            <span>Thống kê &amp; Hạn mức lưu trữ cá nhân</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span>Mặc định (GiB):</span>
            <input
              className="input w-20 py-1 text-xs"
              aria-label="Hạn mức mặc định (GiB)"
              placeholder={overview.isLoading ? '…' : ''}
              disabled={!overview.data || savingDefault}
              value={displayedDefaultGib}
              onChange={(e) => setDefaultGibDraft(e.target.value)}
            />
            <button
              type="button"
              className="btn text-xs py-1"
              disabled={!overview.data || savingDefault || !displayedDefaultGib.trim()}
              onClick={handleSaveDefaultQuota}
            >
              {savingDefault ? 'Đang lưu…' : 'Lưu mặc định'}
            </button>
            <button type="button" className="btn text-xs py-1" onClick={refresh}><RefreshCw size={12} /></button>
          </div>
        </div>

        {overview.data && (
          <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <StorageDonut
                  centerValue={sizeText(overview.data.totalUsedBytes)}
                  centerSub={`/${sizeText(overview.data.totalQuotaBytes)}`}
                  totalForPct={overview.data.totalQuotaBytes}
                  subtitle="Tổng dung lượng kho cá nhân toàn hệ thống"
                  segments={[
                    { key: 'used', label: 'Đã sử dụng', bytes: overview.data.totalUsedBytes, color: '#2563eb' },
                    { key: 'reserved', label: 'Đang giữ chỗ (upload)', bytes: overview.data.totalReservedBytes, color: '#f59e0b' },
                    {
                      key: 'free',
                      label: 'Còn trống khả dụng',
                      bytes: Math.max(0, overview.data.totalQuotaBytes - overview.data.totalUsedBytes - overview.data.totalReservedBytes),
                      color: '#10b981',
                    },
                  ]}
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1E3A5F]">Quản lý giới hạn mặc định</span>
                  <span className="text-xs font-bold text-blue-700">{displayedDefaultGib || '0'} GiB</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={sliderMax}
                  step="any"
                  disabled={savingDefault}
                  value={Math.max(0, Number(displayedDefaultGib) || 0)}
                  onChange={(e) => setDefaultGibDraft(String(Math.round(Number(e.target.value) * 100) / 100))}
                  className="w-full accent-[#1E3A5F] cursor-pointer"
                  aria-label="Thanh trượt giới hạn dung lượng mặc định"
                />
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>0 GiB</span>
                  <span>{sliderMax} GiB</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Áp dụng làm hạn mức mặc định cho tài khoản mới hoặc tài khoản chưa đặt ngoại lệ. Không hiển thị tên/nội dung tệp riêng của nhân viên.
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-600 flex flex-wrap gap-4">
              <span>Tổng đã cấp: <strong>{sizeText(overview.data.totalQuotaBytes)}</strong></span>
              <span>Tổng đã dùng: <strong>{sizeText(overview.data.totalUsedBytes)}</strong></span>
              <span>Đang giữ chỗ: <strong>{sizeText(overview.data.totalReservedBytes)}</strong></span>
              <span className="text-slate-400">(Không hiển thị tên hoặc nội dung tệp riêng của nhân viên)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Tài khoản</th>
                    <th className="py-2 pr-3">Số tệp</th>
                    <th className="py-2 pr-3">Đã dùng</th>
                    <th className="py-2 pr-3">Hạn mức hiện tại</th>
                    <th className="py-2">Đặt hạn mức mới (GiB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.data.users.map((u) => (
                    <tr key={u.userId}>
                      <td className="py-2 pr-3 font-medium">
                        {u.fullName} ({u.username}) {!u.active && <span className="text-rose-600">· Đã khóa</span>}
                      </td>
                      <td className="py-2 pr-3">{u.fileCount}</td>
                      <td className="py-2 pr-3">{sizeText(u.usedBytes)}</td>
                      <td className="py-2 pr-3">{sizeText(u.quotaBytes)}</td>
                      <td className="py-2 flex items-center gap-1.5">
                        <input
                          className="input w-20 py-1 text-xs"
                          placeholder={(u.quotaBytes / GIB).toFixed(1)}
                          value={quotaEdits[u.userId] ?? ''}
                          onChange={(e) => setQuotaEdits((p) => ({ ...p, [u.userId]: e.target.value }))}
                        />
                        <button
                          type="button"
                          className="btn text-xs py-1 px-2"
                          disabled={savingUserId === u.userId || !quotaEdits[u.userId]?.trim()}
                          onClick={() => handleSaveUserQuota(u.userId)}
                        >
                          {savingUserId === u.userId ? 'Đang lưu…' : 'Cập nhật'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* 2. Publication Approval Queue (LIB-012) */}
      <section className="card p-4 space-y-3">
        <h2 className="font-semibold text-sm text-[#1E3A5F]">Hàng chờ duyệt công bố tài liệu (LIB-012)</h2>
        {(publications.data ?? []).length === 0 ? (
          <p className="text-xs text-slate-500">Chưa có đề xuất công bố nào.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {publications.data?.map((p) => (
              <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-800">{p.sourceFileName} (v{p.sourceVersionNo} · {sizeText(p.sourceSize)})</div>
                  <div className="text-slate-500">
                    Đích: {p.targetSection}/{p.targetPrefix || 'gốc'} · {p.targetInternal ? 'Nội bộ' : 'Dùng chung'} · Trạng thái: <strong>{p.status}</strong>
                    {p.reason && ` · Lý do gửi: ${p.reason}`}
                  </div>
                </div>
                {p.status === 'PENDING' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className="btn text-xs py-1 px-2 inline-flex items-center gap-1"
                      onClick={() => downloadAdminPublicationPreview(p.id, p.sourceFileName)}
                    >
                      <Eye size={12} /> Xem bản gửi
                    </button>
                    <input
                      className="input py-1 text-xs w-40"
                      placeholder="Ghi chú duyệt/từ chối"
                      value={pubReasons[p.id] ?? ''}
                      onChange={(e) => setPubReasons((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    />
                    <button type="button" className="btn bg-emerald-600 text-white text-xs py-1 px-2 inline-flex items-center gap-1" onClick={() => handleDecidePub(p.id, true)}>
                      <Check size={12} /> Duyệt
                    </button>
                    <button type="button" className="btn text-rose-700 text-xs py-1 px-2 inline-flex items-center gap-1" onClick={() => handleDecidePub(p.id, false)}>
                      <X size={12} /> Từ chối
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Handover / Transfer (LIB-013) */}
      <section className="card p-4 space-y-3">
        <div className="flex items-center gap-2 font-semibold text-sm text-[#1E3A5F]">
          <ArrowRightLeft size={16} />
          <span>Bàn giao tài liệu khi nhân sự nghỉ việc / chuyển việc (LIB-013)</span>
        </div>
        <div className="grid gap-3 md:grid-cols-4 items-end text-xs">
          <div>
            <label className="label">Tài khoản giao</label>
            <select className="input" value={fromUserId} onChange={(e) => setFromUserId(e.target.value)}>
              <option value="">Chọn người giao…</option>
              {accounts.map((a) => <option key={a.id} value={String(a.id)}>{a.fullName} ({a.username})</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tài khoản nhận (đang hoạt động)</label>
            <select className="input" value={toUserId} onChange={(e) => setToUserId(e.target.value)}>
              <option value="">Chọn người nhận…</option>
              {accounts.filter((a) => a.active).map((a) => <option key={a.id} value={String(a.id)}>{a.fullName} ({a.username})</option>)}
            </select>
          </div>
          <div>
            <label className="label">Lý do bàn giao</label>
            <input className="input" value={transferReason} onChange={(e) => setTransferReason(e.target.value)} />
          </div>
          <button type="button" className="btn bg-[#1E3A5F] text-white" onClick={handlePreviewTransfer}>Xem trước bàn giao</button>
        </div>

        {transferPreview && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
            <div>
              Tìm thấy <strong>{transferPreview.items.length}</strong> tệp hợp lệ ({sizeText(transferPreview.totalBytes)}).
              Dung lượng còn lại của người nhận: <strong>{sizeText(transferPreview.receiverRemainingBytes)}</strong>.
              {!transferPreview.quotaSufficient && <span className="text-rose-700 font-semibold"> Không đủ hạn mức!</span>}
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={() => setTransferPreview(null)}>Hủy</button>
              {transferPreview.quotaSufficient && transferPreview.items.length > 0 && (
                <button type="button" className="btn bg-[#1E3A5F] text-white" onClick={handleConfirmTransfer}>Xác nhận bàn giao</button>
              )}
            </div>
          </div>
        )}

        {transferResult && (
          <div className="rounded-md border border-slate-200 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <strong>Kết quả bàn giao #{transferResult.transferId}: {transferResult.status}</strong>
              {transferResult.items.some((i) => i.status === 'FAILED') && (
                <button type="button" className="btn text-xs py-1 px-2" onClick={() => handleRetryFailed(transferResult.transferId)}>
                  Thử lại mục lỗi
                </button>
              )}
            </div>
            {transferResult.items.map((it) => (
              <div key={it.id} className="flex justify-between border-t border-slate-100 pt-1">
                <span>{it.fileName} ({sizeText(it.fileSize)})</span>
                <span className={it.status === 'FAILED' ? 'text-rose-700' : 'text-emerald-700'}>
                  {it.status}{it.errorMessage ? `: ${it.errorMessage}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}

        {(transfers.data ?? []).length > 0 && (
          <div className="text-xs text-slate-500 pt-2">
            Lịch sử gần đây: {transfers.data?.slice(0, 5).map((t) => `#${t.id} (${t.status})`).join(' · ')}
          </div>
        )}
      </section>

      {/* 4. Storage Events Audit */}
      <section className="card p-4 space-y-2">
        <h2 className="font-semibold text-sm text-[#1E3A5F]">Nhật ký sự kiện lưu trữ gần đây</h2>
        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
          {(events.data ?? []).slice(0, 20).map((ev) => (
            <div key={ev.id} className="py-1.5 flex justify-between gap-2">
              <span><strong>{ev.eventType}</strong> {ev.fileId ? `(file #${ev.fileId})` : ''} · actor #{ev.actorId ?? '—'}</span>
              <span className="text-slate-400">{new Date(ev.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
