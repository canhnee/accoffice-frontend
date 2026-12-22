import type { UseQueryResult } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import type { AiUsage } from './quota';
import { formatResetTime, remaining } from './quota';

export function AiQuotaStatus({
  query,
  kind = 'chat',
  compact = false,
}: {
  query: UseQueryResult<AiUsage, Error>;
  kind?: 'chat' | 'ocr';
  compact?: boolean;
}) {
  const usage = query.data;
  const title = kind === 'chat' ? 'hỏi chat' : 'OCR';
  const used = usage ? (kind === 'chat' ? usage.chatUsed : usage.ocrUsed) : null;
  const reserved = usage ? (kind === 'chat' ? usage.chatReserved : usage.ocrReserved) : null;
  const limit = usage ? (kind === 'chat' ? usage.chatLimit : usage.ocrLimit) : null;

  if (compact) {
    if (query.isPending && !query.data) {
      return (
        <span
          role="status"
          title={`Đang tải hạn mức ${title}…`}
          className="inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 whitespace-nowrap"
        >
          …
        </span>
      );
    }

    if (query.isError || !usage || used === null || reserved === null || limit === null) {
      return (
        <button
          type="button"
          onClick={() => void query.refetch()}
          title={query.error?.message ?? 'Chưa tải được thông tin hạn mức. Bấm để tải lại.'}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 whitespace-nowrap hover:bg-amber-100"
        >
          <RefreshCw size={11} />
          <span>--/--</span>
        </button>
      );
    }

    const left = remaining(limit, used, reserved);
    const reset = formatResetTime(usage.resetAt);
    const disabled = !usage.enabled;
    const exhausted = limit === 0 || left === 0;
    const formatCount = (value: number) => new Intl.NumberFormat('vi-VN').format(value);
    const tokenLeft =
      kind === 'chat' && usage.chatTokensLimit !== null
        ? remaining(usage.chatTokensLimit, usage.chatTokensUsed, usage.chatTokensReserved)
        : null;
    const tooltip = disabled
      ? 'AI đã bị quản trị viên tắt cho tài khoản này.'
      : [
          `Còn ${formatCount(left)}/${formatCount(limit)} lượt ${title} hôm nay`,
          `Đã dùng ${formatCount(used)} · Đang giữ ${formatCount(reserved)}`,
          tokenLeft !== null && usage.chatTokensLimit !== null
            ? `Token: còn ${formatCount(tokenLeft)}/${formatCount(usage.chatTokensLimit)}`
            : null,
          tokenLeft === 0 && left > 0 ? 'Ngân sách token đã hết. Công cụ xử lý tại chỗ vẫn dùng được.' : null,
          `Làm mới lúc ${reset} (giờ Việt Nam)`,
        ]
          .filter(Boolean)
          .join(' · ');

    const label = disabled
      ? 'AI tắt'
      : kind === 'ocr'
        ? `${formatCount(left)}/${formatCount(limit)} OCR`
        : `${formatCount(left)}/${formatCount(limit)}`;

    return (
      <span
        role="status"
        aria-live="polite"
        title={tooltip}
        aria-label={tooltip}
        className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
          disabled || exhausted || tokenLeft === 0
            ? 'border border-amber-200 bg-amber-50 text-amber-800'
            : 'bg-slate-100 text-slate-700'
        }`}
      >
        {label}
      </span>
    );
  }

  if (query.isPending && !query.data) {
    return <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">Đang tải hạn mức {title}…</p>;
  }

  if (query.isError || !usage || used === null || reserved === null || limit === null) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status" aria-live="polite">
        <span>{query.error?.message ?? 'Chưa tải được thông tin hạn mức; không hiển thị số dư ước tính.'}</span>
        <button type="button" className="inline-flex min-h-8 items-center gap-1 rounded px-2 font-semibold underline focus-visible:outline-2" onClick={() => void query.refetch()}>
          <RefreshCw size={13} /> Tải lại
        </button>
      </div>
    );
  }

  const left = remaining(limit, used, reserved);
  const reset = formatResetTime(usage.resetAt);
  const disabled = !usage.enabled;
  const exhausted = limit === 0 || left === 0;
  const formatCount = (value: number) => new Intl.NumberFormat('vi-VN').format(value);

  return (
    <div
      className={`rounded-lg border px-3 py-2 text-xs ${disabled || exhausted ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {disabled ? (
        <p className="font-medium">AI đã bị quản trị viên tắt cho tài khoản này. Bạn vẫn có thể xem lịch sử; hãy liên hệ Admin để được hỗ trợ.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="font-semibold">Còn {formatCount(left)}/{formatCount(limit)} lượt {title} hôm nay</span>
            <span>Làm mới lúc {reset} (giờ Việt Nam)</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-slate-600">
            <span>Đã dùng {formatCount(used)}</span>
            <span>Đang giữ {formatCount(reserved)}</span>
            {kind === 'chat' && usage.chatTokensLimit !== null && (
              <span>
                Token: còn {formatCount(remaining(usage.chatTokensLimit, usage.chatTokensUsed, usage.chatTokensReserved))}/
                {formatCount(usage.chatTokensLimit)}
              </span>
            )}
            {kind === 'chat' && usage.tokenReconciliationPending && <span>Đang chờ đối soát token</span>}
          </div>
          {exhausted && <p className="mt-1 font-medium">Đã hết lượt {title}; lịch sử vẫn có thể xem. Hạn mức mở lại lúc {reset}.</p>}
          {kind === 'chat'
            && usage.chatTokensLimit !== null
            && remaining(usage.chatTokensLimit, usage.chatTokensUsed, usage.chatTokensReserved) === 0
            && left > 0
            && <p className="mt-1 font-medium">Ngân sách token đã hết; công cụ xử lý tại chỗ vẫn dùng được.</p>}
        </>
      )}
      {!compact && query.isFetching && <span className="mt-1 block text-slate-500">Đang cập nhật hạn mức…</span>}
    </div>
  );
}
