export type QuotaField = 'chatDailyLimit' | 'ocrDailyLimit' | 'chatDailyTokenLimit';
export type QuotaSource = 'ENV' | 'DEFAULT' | 'USER';
export type QuotaValues = Record<QuotaField, number | null>;
export type QuotaSources = Record<QuotaField, QuotaSource>;

export type AiUsage = {
  day: string;
  chatUsed: number;
  chatReserved: number;
  chatLimit: number;
  ocrUsed: number;
  ocrReserved: number;
  ocrLimit: number;
  enabled: boolean;
  resetAt: string;
  chatTokensUsed: number;
  chatTokensReserved: number;
  chatTokensLimit: number | null;
  tokenReconciliationPending: boolean;
};

export type DefaultQuotas = QuotaValues & {
  version: string;
  sources: QuotaSources;
};

export type AccountQuotas = QuotaValues & {
  userId: number;
  enabled: boolean;
  effectiveChatDailyLimit: number;
  effectiveOcrDailyLimit: number;
  effectiveChatDailyTokenLimit: number | null;
  sources: QuotaSources;
  version: string;
  usage: AiUsage;
};

export type QuotaPreview = {
  affected: Record<QuotaField, number>;
};

export class AiQuotaError extends Error {
  readonly code?: string;
  readonly status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(quotaErrorMessage(code, message));
    this.name = 'AiQuotaError';
    this.code = code;
    this.status = status;
  }
}

export const QUOTA_FIELDS: QuotaField[] = [
  'chatDailyLimit',
  'ocrDailyLimit',
  'chatDailyTokenLimit',
];

export const QUOTA_LABELS: Record<QuotaField, string> = {
  chatDailyLimit: 'Lượt hỏi chat mỗi ngày',
  ocrDailyLimit: 'Lượt OCR mỗi ngày',
  chatDailyTokenLimit: 'Token chat mỗi ngày',
};

export const QUOTA_MAX: Record<QuotaField, number> = {
  chatDailyLimit: 100_000,
  ocrDailyLimit: 10_000,
  chatDailyTokenLimit: Number.MAX_SAFE_INTEGER,
};

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isQuotaLimit = (field: QuotaField, value: unknown): value is number =>
  isNonNegativeInteger(value) && value <= QUOTA_MAX[field];

const isOptionalQuotaLimit = (field: QuotaField, value: unknown): value is number | null =>
  value === null || isQuotaLimit(field, value);

const isSource = (value: unknown): value is QuotaSource =>
  value === 'ENV' || value === 'DEFAULT' || value === 'USER';

export function isAiUsage(value: unknown): value is AiUsage {
  if (!value || typeof value !== 'object') return false;
  const usage = value as Record<string, unknown>;
  return typeof usage.day === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(usage.day)
    && ['chatUsed', 'chatReserved', 'ocrUsed', 'ocrReserved', 'chatTokensUsed', 'chatTokensReserved']
      .every(key => isNonNegativeInteger(usage[key]))
    && isQuotaLimit('chatDailyLimit', usage.chatLimit)
    && isQuotaLimit('ocrDailyLimit', usage.ocrLimit)
    && isOptionalQuotaLimit('chatDailyTokenLimit', usage.chatTokensLimit)
    && typeof usage.enabled === 'boolean'
    && typeof usage.resetAt === 'string'
    && /(?:Z|[+-]\d{2}:\d{2})$/i.test(usage.resetAt)
    && Number.isFinite(Date.parse(usage.resetAt))
    && typeof usage.tokenReconciliationPending === 'boolean';
}

export function isDefaultQuotas(value: unknown): value is DefaultQuotas {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  const sources = record.sources as Record<string, unknown> | null;
  return isQuotaLimit('chatDailyLimit', record.chatDailyLimit)
    && isQuotaLimit('ocrDailyLimit', record.ocrDailyLimit)
    && isOptionalQuotaLimit('chatDailyTokenLimit', record.chatDailyTokenLimit)
    && typeof record.version === 'string'
    && !!record.version
    && !!sources
    && QUOTA_FIELDS.every(field => isSource(sources[field]));
}

export function isAccountQuotas(value: unknown): value is AccountQuotas {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  const sources = record.sources as Record<string, unknown> | null;
  return isNonNegativeInteger(record.userId)
    && typeof record.enabled === 'boolean'
    && isOptionalQuotaLimit('chatDailyLimit', record.chatDailyLimit)
    && isOptionalQuotaLimit('ocrDailyLimit', record.ocrDailyLimit)
    && isOptionalQuotaLimit('chatDailyTokenLimit', record.chatDailyTokenLimit)
    && isQuotaLimit('chatDailyLimit', record.effectiveChatDailyLimit)
    && isQuotaLimit('ocrDailyLimit', record.effectiveOcrDailyLimit)
    && isOptionalQuotaLimit('chatDailyTokenLimit', record.effectiveChatDailyTokenLimit)
    && typeof record.version === 'string'
    && !!record.version
    && !!sources
    && QUOTA_FIELDS.every(field => isSource(sources[field]))
    && isAiUsage(record.usage);
}

export function validateQuotaValue(field: QuotaField, input: string): string | null {
  if (!input.trim()) return 'Nhập một giá trị nguyên không âm.';
  if (!/^\d+$/.test(input)) return 'Chỉ chấp nhận số nguyên không âm.';
  const value = Number(input);
  if (!Number.isSafeInteger(value) || value > QUOTA_MAX[field]) {
    return `Giá trị tối đa là ${new Intl.NumberFormat('vi-VN').format(QUOTA_MAX[field])}.`;
  }
  return null;
}

export function remaining(limit: number, used: number, reserved: number): number {
  return Math.max(0, limit - used - reserved);
}

export function formatQuotaValue(field: QuotaField, value: number | null): string {
  if (value === null) return field === 'chatDailyTokenLimit' ? 'Không giới hạn' : 'Dùng mức kế thừa';
  return new Intl.NumberFormat('vi-VN').format(value);
}

export function formatResetTime(value: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(value));
}

export function quotaErrorMessage(code?: string, fallback?: string): string {
  switch (code) {
    case 'AI_DISABLED': return 'AI đã bị quản trị viên tắt cho tài khoản này. Hãy liên hệ Admin để được hỗ trợ.';
    case 'CHAT_LIMIT_REACHED': return 'Bạn đã dùng hết lượt hỏi chat hôm nay. Hạn mức sẽ làm mới lúc 00:00 theo giờ Việt Nam.';
    case 'OCR_LIMIT_REACHED': return 'Bạn đã dùng hết lượt OCR hôm nay. Hạn mức sẽ làm mới lúc 00:00 theo giờ Việt Nam.';
    case 'CHAT_TOKEN_LIMIT_REACHED': return 'Ngân sách token chat hôm nay đã hết. Bạn vẫn có thể dùng các công cụ xử lý tại chỗ.';
    case 'QUOTA_VERSION_CONFLICT': return 'Hạn mức đã được thay đổi bởi quản trị viên khác. Hãy tải lại và xem xét trước khi lưu.';
    default: return fallback || 'Không thể hoàn tất yêu cầu AI.';
  }
}

export function isQuotaRejection(code?: string): boolean {
  return code === 'AI_DISABLED'
    || code === 'CHAT_LIMIT_REACHED'
    || code === 'OCR_LIMIT_REACHED'
    || code === 'CHAT_TOKEN_LIMIT_REACHED';
}

export function vietnamDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
