import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Copy, FileSpreadsheet, FileText, Plus, Save, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { apiFetch, ApiError, authFetchArrayBuffer, endSession, getAccessToken } from '@/shared/api/httpClient';
import { loadDocDraft, saveDocDraft } from '@/features/personal-storage/personalStorageApi';
import { AiQuotaError, quotaErrorMessage } from '@/features/ai/quota';
import { AiQuotaStatus } from '@/features/ai/AiQuotaStatus';
import { notifyAiUsageChanged, useAiUsage } from '@/features/ai/useAiUsage';
import { MoneyInput } from '@/shared/components/MoneyInput';
import { foldVietnamese, formatVnd } from '@/shared/utils/format';
import { Preview } from './Preview';
import {
  amount,
  blank,
  emptyEntity,
  money,
  render,
  suggest,
  words,
  type Config,
  type Entity,
  type Line,
  type Template,
  type Values,
} from './word';

type SuggestedField = ReturnType<typeof suggest>[number];
type PackageItem = { label: string; price: number };
type BusinessMst = { mst: string; name: string; address: string; status: string; shortName: string };
type DkkdData = {
  mst: string;
  companyName: string;
  address: string;
  representative: string;
  position: string;
  idNumber: string;
  issueDate: string;
  issuePlace: string;
  phone: string;
  email: string;
  dateOfBirth?: string;
  permanentAddress?: string;
};
type InvoiceData = {
  invoiceNumber: string;
  invoiceSeries: string;
  invoiceDate: string;
  sellerName: string;
  sellerTaxId: string;
  buyerName: string;
  buyerTaxId: string;
  subtotal: string;
  vatAmount: string;
  totalAmount: string;
};
const invoiceFieldLabels: Record<keyof InvoiceData, string> = {
  invoiceNumber: 'Số hóa đơn',
  invoiceSeries: 'Ký hiệu hóa đơn',
  invoiceDate: 'Ngày hóa đơn',
  sellerName: 'Tên người bán',
  sellerTaxId: 'Mã số thuế người bán',
  buyerName: 'Tên người mua',
  buyerTaxId: 'Mã số thuế người mua',
  subtotal: 'Tiền trước thuế',
  vatAmount: 'Tiền thuế GTGT',
  totalAmount: 'Tổng tiền thanh toán',
};

async function fetchBinary(path: string): Promise<ArrayBuffer> {
  const hadToken = !!getAccessToken();
  const { res, buffer } = await authFetchArrayBuffer(path);
  if (res.status === 401 && hadToken) {
    endSession('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
  }
  if (!res.ok) {
    throw new Error('Không tải được tệp mẫu gốc (' + res.status + ').');
  }
  return buffer;
}

function matchMstField(field: { key: string; label: string }, biz: BusinessMst): string | null {
  const target = foldVietnamese(field.key + ' ' + field.label);
  if (/\bmst\b|ma so thue|tax.?code/.test(target)) return biz.mst;
  if (/dia chi|address/.test(target)) return biz.address;
  if (/viet tat|short/.test(target)) return biz.shortName || biz.name;
  if (/ten.*(cong ty|doanh nghiep|don vi|khach hang|ben b|doi tac)|company|ten_dn|ten_cty/.test(target)) {
    return biz.name;
  }
  return null;
}

function matchDkkdField(field: { key: string; label: string }, data: DkkdData): string | null {
  const target = foldVietnamese(field.key + ' ' + field.label);
  if (/\bmst\b|ma so thue|tax.?code/.test(target)) return data.mst || null;
  if (/nguoi dai dien|dai dien|giam doc|ho ten/.test(target)) return data.representative || null;
  if (/chuc vu|position/.test(target)) return data.position || null;
  if (/cccd|cmnd|ho chieu|so giay to|id_number/.test(target)) return data.idNumber || null;
  if (/ngay cap/.test(target)) return data.issueDate || null;
  if (/ngay sinh|date of birth/.test(target)) return data.dateOfBirth || null;
  if (/noi cap/.test(target)) return data.issuePlace || null;
  if (/dien thoai|sdt|phone|tel/.test(target)) return data.phone || null;
  if (/email|thu dien tu/.test(target)) return data.email || null;
  if (/dia chi thuong tru|permanent address/.test(target)) return data.permanentAddress || null;
  if (/dia chi|address/.test(target)) return data.address || null;
  if (/ten.*(cong ty|doanh nghiep|don vi|khach hang|ben b|doi tac|giao dich)|company|ten_dn|ten_cty/.test(target)) {
    return data.companyName || null;
  }
  return null;
}

export default function Workspace({ mode, initialCategory = 'ALL' }: { mode: string; initialCategory?: 'ALL' | 'CONTRACT' }) {
  if (mode === 'import') return <ImportWorkspace />;
  return <FillWorkspace initialCategory={initialCategory} />;
}

function ImportWorkspace() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<'FORM' | 'CONTRACT'>('FORM');
  const [provider, setProvider] = useState('Chung');
  const [fields, setFields] = useState<SuggestedField[]>([]);
  const [trialValues, setTrialValues] = useState<Values>({});
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadDocx(fileObj: File) {
    setError('');
    setNotice('');
    setPreviewBlob(null);
    try {
      const buf = await fileObj.arrayBuffer();
      const detected = suggest(buf);
      setFile(fileObj);
      setBuffer(buf);
      setFields(detected);
      if (!name.trim()) {
        setName(fileObj.name.replace(/\.docx$/i, ''));
      }
      const defaults: Values = {};
      for (const f of detected) {
        defaults[f.key] = f.kind === 'checkbox' ? false : f.label;
      }
      setTrialValues(defaults);
    } catch (e) {
      setFile(null);
      setBuffer(null);
      setFields([]);
      setError(e instanceof Error ? e.message : 'Không đọc được tệp Word.');
    }
  }

  async function loadSample(samplePath: string, sampleName: string, sampleCategory: 'FORM' | 'CONTRACT') {
    setError('');
    setNotice('');
    try {
      const res = await fetch(samplePath);
      if (!res.ok) throw new Error('Không tải được tệp mẫu.');
      const blob = await res.blob();
      const sampleFile = new File([blob], sampleName, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      setCategory(sampleCategory);
      setName(sampleCategory === 'CONTRACT' ? 'Hợp đồng dịch vụ mẫu' : 'Phiếu yêu cầu mẫu');
      await loadDocx(sampleFile);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không mở được mẫu.');
    }
  }

  function buildConfig(): Config {
    return {
      name: name.trim(),
      category,
      provider: provider.trim(),
      fields: fields
        .filter(f => f.enabled)
        .map(({ id, kind, key, label, required }) => ({ id, kind, key: key.trim(), label: label.trim(), required })),
    };
  }

  function handleTrialRender() {
    if (!buffer) return;
    setError('');
    try {
      const config = buildConfig();
      const sampleEntity: Entity = {
        name: 'Công ty TNHH Giải pháp Kế toán Demo',
        taxCode: '0101234567',
        address: 'Hà Nội',
      };
      const sampleRows: Line[] = [{ service: 'Dịch vụ chữ ký số 1 năm', quantity: 1, price: 756000, fee: 0 }];
      const blob = render(buffer, config, trialValues, sampleEntity, sampleRows);
      setPreviewBlob(blob);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lỗi kết xuất thử.');
    }
  }

  async function handlePublish() {
    if (!file || !buffer || busy) return;
    setError('');
    setNotice('');
    const config = buildConfig();
    if (!config.name) {
      setError('Vui lòng nhập tên mẫu.');
      return;
    }
    if (!config.fields.length) {
      setError('Chọn ít nhất một ô điền trước khi công bố.');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('config', new Blob([JSON.stringify(config)], { type: 'application/json' }));
      form.append('file', file);
      const saved = await apiFetch<Template>('/templates', { method: 'POST', body: form });
      await queryClient.invalidateQueries({ queryKey: ['templates'] });
      setNotice(`Đã công bố mẫu "${saved.name}" (#${saved.id}) vào thư viện.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không công bố được mẫu.');
    } finally {
      setBusy(false);
    }
  }

  if (previewBlob) {
    return (
      <section className="panel p-5">
        <Preview file={previewBlob} name={name.trim() || 'mau-thu'} back={() => setPreviewBlob(null)} />
      </section>
    );
  }

  return (
    <section className="panel space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">Tải mẫu Word (.docx) và cấu hình ô điền</h2>
          <p className="text-sm text-slate-600">
            Hệ thống tự nhận diện đoạn chấm, sau dấu hai chấm, ô bảng và checkbox. Tối đa 10 MB.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn text-xs" onClick={() => void loadSample('/phieu.docx', 'phieu.docx', 'FORM')}>
            Dùng thử mẫu Phiếu
          </button>
          <button type="button" className="btn text-xs" onClick={() => void loadSample('/hop-dong.docx', 'hop-dong.docx', 'CONTRACT')}>
            Dùng thử mẫu Hợp đồng
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="field">
          <span>Tệp Word (.docx)</span>
          <input
            type="file"
            accept=".docx"
            onChange={e => {
              const selected = e.target.files?.[0];
              if (selected) void loadDocx(selected);
            }}
          />
        </label>
        <label className="field">
          <span>Tên mẫu</span>
          <input value={name} maxLength={200} placeholder="VD: Phiếu yêu cầu CKS Viettel" onChange={e => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Phân loại</span>
          <select value={category} onChange={e => setCategory(e.target.value as 'FORM' | 'CONTRACT')}>
            <option value="FORM">Phiếu yêu cầu (FORM)</option>
            <option value="CONTRACT">Hợp đồng bảng giá (CONTRACT)</option>
          </select>
        </label>
        <label className="field">
          <span>Nhà cung cấp</span>
          <input value={provider} maxLength={80} placeholder="VD: Viettel, VNPT, Chung" onChange={e => setProvider(e.target.value)} />
        </label>
      </div>

      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">{notice}</p>}

      {buffer && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Danh sách vị trí gợi ý ({fields.filter(f => f.enabled).length}/{fields.length} đang bật)
            </h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={handleTrialRender}>
                Thử kết xuất
              </button>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void handlePublish()}>
                <Upload size={15} />
                {busy ? 'Đang công bố…' : 'Công bố mẫu'}
              </button>
            </div>
          </div>

          {!fields.length ? (
            <p className="rounded border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Không tìm thấy vị trí điền tự động nào trong tệp này.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="p-2.5">Dùng</th>
                    <th className="p-2.5">Loại</th>
                    <th className="p-2.5">Nhãn hiển thị</th>
                    <th className="p-2.5">Mã biến</th>
                    <th className="p-2.5">Bắt buộc</th>
                    <th className="p-2.5">Ngữ cảnh trong Word</th>
                  </tr>
                </thead>
                <tbody>
                  {fields.map((f, idx) => (
                    <tr key={f.id} className="border-t border-slate-200">
                      <td className="p-2.5">
                        <input
                          type="checkbox"
                          checked={f.enabled}
                          onChange={e => setFields(prev => prev.map((item, i) => i === idx ? { ...item, enabled: e.target.checked } : item))}
                        />
                      </td>
                      <td className="p-2.5 font-mono text-xs text-slate-500">{f.kind}</td>
                      <td className="p-2.5">
                        <input
                          className="control min-h-8 py-1 text-sm"
                          value={f.label}
                          disabled={!f.enabled}
                          onChange={e => setFields(prev => prev.map((item, i) => i === idx ? { ...item, label: e.target.value } : item))}
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          className="control min-h-8 py-1 font-mono text-xs"
                          value={f.key}
                          disabled={!f.enabled}
                          onChange={e => setFields(prev => prev.map((item, i) => i === idx ? { ...item, key: e.target.value } : item))}
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="checkbox"
                          checked={f.required}
                          disabled={!f.enabled}
                          onChange={e => setFields(prev => prev.map((item, i) => i === idx ? { ...item, required: e.target.checked } : item))}
                        />
                      </td>
                      <td className="max-w-xs truncate p-2.5 text-xs text-slate-500" title={f.context}>
                        {f.context}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function FillWorkspace({ initialCategory }: { initialCategory: 'ALL' | 'CONTRACT' }) {
  const aiUsageQuery = useAiUsage();
  const templatesQuery = useQuery({
    queryKey: ['templates'],
    queryFn: () => apiFetch<Template[]>('/templates'),
  });
  const entitiesQuery = useQuery({
    queryKey: ['template-entities'],
    queryFn: () => apiFetch<Entity[]>('/templates/entities'),
  });
  const packagesQuery = useQuery({
    queryKey: ['tax-packages'],
    queryFn: () => apiFetch<PackageItem[]>('/tax/packages'),
  });

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'FORM' | 'CONTRACT'>(initialCategory);
  const [providerFilter, setProviderFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [localSample, setLocalSample] = useState<{ template: Template; buffer: ArrayBuffer } | null>(null);
  const [bufferCache, setBufferCache] = useState<Record<number, ArrayBuffer>>({});
  const [loadingId, setLoadingId] = useState<number | null>(null);

  const [values, setValues] = useState<Values>({});
  const [editedKeys, setEditedKeys] = useState<Record<string, boolean>>({});
  const [mstInput, setMstInput] = useState('');
  const [mstBusy, setMstBusy] = useState(false);
  const [mstNotice, setMstNotice] = useState('');
  const [ocrFiles, setOcrFiles] = useState<File[]>([]);
  const [ocrDocumentType, setOcrDocumentType] = useState<'BUSINESS_LICENSE' | 'IDENTITY_CARD' | 'INVOICE'>('BUSINESS_LICENSE');
  const [ocrPreviews, setOcrPreviews] = useState<Array<{ name: string; url: string; type: string }>>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrNotice, setOcrNotice] = useState('');
  const [ocrConsent, setOcrConsent] = useState(false);
  const [ocrResult, setOcrResult] = useState<DkkdData | InvoiceData | null>(null);
  const ocrRequestSeq = useRef(0);
  useEffect(() => {
    const previews = ocrFiles.map(file => ({ name: file.name, url: URL.createObjectURL(file), type: file.type }));
    setOcrPreviews(previews);
    return () => previews.forEach(item => URL.revokeObjectURL(item.url));
  }, [ocrFiles]);
  const [copiedInfo, setCopiedInfo] = useState(false);

  const [entityIndex, setEntityIndex] = useState<string>('0');
  const [customEntity, setCustomEntity] = useState<Entity>(emptyEntity);
  const [rows, setRows] = useState<Line[]>([{ ...blank }]);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [error, setError] = useState('');
  const [searchParams] = useSearchParams();
  const [draftId, setDraftId] = useState<number | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftNotice, setDraftNotice] = useState('');
  const [draftWarning, setDraftWarning] = useState('');
  const loadedDraftParam = useRef<string | null>(null);
  const draftLoadSeq = useRef(0);

  const templates = templatesQuery.data ?? [];
  const providers = useMemo(() => {
    const set = new Set(templates.map(t => t.provider).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = foldVietnamese(search);
    return templates.filter(t => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (providerFilter !== 'ALL' && t.provider !== providerFilter) return false;
      if (q && !foldVietnamese(`${t.name} ${t.provider} ${t.category}`).includes(q)) return false;
      return true;
    });
  }, [templates, categoryFilter, providerFilter, search]);

  const activeTemplate = localSample?.template ?? templates.find(t => t.id === selectedId) ?? null;
  const activeBuffer = localSample ? localSample.buffer : (selectedId !== null ? bufferCache[selectedId] : undefined);

  const entities = entitiesQuery.data ?? [];
  const activeEntity: Entity =
    entityIndex === 'custom'
      ? customEntity
      : (entities[Number(entityIndex)] ?? customEntity);

  const totalAmount = rows.reduce((sum, r) => sum + amount(r), 0);

  useEffect(() => {
    const dp = searchParams.get('draftId');
    if (!dp || loadedDraftParam.current === dp || !templatesQuery.isSuccess) return;
    loadedDraftParam.current = dp;
    const id = Number(dp);
    if (!Number.isFinite(id)) return;
    const reqSeq = ++draftLoadSeq.current;
    loadDocDraft<{
      templateId?: number;
      templateName?: string;
      entityIndex?: string;
      customEntity?: Entity;
      values?: Values;
      rows?: Line[];
    }>(id)
      .then(async (data) => {
        if (draftLoadSeq.current !== reqSeq) return;
        setDraftId(id);
        if (data.values) setValues(data.values);
        if (Array.isArray(data.rows) && data.rows.length > 0) setRows(data.rows);
        if (data.entityIndex !== undefined) setEntityIndex(data.entityIndex);
        if (data.customEntity) setCustomEntity(data.customEntity);
        const tpl = templates.find((t) => t.id === data.templateId);
        if (tpl) {
          setSelectedId(tpl.id);
          if (!bufferCache[tpl.id]) {
            const buf = await fetchBinary(`/templates/${tpl.id}/original`);
            if (draftLoadSeq.current !== reqSeq) return;
            setBufferCache((prev) => ({ ...prev, [tpl.id]: buf }));
          }
          setDraftNotice(`Đã mở bản nháp #${id} (${tpl.name}).`);
        } else {
          setDraftWarning(
            `Mẫu gốc "${data.templateName ?? '#' + data.templateId}" không còn trên hệ thống (đã bị rút). Dữ liệu và giá lúc lưu vẫn được giữ nguyên — hãy chọn mẫu khác bên trái nếu muốn xuất lại.`
          );
        }
      })
      .catch((e) => {
        if (draftLoadSeq.current !== reqSeq) return;
        setError(e instanceof Error ? e.message : 'Không mở được bản nháp.');
      });
  }, [searchParams, templatesQuery.isSuccess, templates]);

  async function handleSaveDraft() {
    if (!activeTemplate) return;
    const saveSeq = draftLoadSeq.current;
    setError('');
    setDraftNotice('');
    setDraftBusy(true);
    try {
      const saved = await saveDocDraft({
        id: draftId,
        templateId: activeTemplate.id,
        title: activeTemplate.name,
        payload: {
          templateId: activeTemplate.id,
          templateName: activeTemplate.name,
          entityIndex,
          customEntity,
          values,
          rows,
          savedAt: new Date().toISOString(),
        },
      });
      if (draftLoadSeq.current !== saveSeq) return;
      setDraftId(saved.id);
      setDraftNotice(`Đã lưu bản nháp "${saved.name}" vào Tệp của tôi.`);
    } catch (e) {
      if (draftLoadSeq.current !== saveSeq) return;
      setError(e instanceof Error ? e.message : 'Không lưu được bản nháp.');
    } finally {
      if (draftLoadSeq.current === saveSeq) {
        setDraftBusy(false);
      }
    }
  }

  async function selectTemplate(tpl: Template) {
    draftLoadSeq.current += 1;
    setDraftBusy(false);
    setError('');
    setMstNotice('');
    setDraftId(null);
    setDraftNotice('');
    setDraftWarning('');
    setPreviewBlob(null);
    setLocalSample(null);
    setSelectedId(tpl.id);
    setValues({});
    setEditedKeys({});
    if (!bufferCache[tpl.id]) {
      setLoadingId(tpl.id);
      try {
        const buf = await fetchBinary(`/templates/${tpl.id}/original`);
        setBufferCache(prev => ({ ...prev, [tpl.id]: buf }));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không tải được tệp mẫu.');
      } finally {
        setLoadingId(null);
      }
    }
  }

  async function useBuiltInSample(samplePath: string, category: 'FORM' | 'CONTRACT', label: string) {
    draftLoadSeq.current += 1;
    setDraftBusy(false);
    setError('');
    setMstNotice('');
    setDraftId(null);
    setDraftNotice('');
    setDraftWarning('');
    setPreviewBlob(null);
    setSelectedId(null);
    try {
      const res = await fetch(samplePath);
      if (!res.ok) throw new Error('Không tải được mẫu dựng sẵn.');
      const buf = await res.arrayBuffer();
      const detected = suggest(buf);
      const tpl: Template = {
        id: -1,
        name: label,
        category,
        provider: 'Mẫu hệ thống',
        fields: detected.map(({ id, kind, key, label: lbl }) => ({
          id,
          kind,
          key,
          label: lbl,
          required: false,
        })),
      };
      setLocalSample({ template: tpl, buffer: buf });
      setValues({});
      setEditedKeys({});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không mở được mẫu dựng sẵn.');
    }
  }

  async function handleMstFill() {
    if (!activeTemplate) return;
    const mst = mstInput.trim();
    if (!/^[0-9]{10}(-[0-9]{3})?$/.test(mst)) {
      setError('Nhập MST doanh nghiệp 10 chữ số (hoặc kèm -xxx) để tra cứu.');
      return;
    }
    setError('');
    setMstNotice('');
    setMstBusy(true);
    try {
      const biz = await apiFetch<BusinessMst>('/tax/mst/' + mst);
      let matched = 0;
      setValues(prev => {
        const next = { ...prev };
        for (const f of activeTemplate.fields) {
          if (f.kind === 'checkbox' || editedKeys[f.key]) continue;
          const val = matchMstField(f, biz);
          if (val) {
            next[f.key] = val;
            matched++;
          }
        }
        return next;
      });
      setMstNotice(
        matched > 0
          ? `Đã điền ${matched} trường từ MST ${biz.mst} (${biz.name}).`
          : `Đã tra được ${biz.name} (${biz.mst}), nhưng không có biến nào trùng tên tự động — bạn có thể sao chép hoặc nhập tay.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tra được MST.');
    } finally {
      setMstBusy(false);
    }
  }

  async function handleOcrFill() {
    if (!activeTemplate || !ocrFiles.length) return;
    if (!ocrConsent) { setError('Hãy xác nhận đồng ý gửi tài liệu đến dịch vụ AI bên ngoài.'); return; }
    if (ocrDocumentType === 'INVOICE' && ocrFiles.length !== 1) { setError('Hãy chọn đúng 1 tệp để phân tích hóa đơn.'); return; }
    const requestSeq = ++ocrRequestSeq.current;
    setError(''); setOcrNotice(''); setOcrResult(null); setOcrBusy(true);
    try {
      const form = new FormData();
      ocrFiles.forEach(f => form.append('files', f));
      const requestId = crypto.randomUUID();
      form.append('request', new Blob([JSON.stringify({ documentType: ocrDocumentType, consent: true, requestId })], { type: 'application/json' }));
      const response = await apiFetch<{ documentType: string; fields: DkkdData | InvoiceData; model: string }>('/ai/ocr', { method: 'POST', body: form });
      if (requestSeq !== ocrRequestSeq.current) return;
      setOcrResult(response.fields);
      setOcrNotice(ocrDocumentType === 'INVOICE'
        ? 'Hãy đối chiếu với hóa đơn gốc. Kết quả chỉ dùng để xem và sửa tạm thời.'
        : 'Đã phân tích. Hãy kiểm tra và chỉnh sửa dữ liệu trước khi áp dụng vào biểu mẫu.');
    } catch (e) {
      if (requestSeq !== ocrRequestSeq.current) return;
      const code = e instanceof ApiError ? e.code : e instanceof AiQuotaError ? e.code : undefined;
      setError(quotaErrorMessage(code, e instanceof Error ? e.message : 'Không phân tích được tài liệu.'));
    } finally {
      if (requestSeq === ocrRequestSeq.current) setOcrBusy(false);
      notifyAiUsageChanged();
    }
  }

  function applyOcrResult() {
    if (!activeTemplate || !ocrResult || ocrDocumentType === 'INVOICE' || 'invoiceNumber' in ocrResult) return;
    let matched = 0;
    setValues(prev => {
      const next = { ...prev };
      for (const field of activeTemplate.fields) {
        if (field.kind === 'checkbox' || editedKeys[field.key] || String(prev[field.key] ?? '').trim()) continue;
        const value = matchDkkdField(field, ocrResult);
        if (value) { next[field.key] = value; matched++; }
      }
      return next;
    });
    if (ocrResult.mst && !mstInput.trim()) setMstInput(ocrResult.mst);
    setOcrNotice(matched ? `Đã áp dụng ${matched} trường còn trống; dữ liệu bạn đã nhập được giữ nguyên.` : 'Không có trường còn trống phù hợp để áp dụng.');
  }

  async function handleCopyFormInfo() {
    if (!activeTemplate) return;
    const lines = activeTemplate.fields
      .map(f => {
        const val = values[f.key];
        if (typeof val === 'boolean') return `${f.label}: ${val ? 'Có' : 'Không'}`;
        if (!val) return '';
        return `${f.label}: ${val}`;
      })
      .filter(Boolean);
    if (!lines.length) return;
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopiedInfo(true);
    window.setTimeout(() => setCopiedInfo(false), 1800);
  }

  function handleRender() {
    if (!activeTemplate || !activeBuffer) return;
    setError('');
    try {
      const blob = render(activeBuffer, activeTemplate, values, activeEntity, rows);
      setPreviewBlob(blob);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không kết xuất được tệp Word.');
    }
  }

  if (previewBlob && activeTemplate) {
    return (
      <section className="panel p-5">
        <Preview file={previewBlob} name={activeTemplate.name} back={() => setPreviewBlob(null)} />
      </section>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
      <aside className="panel space-y-4 p-4">
        <div className="space-y-2">
          <label className="field">
            <span>Tìm mẫu</span>
            <div className="relative flex items-center">
              <Search size={15} className="pointer-events-none absolute left-3 text-slate-400" />
              <input
                value={search}
                placeholder="Tên mẫu hoặc nhà cung cấp…"
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Lọc theo loại"
              className="control text-xs"
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value as 'ALL' | 'FORM' | 'CONTRACT')}
            >
              <option value="ALL">Tất cả loại</option>
              <option value="FORM">Phiếu yêu cầu</option>
              <option value="CONTRACT">Hợp đồng</option>
            </select>
            <select
              aria-label="Lọc theo nhà cung cấp"
              className="control text-xs"
              value={providerFilter}
              onChange={e => setProviderFilter(e.target.value)}
            >
              <option value="ALL">Mọi NCC</option>
              {providers.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
        </div>

        {templatesQuery.isPending ? (
          <p role="status" className="text-sm text-slate-500">Đang tải thư viện mẫu…</p>
        ) : templatesQuery.isError ? (
          <div className="space-y-2">
            <p className="error">Không tải được danh sách mẫu.</p>
            <button type="button" className="btn" onClick={() => templatesQuery.refetch()}>Thử lại</button>
          </div>
        ) : !filteredTemplates.length ? (
          <div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3.5 text-xs text-slate-600">
            <p>Chưa có mẫu phù hợp trong thư viện máy chủ.</p>
            <button
              type="button"
              className="btn w-full justify-center text-xs"
              onClick={() => void useBuiltInSample(categoryFilter === 'CONTRACT' ? '/hop-dong.docx' : '/phieu.docx', categoryFilter === 'CONTRACT' ? 'CONTRACT' : 'FORM', categoryFilter === 'CONTRACT' ? 'Hợp đồng dịch vụ mẫu' : 'Phiếu yêu cầu mẫu')}
            >
              Mở tệp mẫu dựng sẵn
            </button>
          </div>
        ) : (
          <ul className="space-y-2">
            {filteredTemplates.map(tpl => {
              const active = activeTemplate?.id === tpl.id;
              return (
                <li key={tpl.id}>
                  <button
                    type="button"
                    onClick={() => void selectTemplate(tpl)}
                    className={
                      'w-full rounded-lg border p-3 text-left transition-colors ' +
                      (active
                        ? 'border-[#1E3A5F] bg-[#EDF2F7] text-[#1E3A5F]'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50')
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-sm">{tpl.name}</span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                        {tpl.category === 'CONTRACT' ? 'Hợp đồng' : 'Phiếu'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{tpl.provider || 'Chung'} · {tpl.fields.length} trường</p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <section className="panel space-y-5 p-5 sm:p-6">
        {draftWarning && (
          <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            {draftWarning}
          </div>
        )}
        {draftNotice && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
            <span>{draftNotice}</span>
            <Link to="/library?tool=personal" className="font-semibold underline text-[#1E3A5F]">Mở Tệp của tôi</Link>
          </div>
        )}
        {!activeTemplate ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 text-center text-slate-500">
            <FileText size={28} className="text-slate-400" />
            <p className="text-sm font-medium text-slate-700">Chọn một mẫu ở cột bên trái để bắt đầu điền thông tin</p>
            <p className="text-xs">Hỗ trợ tra MST tự điền, bảng giá hợp đồng và xuất DOCX / In PDF A4.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{activeTemplate.name}</h2>
                <p className="text-xs text-slate-500">
                  {activeTemplate.category === 'CONTRACT' ? 'Hợp đồng bảng giá' : 'Phiếu yêu cầu'} · {activeTemplate.provider || 'Chung'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn inline-flex items-center gap-1.5"
                  onClick={() => void handleCopyFormInfo()}
                >
                  <Copy size={14} />
                  {copiedInfo ? 'Đã chép' : 'Copy thông tin'}
                </button>
                <button
                  type="button"
                  className="btn inline-flex items-center gap-1.5"
                  disabled={draftBusy}
                  onClick={() => void handleSaveDraft()}
                >
                  <Save size={14} />
                  {draftBusy ? 'Đang lưu nháp…' : 'Lưu nháp'}
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={!activeBuffer || loadingId !== null}
                  onClick={handleRender}
                >
                  {loadingId !== null ? 'Đang tải mẫu…' : 'Xem trước & Xuất'}
                </button>
              </div>
            </div>

            {error && <p role="alert" className="error">{error}</p>}

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-end gap-2.5">
                  <label className="field min-w-[200px] flex-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Building2 size={14} className="text-[#1E3A5F]" />
                      Điền nhanh từ MST doanh nghiệp (tùy chọn)
                    </span>
                    <input
                      value={mstInput}
                      placeholder="Nhập 10 chữ số MST (VD: 0101234567)"
                      onChange={e => setMstInput(e.target.value)}
                    />
                  </label>
                  <button type="button" className="btn" disabled={mstBusy} onClick={() => void handleMstFill()}>
                    {mstBusy ? 'Đang tra…' : 'Tra & điền'}
                  </button>
                </div>
                {mstNotice && <p role="status" className="mt-2 text-xs font-medium text-emerald-800">{mstNotice}</p>}
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-end gap-2.5">
                  <label className="field min-w-[200px] flex-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Sparkles size={14} className="text-[#1E3A5F]" />
                      {ocrDocumentType === 'INVOICE' ? 'Hóa đơn cần đọc (chọn đúng 1 tệp)' : 'Tài liệu cần đọc (tối đa 10 ảnh hoặc trang PDF)'}
                    </span>
                    <input
                      key={ocrDocumentType}
                      type="file"
                      multiple={ocrDocumentType !== 'INVOICE'}
                      accept=".png,.jpg,.jpeg,.webp,.pdf"
                      className="file:mr-3 file:rounded file:border-0 file:bg-[#EDF2F7] file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-[#1E3A5F]"
                      onChange={e => {
                        const selected = Array.from(e.target.files ?? []);
                        const maxFiles = ocrDocumentType === 'INVOICE' ? 1 : 10;
                        if (selected.length > maxFiles) {
                          setError(ocrDocumentType === 'INVOICE' ? 'Hóa đơn chỉ được chọn đúng 1 tệp.' : 'Mỗi lượt chỉ chọn tối đa 10 tệp.');
                          e.currentTarget.value = '';
                          ocrRequestSeq.current++;
                          setOcrFiles([]);
                          setOcrBusy(false);
                          setOcrConsent(false);
                          setOcrResult(null);
                          setOcrNotice('');
                          return;
                        }
                        ocrRequestSeq.current++;
                        setError('');
                        setOcrFiles(selected);
                        setOcrBusy(false);
                        setOcrConsent(false);
                        setOcrResult(null);
                        setOcrNotice('');
                      }}
                    />
                  </label>
                  <label className="field min-w-44"><span>Loại giấy tờ</span><select value={ocrDocumentType} onChange={e => {
                    const nextType = e.target.value as typeof ocrDocumentType;
                    ocrRequestSeq.current++;
                    setOcrDocumentType(nextType);
                    setOcrFiles([]);
                    setOcrBusy(false);
                    setOcrConsent(false);
                    setOcrResult(null);
                    setOcrNotice('');
                  }}><option value="BUSINESS_LICENSE">Đăng ký doanh nghiệp</option><option value="IDENTITY_CARD">Giấy tờ tùy thân</option><option value="INVOICE">Hóa đơn</option></select></label>
                  <button
                    type="button"
                    className="btn"
                    disabled={!ocrFiles.length || (ocrDocumentType === 'INVOICE' && ocrFiles.length !== 1) || !ocrConsent || ocrBusy}
                    onClick={() => void handleOcrFill()}
                  >
                    {ocrBusy ? 'Đang phân tích…' : 'Phân tích tài liệu'}
                  </button>
                </div>
                <AiQuotaStatus query={aiUsageQuery} kind="ocr" compact />
                <label className="mt-3 flex items-start gap-2 text-xs text-slate-600">
                  <input type="checkbox" checked={ocrConsent} onChange={e => setOcrConsent(e.target.checked)} className="mt-0.5 accent-[#1E3A5F]" />
                  <span>Tôi đồng ý gửi tài liệu đã chọn đến dịch vụ AI bên ngoài để phân tích. Tài liệu không được lưu lâu dài trong AccOffice.</span>
                </label>
                {ocrFiles.length > 0 && <div className="mt-2 grid gap-2 sm:grid-cols-3">{ocrFiles.map((file, index) => <div key={`${file.name}-${index}`} className="overflow-hidden rounded-lg border border-slate-200 bg-white"><div className="px-2 py-1.5 text-xs text-slate-600">{file.name} · {(file.size / 1024).toFixed(0)} KB</div>{file.type.startsWith('image/')&&ocrPreviews[index]&&<img src={ocrPreviews[index].url} alt={`Xem trước ${file.name}`} className="max-h-36 w-full object-contain"/>}{file.type==='application/pdf'&&ocrPreviews[index]&&<iframe title={`Xem trước ${file.name}`} src={ocrPreviews[index].url} className="h-40 w-full"/>}</div>)}</div>}
                {ocrResult && ocrDocumentType === 'INVOICE' && 'invoiceNumber' in ocrResult && <div className="mt-3 rounded-lg border border-blue-200 bg-white p-3">
                  <p className="mb-2 text-xs font-semibold text-slate-700">Kết quả trích xuất hóa đơn — kiểm tra và chỉnh sửa</p>
                  <div className="grid gap-2 sm:grid-cols-2">{(Object.keys(invoiceFieldLabels) as (keyof InvoiceData)[]).map(key => <label key={key} className="text-xs text-slate-500">{invoiceFieldLabels[key]}<input value={ocrResult[key]} onChange={e => setOcrResult(prev => prev && 'invoiceNumber' in prev ? { ...prev, [key]: e.target.value } : prev)} className="mt-1 w-full rounded border border-slate-200 px-2 py-1.5 text-sm text-slate-800" /></label>)}</div>
                  <div className="mt-3 flex gap-2"><button type="button" className="btn" onClick={() => setOcrResult(null)}>Hủy kết quả</button><button type="button" className="btn" disabled={ocrBusy} onClick={() => void handleOcrFill()}>Thử lại</button></div>
                </div>}
                {ocrResult && ocrDocumentType !== 'INVOICE' && <div className="mt-3 rounded-lg border border-blue-200 bg-white p-3">
                  <p className="mb-2 text-xs font-semibold text-slate-700">Kết quả trích xuất — hãy xác nhận trước khi áp dụng</p>
                  <div className="grid gap-2 sm:grid-cols-2">{Object.entries(ocrResult).map(([key, value]) => value ? <label key={key} className="text-xs text-slate-500">{key}<input value={value} onChange={e => setOcrResult(prev => prev ? { ...prev, [key]: e.target.value } : prev)} className="mt-1 w-full rounded border border-slate-200 px-2 py-1.5 text-sm text-slate-800" /></label> : null)}</div>
                  <div className="mt-3 flex gap-2"><button type="button" className="btn" onClick={applyOcrResult}>Áp dụng vào trường còn trống</button><button type="button" className="btn" onClick={() => setOcrResult(null)}>Hủy kết quả</button><button type="button" className="btn" disabled={ocrBusy} onClick={() => void handleOcrFill()}>Thử lại</button></div>
                </div>}
                {ocrNotice && <p role="status" className="mt-2 text-xs font-medium text-emerald-800">{ocrNotice}</p>}
              </div>
            </div>

            {activeTemplate.category === 'CONTRACT' && (
              <div className="space-y-4 rounded-lg border border-slate-200 p-4">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <FileSpreadsheet size={15} className="text-[#1E3A5F]" />
                  Thông tin Bên A &amp; Bảng giá dịch vụ
                </h3>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="field sm:col-span-2">
                    <span>Pháp nhân bên A</span>
                    <select value={entityIndex} onChange={e => setEntityIndex(e.target.value)}>
                      {entities.map((ent, idx) => (
                        <option key={idx} value={String(idx)}>
                          {ent.name} (MST: {ent.taxCode})
                        </option>
                      ))}
                      <option value="custom">Nhập tay pháp nhân khác…</option>
                    </select>
                  </label>
                  {entityIndex === 'custom' && (
                    <>
                      <label className="field">
                        <span>Tên pháp nhân bên A</span>
                        <input value={customEntity.name} onChange={e => setCustomEntity(p => ({ ...p, name: e.target.value }))} />
                      </label>
                      <label className="field">
                        <span>MST bên A</span>
                        <input value={customEntity.taxCode} onChange={e => setCustomEntity(p => ({ ...p, taxCode: e.target.value }))} />
                      </label>
                      <label className="field sm:col-span-2">
                        <span>Địa chỉ bên A</span>
                        <input value={customEntity.address} onChange={e => setCustomEntity(p => ({ ...p, address: e.target.value }))} />
                      </label>
                    </>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Chi tiết gói dịch vụ</span>
                    <div className="flex flex-wrap gap-1.5">
                      {packagesQuery.data?.map(pkg => (
                        <button
                          key={pkg.label}
                          type="button"
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:border-[#1E3A5F] hover:text-[#1E3A5F]"
                          onClick={() => setRows(prev => [...prev, { service: pkg.label, quantity: 1, price: pkg.price, fee: 0 }])}
                        >
                          + {pkg.label} ({formatVnd(pkg.price)})
                        </button>
                      ))}
                      <button
                        type="button"
                        className="btn text-xs"
                        onClick={() => setRows(prev => [...prev, { ...blank }])}
                      >
                        <Plus size={13} /> Thêm dòng
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {rows.map((row, idx) => (
                      <div key={idx} className="grid items-end gap-2 rounded border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-[2fr_72px_1fr_1fr_auto]">
                        <label className="field">
                          <span className="text-xs">Tên dịch vụ</span>
                          <input
                            value={row.service}
                            placeholder="VD: Chữ ký số 2 năm"
                            onChange={e => setRows(prev => prev.map((r, i) => i === idx ? { ...r, service: e.target.value } : r))}
                          />
                        </label>
                        <label className="field">
                          <span className="text-xs">SL</span>
                          <input
                            type="number"
                            min={1}
                            value={row.quantity}
                            onChange={e => setRows(prev => prev.map((r, i) => i === idx ? { ...r, quantity: Math.max(1, Math.trunc(Number(e.target.value) || 1)) } : r))}
                          />
                        </label>
                        <div className="field">
                          <label htmlFor={`row-price-${idx}`} className="text-xs">Đơn giá</label>
                          <MoneyInput
                            id={`row-price-${idx}`}
                            value={String(row.price)}
                            maxDigits={12}
                            suffix="đ"
                            onValueChange={v => setRows(prev => prev.map((r, i) => i === idx ? { ...r, price: v === '' ? 0 : Number(v) } : r))}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`row-fee-${idx}`} className="text-xs">Phí khác</label>
                          <MoneyInput
                            id={`row-fee-${idx}`}
                            value={String(row.fee)}
                            maxDigits={12}
                            suffix="đ"
                            onValueChange={v => setRows(prev => prev.map((r, i) => i === idx ? { ...r, fee: v === '' ? 0 : Number(v) } : r))}
                          />
                        </div>
                        <button
                          type="button"
                          className="btn"
                          aria-label={`Xóa dòng ${idx + 1}`}
                          disabled={rows.length === 1}
                          onClick={() => setRows(prev => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#EDF2F7] px-3.5 py-2.5 text-sm">
                    <span className="font-medium text-slate-700">
                      Bằng chữ: <strong className="text-slate-900">{words(totalAmount)}</strong>
                    </span>
                    <span className="font-semibold tabular-nums text-[#1E3A5F]">
                      Tổng cộng: {money(totalAmount)} đ
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {activeTemplate.fields.map(field => {
                if (field.kind === 'checkbox') {
                  return (
                    <label key={field.id} className="flex items-center gap-2.5 rounded-md border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(values[field.key])}
                        onChange={e => {
                          setEditedKeys(p => ({ ...p, [field.key]: true }));
                          setValues(p => ({ ...p, [field.key]: e.target.checked }));
                        }}
                      />
                      <span>{field.label}</span>
                    </label>
                  );
                }
                return (
                  <label key={field.id} className="field">
                    <span>
                      {field.label}
                      {field.required && <span className="ml-1 text-red-600">*</span>}
                    </span>
                    <input
                      value={String(values[field.key] ?? '')}
                      onChange={e => {
                        setEditedKeys(p => ({ ...p, [field.key]: true }));
                        setValues(p => ({ ...p, [field.key]: e.target.value }));
                      }}
                    />
                  </label>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
