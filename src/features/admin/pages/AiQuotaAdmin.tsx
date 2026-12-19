import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { apiFetch, ApiError } from '@/shared/api/httpClient';
import { foldVietnamese } from '@/shared/utils/format';
import {
  formatQuotaValue,
  formatResetTime,
  isAccountQuotas,
  isDefaultQuotas,
  QUOTA_FIELDS,
  QUOTA_LABELS,
  remaining,
  validateQuotaValue,
  type AccountQuotas,
  type DefaultQuotas,
  type QuotaField,
  type QuotaPreview,
  type QuotaSource,
  type QuotaValues,
} from '@/features/ai/quota';
import type { Account } from './Users';

type QuotaForm = Record<QuotaField, string>;
type DefaultsPreview = { version: string; values: QuotaValues; result: QuotaPreview };

const sourceNames: Record<QuotaSource, string> = {
  ENV: 'Cấu hình khởi tạo (ENV)',
  DEFAULT: 'Mức mặc định do Admin đặt',
  USER: 'Mức riêng tài khoản',
};

const defaultPath = '/admin/ai/quotas/defaults';

function formValues(values: QuotaValues): QuotaForm {
  return {
    chatDailyLimit: values.chatDailyLimit === null ? '' : String(values.chatDailyLimit),
    ocrDailyLimit: values.ocrDailyLimit === null ? '' : String(values.ocrDailyLimit),
    chatDailyTokenLimit: values.chatDailyTokenLimit === null ? '' : String(values.chatDailyTokenLimit),
  };
}

function parseForm(values: QuotaForm): QuotaValues {
  return {
    chatDailyLimit: Number(values.chatDailyLimit),
    ocrDailyLimit: Number(values.ocrDailyLimit),
    chatDailyTokenLimit: values.chatDailyTokenLimit === '' ? null : Number(values.chatDailyTokenLimit),
  };
}

function checkedDefaults(value: unknown): DefaultQuotas {
  if (!isDefaultQuotas(value)) {
    throw new Error('API hạn mức mặc định chưa khả dụng hoặc trả dữ liệu không đúng hợp đồng.');
  }
  return value;
}

function checkedAccount(value: unknown, userId: number): AccountQuotas {
  if (!isAccountQuotas(value) || value.userId !== userId) {
    throw new Error('API hạn mức tài khoản chưa khả dụng hoặc trả dữ liệu không đúng hợp đồng.');
  }
  return value;
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.code === 'QUOTA_VERSION_CONFLICT') {
    return 'Hạn mức đã thay đổi ở phiên khác. Tải lại dữ liệu rồi xem trước và xác nhận lại.';
  }
  return error instanceof Error ? error.message : fallback;
}

export function AiQuotaAdmin({ accounts }: { accounts: Account[] }) {
  const [defaults, setDefaults] = useState<DefaultQuotas | null>(null);
  const [defaultForm, setDefaultForm] = useState<QuotaForm>({ chatDailyLimit: '', ocrDailyLimit: '', chatDailyTokenLimit: '' });
  const [tokenUnlimited, setTokenUnlimited] = useState(false);
  const [defaultsLoading, setDefaultsLoading] = useState(true);
  const [defaultsBusy, setDefaultsBusy] = useState(false);
  const [defaultPreview, setDefaultPreview] = useState<DefaultsPreview | null>(null);
  const [defaultError, setDefaultError] = useState('');
  const [defaultNotice, setDefaultNotice] = useState('');

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [accountQuota, setAccountQuota] = useState<AccountQuotas | null>(null);
  const [accountForm, setAccountForm] = useState<QuotaForm>({ chatDailyLimit: '', ocrDailyLimit: '', chatDailyTokenLimit: '' });
  const [accountInherit, setAccountInherit] = useState<Record<QuotaField, boolean>>({
    chatDailyLimit: true,
    ocrDailyLimit: true,
    chatDailyTokenLimit: true,
  });
  const [accountEnabled, setAccountEnabled] = useState(true);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [restorePreview, setRestorePreview] = useState(false);
  const [accountConflict, setAccountConflict] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [accountNotice, setAccountNotice] = useState('');
  const loadSequence = useRef(0);
  const selectedAccountId = useRef(selectedId);
  selectedAccountId.current = selectedId;

  const shownAccounts = useMemo(() => {
    const q = foldVietnamese(search.trim());
    return accounts.filter(account =>
      foldVietnamese(`${account.fullName} ${account.username}`).includes(q));
  }, [accounts, search]);

  async function loadDefaults() {
    setDefaultsLoading(true);
    setDefaultError('');
    setDefaultPreview(null);
    try {
      const value = checkedDefaults(await apiFetch<unknown>(defaultPath));
      setDefaults(value);
      setDefaultForm(formValues(value));
      setTokenUnlimited(value.chatDailyTokenLimit === null);
      return true;
    } catch (error) {
      setDefaults(null);
      setDefaultError(errorText(error, 'Không tải được hạn mức mặc định.'));
      return false;
    } finally {
      setDefaultsLoading(false);
    }
  }

  async function loadAccount(userId = Number(selectedId)) {
    if (!Number.isSafeInteger(userId) || userId <= 0) return;
    const sequence = ++loadSequence.current;
    setAccountLoading(true);
    setAccountError('');
    setAccountNotice('');
    setAccountConflict(false);
    setRestorePreview(false);
    try {
      const value = checkedAccount(await apiFetch<unknown>(`/admin/ai/quotas/${userId}`), userId);
      if (sequence !== loadSequence.current) return;
      setAccountQuota(value);
      setAccountForm(formValues(value));
      setAccountInherit({
        chatDailyLimit: value.chatDailyLimit === null,
        ocrDailyLimit: value.ocrDailyLimit === null,
        chatDailyTokenLimit: value.chatDailyTokenLimit === null,
      });
      setAccountEnabled(value.enabled);
    } catch (error) {
      if (sequence !== loadSequence.current) return;
      setAccountQuota(null);
      setAccountError(errorText(error, 'Không tải được hạn mức tài khoản.'));
    } finally {
      if (sequence === loadSequence.current) setAccountLoading(false);
    }
  }

  useEffect(() => { void loadDefaults(); }, []);
  useEffect(() => {
    if (!selectedId) {
      loadSequence.current++;
      setAccountQuota(null);
      setAccountError('');
      setRestorePreview(false);
      return;
    }
    void loadAccount(Number(selectedId));
  }, [selectedId]);

  function updateDefault(field: QuotaField, value: string) {
    setDefaultForm(prev => ({ ...prev, [field]: value }));
    setDefaultPreview(null);
    setDefaultNotice('');
  }

  function defaultValidation(): string {
    for (const field of QUOTA_FIELDS) {
      if (field === 'chatDailyTokenLimit' && tokenUnlimited) continue;
      const error = validateQuotaValue(field, defaultForm[field]);
      if (error) return `${QUOTA_LABELS[field]}: ${error}`;
    }
    return '';
  }

  async function previewDefaults(event: FormEvent) {
    event.preventDefault();
    const validation = defaultValidation();
    setDefaultError(validation);
    setDefaultNotice('');
    setDefaultPreview(null);
    if (validation || !defaults || defaultsLoading || defaultsBusy) return;
    const values = parseForm({
      ...defaultForm,
      chatDailyTokenLimit: tokenUnlimited ? '' : defaultForm.chatDailyTokenLimit,
    });
    const version = defaults.version;
    setDefaultsBusy(true);
    try {
      const result = await apiFetch<QuotaPreview>(defaultPath + '/preview', {
        method: 'POST',
        body: JSON.stringify({ ...values, version }),
      });
      if (!result?.affected || !QUOTA_FIELDS.every(field => Number.isSafeInteger(result.affected[field]) && result.affected[field] >= 0)) {
        throw new Error('API xem trước hạn mức trả dữ liệu không đúng hợp đồng.');
      }
      setDefaultPreview({ version, values, result });
    } catch (error) {
      setDefaultError(errorText(error, 'Không xem trước được thay đổi hạn mức.'));
    } finally {
      setDefaultsBusy(false);
    }
  }

  async function saveDefaults() {
    if (!defaultPreview || !defaults || defaultPreview.version !== defaults.version || defaultsLoading || defaultsBusy) return;
    setDefaultsBusy(true);
    setDefaultError('');
    setDefaultNotice('');
    try {
      const saved = checkedDefaults(await apiFetch<unknown>(defaultPath, {
        method: 'PUT',
        body: JSON.stringify({ ...defaultPreview.values, version: defaultPreview.version }),
      }));
      setDefaults(saved);
      setDefaultForm(formValues(saved));
      setTokenUnlimited(saved.chatDailyTokenLimit === null);
      setDefaultPreview(null);
      setDefaultNotice('Đã lưu hạn mức mặc định.');
      if (selectedAccountId.current) await loadAccount(Number(selectedAccountId.current));
    } catch (error) {
      setDefaultError(errorText(error, 'Không lưu được hạn mức mặc định.'));
      if (error instanceof ApiError && error.code === 'QUOTA_VERSION_CONFLICT') {
        setDefaultPreview(null);
        if (await loadDefaults()) {
          setDefaultError('Hạn mức đã được Admin khác cập nhật. Dữ liệu mới đã tải lại; hãy xem trước và xác nhận lại.');
        }
      }
    } finally {
      setDefaultsBusy(false);
    }
  }

  function accountValidation(): string {
    for (const field of QUOTA_FIELDS) {
      if (accountInherit[field]) continue;
      const error = validateQuotaValue(field, accountForm[field]);
      if (error) return `${QUOTA_LABELS[field]}: ${error}`;
    }
    return '';
  }

  async function saveAccount(event: FormEvent) {
    event.preventDefault();
    const validation = accountValidation();
    setAccountError(validation);
    setAccountNotice('');
    if (validation || !accountQuota || accountLoading || accountBusy || !selectedId) return;
    const sequence = loadSequence.current;
    const userId = Number(selectedId);
    setAccountBusy(true);
    try {
      const saved = checkedAccount(await apiFetch<unknown>(`/admin/ai/quotas/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({
          chatDailyLimit: accountInherit.chatDailyLimit ? null : Number(accountForm.chatDailyLimit),
          ocrDailyLimit: accountInherit.ocrDailyLimit ? null : Number(accountForm.ocrDailyLimit),
          chatDailyTokenLimit: accountInherit.chatDailyTokenLimit ? null : Number(accountForm.chatDailyTokenLimit),
          enabled: accountEnabled,
          version: accountQuota.version,
        }),
      }), userId);
      if (sequence !== loadSequence.current || userId !== saved.userId) return;
      setAccountQuota(saved);
      setAccountForm(formValues(saved));
      setAccountInherit({
        chatDailyLimit: saved.chatDailyLimit === null,
        ocrDailyLimit: saved.ocrDailyLimit === null,
        chatDailyTokenLimit: saved.chatDailyTokenLimit === null,
      });
      setAccountEnabled(saved.enabled);
      setAccountNotice('Đã lưu hạn mức tài khoản.');
      setAccountConflict(false);
    } catch (error) {
      if (sequence !== loadSequence.current) return;
      setAccountError(errorText(error, 'Không lưu được hạn mức tài khoản.'));
      if (error instanceof ApiError && error.code === 'QUOTA_VERSION_CONFLICT') setAccountConflict(true);
    } finally {
      if (sequence === loadSequence.current) setAccountBusy(false);
    }
  }

  async function restoreDefaults() {
    if (!accountQuota || !defaults || accountLoading || accountBusy || !selectedId) return;
    const sequence = loadSequence.current;
    const userId = Number(selectedId);
    setAccountBusy(true);
    setAccountError('');
    setAccountNotice('');
    try {
      const restored = checkedAccount(await apiFetch<unknown>(`/admin/ai/quotas/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({
          chatDailyLimit: null,
          ocrDailyLimit: null,
          chatDailyTokenLimit: null,
          enabled: accountEnabled,
          version: accountQuota.version,
        }),
      }), userId);
      if (sequence !== loadSequence.current) return;
      setAccountQuota(restored);
      setAccountForm(formValues(restored));
      setAccountInherit({ chatDailyLimit: true, ocrDailyLimit: true, chatDailyTokenLimit: true });
      setAccountEnabled(restored.enabled);
      setRestorePreview(false);
      setAccountNotice('Đã khôi phục các hạn mức về kế thừa mặc định. Trạng thái bật/tắt AI được giữ nguyên.');
      setAccountConflict(false);
    } catch (error) {
      if (sequence !== loadSequence.current) return;
      setAccountError(errorText(error, 'Không khôi phục được hạn mức.'));
      if (error instanceof ApiError && error.code === 'QUOTA_VERSION_CONFLICT') setAccountConflict(true);
    } finally {
      if (sequence === loadSequence.current) setAccountBusy(false);
    }
  }

  const defaultErrors = defaultValidation();
  const accountErrors = accountValidation();
  const selectedAccount = accounts.find(account => String(account.id) === selectedId);

  function fieldControl(field: QuotaField, value: string, onChange: (value: string) => void, inherit: boolean, onInherit: (value: boolean) => void, idPrefix: string) {
    const id = `${idPrefix}-${field}`;
    const error = value === '' && !inherit ? 'Nhập một giá trị nguyên không âm.' : value === '' ? null : validateQuotaValue(field, value);
    const customToken = field === 'chatDailyTokenLimit';
    const inheritedValue = customToken
      ? defaults?.chatDailyTokenLimit
      : field === 'chatDailyLimit' ? defaults?.chatDailyLimit : defaults?.ocrDailyLimit;
    const effectiveValue = accountQuota
      ? field === 'chatDailyLimit' ? accountQuota.effectiveChatDailyLimit
        : field === 'ocrDailyLimit' ? accountQuota.effectiveOcrDailyLimit
          : accountQuota.effectiveChatDailyTokenLimit
      : null;
    const nextEffective = inherit
      ? inheritedValue
      : value === '' ? null : Number(value);
    const usageTotal = field === 'chatDailyLimit'
      ? (accountQuota?.usage.chatUsed ?? 0) + (accountQuota?.usage.chatReserved ?? 0)
      : field === 'ocrDailyLimit'
        ? (accountQuota?.usage.ocrUsed ?? 0) + (accountQuota?.usage.ocrReserved ?? 0)
        : (accountQuota?.usage.chatTokensUsed ?? 0) + (accountQuota?.usage.chatTokensReserved ?? 0);
    const loweredBelowUsage = nextEffective !== null && nextEffective !== undefined && nextEffective < usageTotal;

    return (
      <div key={field} className="min-w-0 space-y-2 rounded-lg border border-slate-200 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <label htmlFor={id} className="text-sm font-semibold text-slate-800">{QUOTA_LABELS[field]}</label>
          <span className="text-xs text-slate-500">{customToken ? 'token' : 'lượt / ngày / tài khoản'}</span>
        </div>
        <label className="flex min-h-8 items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={inherit} disabled={accountLoading || accountBusy} onChange={event => {
            onInherit(event.target.checked);
            onChange(event.target.checked ? '' : String(effectiveValue ?? (customToken ? '' : 0)));
          }} />
          Kế thừa mức chung
        </label>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          maxLength={16}
          disabled={inherit || accountLoading || accountBusy || !defaults}
          aria-invalid={!!error}
          aria-describedby={`${id}-help${error ? ` ${id}-error` : ''}`}
          onChange={event => onChange(event.target.value)}
          className="control w-full"
          placeholder={inherit ? 'Kế thừa' : 'Nhập số nguyên'}
        />
        <p id={`${id}-help`} className="text-xs text-slate-600">
          Mức đang áp dụng: <strong>{formatQuotaValue(field, effectiveValue)}</strong>
          {accountQuota && ` · Nguồn: ${sourceNames[accountQuota.sources[field]]}`}
        </p>
        {error && <p id={`${id}-error`} role="alert" className="text-xs font-medium text-rose-700">{error}</p>}
        {loweredBelowUsage && (
          <p role="alert" className="text-xs font-medium text-amber-800">
            Mức mới thấp hơn đã dùng + đang giữ ({new Intl.NumberFormat('vi-VN').format(usageTotal)}); số còn lại sẽ là 0 và yêu cầu đang xử lý không bị hủy.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="panel space-y-4 p-4 sm:p-5" aria-labelledby="ai-default-quotas-heading">
        <div>
          <h2 id="ai-default-quotas-heading" className="text-base font-semibold text-slate-900">Hạn mức mặc định</h2>
          <p className="mt-1 text-sm text-slate-600">Mức áp dụng cho mỗi tài khoản, mỗi ngày theo giờ Việt Nam. Mỗi trường được kế thừa độc lập; số 0 có nghĩa là chặn mục tương ứng.</p>
        </div>
        {defaultsLoading && <p role="status">Đang tải hạn mức mặc định…</p>}
        {defaultError && <div role="alert" className="error flex flex-wrap items-center justify-between gap-2">
          <span>{defaultError}</span>
          {!defaults && <button type="button" className="btn" disabled={defaultsLoading} onClick={() => void loadDefaults()}>Tải lại hạn mức</button>}
        </div>}
        {defaultNotice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{defaultNotice}</p>}
        {defaults && (
          <>
            <div className="grid gap-3 md:grid-cols-3">
              {QUOTA_FIELDS.map(field => (
                <div key={field} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs font-semibold text-slate-700">{QUOTA_LABELS[field]}</div>
                  <div className="mt-1 break-words text-sm font-semibold text-slate-900">{formatQuotaValue(field, defaults[field])}</div>
                  <div className="mt-1 text-xs text-slate-600">{sourceNames[defaults.sources[field]]}</div>
                </div>
              ))}
            </div>
            <form className="space-y-4" onSubmit={previewDefaults} noValidate>
              <div className="grid gap-3 md:grid-cols-3">
                {QUOTA_FIELDS.map(field => field === 'chatDailyTokenLimit' ? (
                  <div key={field} className="min-w-0 space-y-2 rounded-lg border border-slate-200 p-3">
                    <label htmlFor="default-chatDailyTokenLimit" className="text-sm font-semibold text-slate-800">Ngân sách token chat mỗi ngày</label>
                    <label className="flex min-h-8 items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={tokenUnlimited} onChange={event => { setTokenUnlimited(event.target.checked); setDefaultPreview(null); }} />
                      Chưa áp giới hạn token
                    </label>
                    <input
                      id="default-chatDailyTokenLimit"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={defaultForm.chatDailyTokenLimit}
                      disabled={tokenUnlimited || defaultsBusy}
                      aria-describedby="default-chat-token-help"
                      aria-invalid={!tokenUnlimited && !!validateQuotaValue(field, defaultForm.chatDailyTokenLimit)}
                      onChange={event => updateDefault(field, event.target.value)}
                      className="control w-full"
                      placeholder="Số nguyên từ 0"
                    />
                    <p id="default-chat-token-help" className="text-xs text-slate-600">Nguồn hiện tại: {sourceNames[defaults.sources[field]]}. Khi bỏ giới hạn token, số lượt hỏi mỗi ngày vẫn được áp dụng.</p>
                    {!tokenUnlimited && validateQuotaValue(field, defaultForm.chatDailyTokenLimit) && (
                      <p role="alert" className="text-xs font-medium text-rose-700">{validateQuotaValue(field, defaultForm.chatDailyTokenLimit)}</p>
                    )}
                  </div>
                ) : (
                  <label key={field} className="field min-w-0 rounded-lg border border-slate-200 p-3">
                    <span>{QUOTA_LABELS[field]} <span className="text-xs font-normal text-slate-500">(lượt / ngày / tài khoản)</span></span>
                    <input
                      id={field === 'chatDailyLimit' ? 'default-chatDailyLimit' : 'default-ocrDailyLimit'}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={defaultForm[field]}
                      disabled={defaultsBusy}
                      aria-invalid={!!validateQuotaValue(field, defaultForm[field])}
                      onChange={event => updateDefault(field, event.target.value)}
                      className="control"
                    />
                    <span className="text-xs text-slate-600">Nguồn hiện tại: {sourceNames[defaults.sources[field]]}</span>
                    {validateQuotaValue(field, defaultForm[field]) && <span role="alert" className="text-xs text-rose-700">{validateQuotaValue(field, defaultForm[field])}</span>}
                  </label>
                ))}
              </div>
              {defaultErrors && !defaultError && <p className="text-xs text-slate-600">{defaultErrors}</p>}
              <button type="submit" className="btn primary" disabled={!defaults || defaultsLoading || defaultsBusy || !!defaultErrors}>
                {defaultsBusy ? 'Đang xem trước…' : 'Xem trước thay đổi'}
              </button>
            </form>
            {defaultPreview && (
              <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-3 sm:p-4" aria-labelledby="defaults-preview-heading">
                <h3 id="defaults-preview-heading" className="font-semibold text-blue-950">Xác nhận hạn mức mặc định</h3>
                <p className="text-sm text-blue-900">Mức riêng của từng người không đổi. Số tài khoản bị ảnh hưởng được tính riêng theo từng trường.</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead><tr><th>Trường</th><th>Hiện tại</th><th>Sau lưu</th><th>Tài khoản ảnh hưởng</th></tr></thead>
                    <tbody>{QUOTA_FIELDS.map(field => (
                      <tr key={field}>
                        <td>{QUOTA_LABELS[field]}</td>
                        <td>{formatQuotaValue(field, defaults[field])}</td>
                        <td>{formatQuotaValue(field, defaultPreview.values[field])}</td>
                        <td>{defaultPreview.result.affected[field]}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn primary" disabled={defaultsBusy || defaultPreview.version !== defaults.version} onClick={() => void saveDefaults()}>
                    {defaultsBusy ? 'Đang lưu…' : 'Xác nhận lưu'}
                  </button>
                  <button type="button" className="btn" disabled={defaultsBusy} onClick={() => setDefaultPreview(null)}>Hủy</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="panel space-y-4 p-4 sm:p-5" aria-labelledby="ai-account-quotas-heading">
        <div>
          <h2 id="ai-account-quotas-heading" className="text-base font-semibold text-slate-900">Hạn mức tài khoản</h2>
          <p className="mt-1 text-sm text-slate-600">Tìm theo tên hoặc username. Các trường kế thừa độc lập; 0 là mức riêng bằng 0, không phải giá trị trống.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <label className="field">
            <span>Tìm tài khoản</span>
            <div className="relative">
              <Search size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={event => setSearch(event.target.value)} className="control pl-9" placeholder="Tên hoặc username" />
            </div>
          </label>
          <label className="field">
            <span>Tài khoản</span>
            <select id="quota-account" value={selectedId} onChange={event => {
              loadSequence.current++;
              setAccountBusy(false);
              setAccountLoading(Boolean(event.target.value));
              setAccountQuota(null);
              setAccountError('');
              setAccountNotice('');
              setSelectedId(event.target.value);
            }} className="control">
              <option value="">Chọn tài khoản</option>
              {shownAccounts.map(account => <option key={account.id} value={account.id}>{account.fullName} ({account.username})</option>)}
            </select>
          </label>
        </div>
        {selectedId && accountLoading && <p role="status">Đang tải hạn mức và sử dụng của {selectedAccount?.username ?? 'tài khoản'}…</p>}
        {accountError && <div role="alert" className="error space-y-2">
          <p>{accountError}</p>
          {accountConflict && <button type="button" className="btn" disabled={accountBusy || accountLoading} onClick={() => void loadAccount()}>Tải lại hạn mức và xác nhận lại</button>}
        </div>}
        {accountNotice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{accountNotice}</p>}
        {accountQuota && selectedId && !accountLoading && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <QuotaUsage label="Chat" used={accountQuota.usage.chatUsed} reserved={accountQuota.usage.chatReserved} limit={accountQuota.effectiveChatDailyLimit} />
              <QuotaUsage label="OCR" used={accountQuota.usage.ocrUsed} reserved={accountQuota.usage.ocrReserved} limit={accountQuota.effectiveOcrDailyLimit} />
              {accountQuota.effectiveChatDailyTokenLimit !== null && (
                <QuotaUsage label="Token chat" used={accountQuota.usage.chatTokensUsed} reserved={accountQuota.usage.chatTokensReserved} limit={accountQuota.effectiveChatDailyTokenLimit} />
              )}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="font-semibold text-slate-700">Làm mới</div>
                <div className="mt-1 font-medium text-slate-900">{formatResetTime(accountQuota.usage.resetAt)} · giờ Việt Nam</div>
                {accountQuota.usage.tokenReconciliationPending && <div className="mt-1 text-amber-800">Token đang chờ đối soát</div>}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div>
                <div className="text-sm font-semibold text-slate-800">Trạng thái trợ lý</div>
                <p className={`mt-1 text-xs ${accountEnabled ? 'text-emerald-800' : 'text-amber-900'}`}>
                  {accountEnabled ? 'AI đang bật cho tài khoản này.' : 'AI đang tắt; cả chat và OCR đều bị chặn.'}
                </p>
              </div>
              <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-slate-800">
                <input type="checkbox" checked={accountEnabled} disabled={accountBusy || accountLoading} onChange={event => setAccountEnabled(event.target.checked)} />
                Bật AI
              </label>
            </div>
            <form className="space-y-3" onSubmit={event => void saveAccount(event)}>
              <div className="grid gap-3 md:grid-cols-3">
                {QUOTA_FIELDS.map(field => fieldControl(
                  field,
                  accountForm[field],
                  value => setAccountForm(previous => ({ ...previous, [field]: value })),
                  accountInherit[field],
                  checked => {
                    setAccountInherit(previous => ({ ...previous, [field]: checked }));
                    if (!checked && accountForm[field] === '') {
                      setAccountForm(previous => ({
                        ...previous,
                        [field]: String(
                          field === 'chatDailyLimit' ? accountQuota.effectiveChatDailyLimit
                            : field === 'ocrDailyLimit' ? accountQuota.effectiveOcrDailyLimit
                              : accountQuota.effectiveChatDailyTokenLimit ?? '',
                        ),
                      }));
                    }
                  },
                  'account',
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="btn primary" disabled={accountBusy || accountLoading || !accountQuota || !!accountErrors}>
                  {accountBusy ? 'Đang lưu…' : 'Lưu hạn mức'}
                </button>
                <button type="button" className="btn" disabled={accountBusy || accountLoading || !accountQuota || !defaults} onClick={() => setRestorePreview(true)}>
                  Xem trước khôi phục mặc định
                </button>
                <Link className="btn" to="/admin?tab=activity&action=AI_QUOTA_USER_UPDATED">Nhật ký thay đổi tài khoản</Link>
                <Link className="btn" to="/admin?tab=activity&action=AI_QUOTA_DEFAULTS_UPDATED">Nhật ký mức mặc định</Link>
              </div>
              {accountQuota.usage.tokenReconciliationPending && (
                <p className="text-xs text-amber-800">Một phần token chưa được đối soát. Dữ liệu đang giữ vẫn được tính vào phần còn lại.</p>
              )}
            </form>
            {restorePreview && (
              <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 sm:p-4" role="dialog" aria-modal="false" aria-labelledby="restore-preview-heading">
                <h3 id="restore-preview-heading" className="font-semibold text-amber-950">Xem trước khôi phục mặc định</h3>
                <p className="text-sm text-amber-950">
                  {selectedAccount?.fullName ?? selectedAccount?.username}: các mức riêng sẽ được xóa và kế thừa mức chung hiện tại. Trạng thái bật/tắt AI và số đã dùng/đang giữ được giữ nguyên.
                </p>
                <div className="space-y-1 text-xs text-amber-950">
                  {QUOTA_FIELDS.map(field => {
                    const effective = field === 'chatDailyLimit' ? accountQuota.effectiveChatDailyLimit
                      : field === 'ocrDailyLimit' ? accountQuota.effectiveOcrDailyLimit
                        : accountQuota.effectiveChatDailyTokenLimit;
                    return <p key={field}>{QUOTA_LABELS[field]}: {formatQuotaValue(field, effective)} → {formatQuotaValue(field, defaults?.[field] ?? null)}</p>;
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn primary" disabled={accountBusy} onClick={() => void restoreDefaults()}>{accountBusy ? 'Đang khôi phục…' : 'Xác nhận khôi phục'}</button>
                  <button type="button" className="btn" disabled={accountBusy} onClick={() => setRestorePreview(false)}>Hủy</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function QuotaUsage({ label, used, reserved, limit }: { label: string; used: number; reserved: number; limit: number }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-semibold text-slate-700">{label}</div>
      <div className="mt-1 break-words text-sm font-semibold tabular-nums text-slate-900">
        Còn {new Intl.NumberFormat('vi-VN').format(remaining(limit, used, reserved))}/{new Intl.NumberFormat('vi-VN').format(limit)}
      </div>
      <div className="mt-1 text-xs text-slate-600">Đã dùng {new Intl.NumberFormat('vi-VN').format(used)} · Đang giữ {new Intl.NumberFormat('vi-VN').format(reserved)}</div>
    </div>
  );
}
