import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, Copy, Download, ExternalLink, Eye, Layers, RotateCcw, Search, User, X } from 'lucide-react';
import { apiFetch, post } from '@/shared/api/httpClient';
import { exportRowsToXlsx } from '@/shared/utils/xlsxExport';
import { CopyButton } from './CopyButton';

type MstTab = 'organization' | 'individual' | 'batch';

type Business = {
  mst: string;
  name: string;
  address: string;
  status: string;
  shortName: string;
  internationalName: string;
  disclaimer: string;
  source?: string;
  checkedAt?: string;
};

type PersonalResult = {
  taxCode: string;
  found: boolean;
  configured: boolean;
  name: string;
  address: string;
  taxOffice: string;
  status: string;
  source: string;
  message: string;
  checkedAt?: string;
};

type BatchItem = {
  taxCode: string;
  found: boolean;
  name: string;
  address: string;
  status: string;
  shortName?: string;
  internationalName?: string;
  source: string;
  error: string;
  checkedAt?: string;
};

type BatchResult = {
  kind: 'organization' | 'individual';
  total: number;
  found: number;
  notFound: number;
  errors: number;
  elapsedMs: number;
  items: BatchItem[];
};

function parseUniqueCodes(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const clean = line.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function statusBadgeClass(status: string): string {
  const s = status.toLowerCase();
  if (s.includes('tạm ngừng') || s.includes('tạm nghỉ') || s.includes('tạm ngưng')) {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  if (s.includes('ngừng') || s.includes('ngưng') || s.includes('không hoạt động') || s.includes('đóng') || s.includes('chấm dứt') || s.includes('giải thể') || s.includes('bỏ địa chỉ')) {
    return 'border-rose-200 bg-rose-50 text-rose-700';
  }
  if (s.includes('đang hoạt động')) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  return 'border-slate-200 bg-slate-50 text-slate-600';
}

function StatusBadge({ status }: { status?: string }) {
  if (!status) return <span className="text-slate-400">—</span>;
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(status)}`}>
      {status}
    </span>
  );
}

function CellCopyButton({ value, label }: { value?: string; label: string }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value!);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? `Đã sao chép ${label}` : `Sao chép ${label}`}
      aria-label={`Sao chép ${label}`}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md p-1 transition-all ${
        copied
          ? 'bg-emerald-50 text-emerald-600'
          : 'text-slate-400 opacity-65 hover:bg-slate-100 hover:text-[#1E3A5F] hover:opacity-100'
      }`}
    >
      {copied ? <Check size={13} strokeWidth={2.5} /> : <Copy size={13} />}
    </button>
  );
}

export function MstPanel() {
  const [tab, setTab] = useState<MstTab>('organization');

  // Tab 1: Organization single lookup
  const [orgInput, setOrgInput] = useState('');
  const [orgData, setOrgData] = useState<Business>();
  const [orgError, setOrgError] = useState('');
  const [orgBusy, setOrgBusy] = useState(false);

  // Tab 2: Individual (TNCN) single lookup
  const [indCode, setIndCode] = useState('');
  const [indName, setIndName] = useState('');
  const [indAddress, setIndAddress] = useState('');
  const [indData, setIndData] = useState<PersonalResult>();
  const [indError, setIndError] = useState('');
  const [indBusy, setIndBusy] = useState(false);

  // Tab 3: Batch lookup
  const [batchKind, setBatchKind] = useState<'organization' | 'individual'>('organization');
  const [batchText, setBatchText] = useState('');
  const [batchData, setBatchData] = useState<BatchResult>();
  const [batchError, setBatchError] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [detailCode, setDetailCode] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!detailCode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailCode(null);
    };
    const onClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setDetailCode(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [detailCode]);

  const orgMst = orgInput.trim();
  const orgValid = /^[0-9]{10}(-[0-9]{3})?$/.test(orgMst);

  const indMst = indCode.trim();
  const indValid = /^([0-9]{10}|[0-9]{12})$/.test(indMst);

  const batchCodes = useMemo(() => parseUniqueCodes(batchText), [batchText]);

  async function searchOrg() {
    if (!orgValid || orgBusy) return;
    setOrgBusy(true);
    setOrgError('');
    setOrgData(undefined);
    try {
      setOrgData(await apiFetch<Business>('/tax/mst/' + orgMst));
    } catch (e) {
      setOrgError(e instanceof Error ? e.message : 'Không kết nối được máy chủ.');
    } finally {
      setOrgBusy(false);
    }
  }

  async function searchPersonal() {
    if (!indValid || indBusy) return;
    setIndBusy(true);
    setIndError('');
    setIndData(undefined);
    try {
      const res = await post<PersonalResult>('/tax/mst/personal', {
        taxCode: indMst,
        fullName: indName.trim(),
        address: indAddress.trim(),
      });
      setIndData(res);
    } catch (e) {
      setIndError(e instanceof Error ? e.message : 'Không tra cứu được MST cá nhân.');
    } finally {
      setIndBusy(false);
    }
  }

  async function searchBatch() {
    if (!batchCodes.length || batchCodes.length > 100 || batchBusy) return;
    setBatchBusy(true);
    setBatchError('');
    setBatchData(undefined);
    try {
      const res = await post<BatchResult>('/tax/mst/batch', {
        kind: batchKind,
        taxCodes: batchCodes,
      });
      setBatchData(res);
    } catch (e) {
      setBatchError(e instanceof Error ? e.message : 'Không tra cứu được danh sách MST.');
    } finally {
      setBatchBusy(false);
    }
  }

  async function handleExportExcel() {
    if (!batchData?.items.length) return;
    const headers = ['STT', 'Mã số thuế', 'Tên công ty', 'Tên viết tắt', 'Tên quốc tế', 'Địa chỉ', 'Trạng thái', 'Nguồn / Ghi chú'];
    const rows = batchData.items.map((item, idx) => [
      idx + 1,
      item.taxCode,
      item.found ? item.name : 'Không tìm thấy',
      item.shortName || '',
      item.internationalName || '',
      item.address || '',
      item.status || '',
      item.found ? (item.source === 'cache' ? 'Cache hệ thống' : 'Trực tiếp') : item.error || '',
    ]);
    await exportRowsToXlsx('TraCuuMST', headers, rows, `tra-cuu-mst-${batchData.kind}.xlsx`);
  }

  const orgFields = orgData && {
    'Mã số thuế': orgData.mst,
    'Tên': orgData.name,
    'Tên viết tắt': orgData.shortName,
    'Tên quốc tế': orgData.internationalName,
    'Địa chỉ': orgData.address,
    'Trạng thái': orgData.status,
  };

  return (
    <section className="panel space-y-5 p-5">
      {/* Mode tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'organization'}
          className={`btn text-xs ${tab === 'organization' ? 'primary' : ''}`}
          onClick={() => setTab('organization')}
        >
          <Building2 size={14} /> Người nộp thuế (Doanh nghiệp)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'individual'}
          className={`btn text-xs ${tab === 'individual' ? 'primary' : ''}`}
          onClick={() => setTab('individual')}
        >
          <User size={14} /> Người nộp thuế TNCN (Cá nhân)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'batch'}
          className={`btn text-xs ${tab === 'batch' ? 'primary' : ''}`}
          onClick={() => setTab('batch')}
        >
          <Layers size={14} /> Tra cứu hàng loạt (Gộp)
        </button>
      </div>

      {/* Tab 1: Organization */}
      {tab === 'organization' && (
        <div className="space-y-4">
          <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void searchOrg(); }}>
            <label className="field min-w-0 flex-1">
              <span>Mã số thuế doanh nghiệp</span>
              <input
                autoComplete="off"
                disabled={orgBusy}
                value={orgInput}
                onChange={e => { setOrgInput(e.target.value); setOrgError(''); setOrgData(undefined); }}
                placeholder="10 số hoặc 10 số-xxx (VD: 0100109106)"
              />
            </label>
            <button type="submit" className="btn primary" disabled={!orgValid || orgBusy}>
              <Search size={14} /> {orgBusy ? 'Đang tra…' : 'Tra cứu'}
            </button>
          </form>

          {orgInput && !orgValid && <p role="alert" className="error">Nhập 10 chữ số hoặc 10 chữ số kèm -xxx.</p>}

          <p className="text-xs text-slate-600">
            Dữ liệu doanh nghiệp tra qua VietQR và lưu đệm 24h trong hệ thống.{' '}
            {orgData?.source === 'cache' && <span className="font-semibold text-[#1E3A5F]">(Trả từ cache hệ thống)</span>}
          </p>

          {orgError && <p role="alert" className="error">{orgError}</p>}

          {orgFields && (
            <>
              <dl className="rounded-lg bg-slate-50 p-4 text-sm">
                {Object.entries(orgFields).map(([k, v]) => (
                  <div key={k} className="grid gap-1 border-b border-slate-200 py-2.5 sm:grid-cols-[10rem_1fr]">
                    <dt className="text-slate-600">{k}</dt>
                    <dd className="break-words font-medium">{v || 'Nguồn chưa cung cấp'}</dd>
                  </div>
                ))}
              </dl>
              <CopyButton value={Object.values(orgFields).filter(Boolean).join('\n')} label="Sao chép thông tin" />
            </>
          )}
        </div>
      )}

      {/* Tab 2: Individual (TNCN) */}
      {tab === 'individual' && (
        <div className="space-y-4">
          <form className="grid gap-3 sm:grid-cols-3" onSubmit={e => { e.preventDefault(); void searchPersonal(); }}>
            <label className="field">
              <span>Mã số thuế / CCCD *</span>
              <input
                autoComplete="off"
                disabled={indBusy}
                value={indCode}
                onChange={e => { setIndCode(e.target.value); setIndError(''); setIndData(undefined); }}
                placeholder="10 hoặc 12 chữ số"
              />
            </label>
            <label className="field">
              <span>Họ và tên (tùy chọn)</span>
              <input
                autoComplete="off"
                disabled={indBusy}
                value={indName}
                onChange={e => setIndName(e.target.value)}
                placeholder="Nguyễn Văn A"
              />
            </label>
            <label className="field">
              <span>Địa chỉ (tùy chọn)</span>
              <input
                autoComplete="off"
                disabled={indBusy}
                value={indAddress}
                onChange={e => setIndAddress(e.target.value)}
                placeholder="Tỉnh/Thành phố"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
              <button type="submit" className="btn primary" disabled={!indValid || indBusy}>
                <Search size={14} /> {indBusy ? 'Đang tra…' : 'Tra cứu'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => { setIndCode(''); setIndName(''); setIndAddress(''); setIndData(undefined); setIndError(''); }}
              >
                <RotateCcw size={14} /> Nhập lại
              </button>
              {indValid && <CopyButton key={indMst} value={indMst} label="Sao chép mã" />}
              <a
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A5F] underline"
                href="https://tracuunnt.gdt.gov.vn/tcnnt/mstcn.jsp"
                target="_blank"
                rel="noreferrer"
              >
                Mở cổng Cục Thuế <ExternalLink size={12} />
              </a>
            </div>
          </form>

          {indCode && !indValid && <p role="alert" className="error">Nhập 10 hoặc 12 chữ số.</p>}
          {indError && <p role="alert" className="error">{indError}</p>}

          {indData && (
            indData.found ? (
              <dl className="rounded-lg bg-slate-50 p-4 text-sm">
                <div className="grid gap-1 border-b border-slate-200 py-2 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-slate-600">Mã số thuế</dt>
                  <dd className="font-medium">{indData.taxCode}</dd>
                </div>
                <div className="grid gap-1 border-b border-slate-200 py-2 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-slate-600">Họ và tên</dt>
                  <dd className="font-medium">{indData.name}</dd>
                </div>
                <div className="grid gap-1 border-b border-slate-200 py-2 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-slate-600">Địa chỉ</dt>
                  <dd className="font-medium">{indData.address || '—'}</dd>
                </div>
                <div className="grid gap-1 border-b border-slate-200 py-2 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-slate-600">Cơ quan thuế</dt>
                  <dd className="font-medium">{indData.taxOffice || '—'}</dd>
                </div>
                <div className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-slate-600">Trạng thái</dt>
                  <dd className="font-medium"><StatusBadge status={indData.status} /></dd>
                </div>
              </dl>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                <p>{indData.message}</p>
              </div>
            )
          )}
        </div>
      )}

      {/* Tab 3: Batch lookup */}
      {tab === 'batch' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-semibold text-slate-700">Loại người nộp thuế:</span>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="radio"
                name="batchKind"
                checked={batchKind === 'organization'}
                onChange={() => { setBatchKind('organization'); setBatchData(undefined); }}
              />
              <span>Tổ chức, doanh nghiệp</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="radio"
                name="batchKind"
                checked={batchKind === 'individual'}
                onChange={() => { setBatchKind('individual'); setBatchData(undefined); }}
              />
              <span>Cá nhân (TNCN)</span>
            </label>
          </div>

          <label className="field">
            <div className="flex items-center justify-between gap-2">
              <span>Danh sách mã số thuế — mỗi dòng 1 mã số thuế</span>
              <span className={`font-mono text-xs ${batchCodes.length > 100 ? 'font-bold text-rose-600' : 'text-slate-500'}`}>
                {batchCodes.length}/100 mã số thuế · mã trùng tự bỏ qua
              </span>
            </div>
            <textarea
              rows={5}
              disabled={batchBusy}
              value={batchText}
              onChange={e => { setBatchText(e.target.value); setBatchError(''); }}
              placeholder={'0100109106\n0100109106-005\n0301234567'}
              className="font-mono text-xs"
            />
          </label>

          {batchCodes.length > 100 && (
            <p role="alert" className="error text-xs">Vui lòng nhập tối đa 100 mã số thuế mỗi lần tra cứu.</p>
          )}
          {batchError && <p role="alert" className="error text-xs">{batchError}</p>}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className="btn primary"
              disabled={!batchCodes.length || batchCodes.length > 100 || batchBusy}
              onClick={() => void searchBatch()}
            >
              <Search size={14} /> {batchBusy ? 'Đang tra cứu…' : 'Tra cứu'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={batchBusy}
              onClick={() => { setBatchText(''); setBatchData(undefined); setBatchError(''); }}
            >
              <RotateCcw size={14} /> Nhập lại
            </button>
            {batchData && batchData.items.length > 0 && (
              <button type="button" className="btn" onClick={() => void handleExportExcel()}>
                <Download size={14} /> Tải về Excel (.xlsx)
              </button>
            )}
          </div>

          {batchData && (
            <div className="space-y-3">
              <p className="rounded-lg bg-[#EDF2F7] px-3.5 py-2 text-xs font-medium text-[#1E3A5F]">
                Đã tra xong {batchData.total} mã — Tìm thấy: <strong>{batchData.found}</strong> · Không tìm thấy:{' '}
                <strong>{batchData.notFound}</strong> · Lỗi: <strong>{batchData.errors}</strong> · ⏱{' '}
                {(batchData.elapsedMs / 1000).toFixed(1)}s
              </p>

              <div className="overflow-x-auto overflow-y-visible rounded-lg border border-slate-200 pb-2">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="border-b border-slate-200 px-3 py-2">STT</th>
                      <th className="border-b border-slate-200 px-3 py-2">Mã số thuế</th>
                      <th className="border-b border-slate-200 px-3 py-2">Tên công ty</th>
                      <th className="border-b border-slate-200 px-3 py-2">Địa chỉ</th>
                      <th className="border-b border-slate-200 px-3 py-2">Trạng thái</th>
                      <th className="w-16 border-b border-slate-200 px-2.5 py-2 text-center">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {batchData.items.map((item, idx) => {
                      const isDetailOpen = detailCode === item.taxCode;
                      const openBelow = idx === 0;
                      return (
                        <tr key={item.taxCode} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-3 py-2.5 font-mono text-slate-500">{idx + 1}</td>
                          <td className="px-3 py-2.5">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-slate-900">{item.taxCode}</span>
                              <CellCopyButton value={item.taxCode} label="mã số thuế" />
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-900">
                            {item.found ? (
                              <div className="flex items-start justify-between gap-2">
                                <span>{item.name}</span>
                                <CellCopyButton value={item.name} label="tên công ty" />
                              </div>
                            ) : (
                              <span className="text-rose-600">{item.error || 'Không tìm thấy'}</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {item.address ? (
                              <div className="flex items-start justify-between gap-2">
                                <span>{item.address}</span>
                                <CellCopyButton value={item.address} label="địa chỉ" />
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge status={item.status || (item.found ? 'NNT đang hoạt động' : undefined)} />
                          </td>
                          <td className="relative px-2.5 py-2.5 text-center">
                            {item.found ? (
                              <div className="relative inline-block" ref={isDetailOpen ? popoverRef : undefined}>
                                <button
                                  type="button"
                                  aria-label={`Xem chi tiết ${item.taxCode}`}
                                  aria-expanded={isDetailOpen}
                                  title="Xem tên viết tắt & tên quốc tế"
                                  onClick={() => setDetailCode(isDetailOpen ? null : item.taxCode)}
                                  className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-all ${
                                    isDetailOpen
                                      ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white shadow-sm'
                                      : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-[#1E3A5F]'
                                  }`}
                                >
                                  <Eye size={14} />
                                </button>

                                {isDetailOpen && (
                                  <div
                                    role="dialog"
                                    aria-label={`Chi tiết ${item.taxCode}`}
                                    className={`absolute right-0 z-30 w-80 rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 text-left shadow-xl shadow-slate-900/10 backdrop-blur-md ${
                                      openBelow ? 'top-full mt-2.5' : 'bottom-full mb-2.5'
                                    }`}
                                  >
                                    {/* Speech-bubble pointer */}
                                    <span
                                      aria-hidden
                                      className={`absolute right-2.5 h-3 w-3 rotate-45 border-slate-200/90 bg-white ${
                                        openBelow
                                          ? '-top-1.5 border-t border-l'
                                          : '-bottom-1.5 border-r border-b'
                                      }`}
                                    />
                                    <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
                                      <span className="font-mono text-[11px] font-semibold tracking-wider text-[#1E3A5F]">
                                        CHI TIẾT · {item.taxCode}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label="Đóng chi tiết"
                                        onClick={() => setDetailCode(null)}
                                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                      >
                                        <X size={13} />
                                      </button>
                                    </div>
                                    <div className="space-y-2.5 text-xs">
                                      <div>
                                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                          Tên viết tắt
                                        </div>
                                        <div className="mt-0.5 flex items-center justify-between gap-2 font-medium text-slate-800">
                                          <span>{item.shortName || '—'}</span>
                                          <CellCopyButton value={item.shortName} label="tên viết tắt" />
                                        </div>
                                      </div>
                                      <div>
                                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                          Tên quốc tế
                                        </div>
                                        <div className="mt-0.5 flex items-start justify-between gap-2 font-medium text-slate-800">
                                          <span className="leading-relaxed">{item.internationalName || '—'}</span>
                                          <CellCopyButton value={item.internationalName} label="tên quốc tế" />
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
