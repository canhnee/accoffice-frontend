import { apiFetch, authFetch } from '@/shared/api/httpClient';
import { AiStreamError, readAiEventStream } from './sseClient';
import { AiQuotaError, isQuotaRejection, quotaErrorMessage, type AiUsage } from './quota';

export type LookupMode = 'AUTO' | 'INTERNAL' | 'GENERAL';
export type Conversation = { id: string; title: string; createdAt: string; updatedAt: string };
export type Source = { sourceType: string; sourceRef: string; title: string; heading: string; excerpt: string; version: string; chunkId: number; sourceId: number };
export type Message = { id: string; role: 'USER'|'ASSISTANT'; content: string; status: string; ragEnabled: boolean; createdAt: string; sources: Source[] };
export type ExportSummary = {
  id: string;
  conversationId: string;
  messageId: string | null;
  format: string;
  status: 'PENDING_CONFIRMATION' | 'GENERATING' | 'READY' | 'CANCELLED' | 'FAILED' | 'EXPIRED';
  filename: string;
  title: string;
  scopeLabel: string;
  filterCriteria: string;
  sourceLabel: string;
  lookupTimeLabel: string;
  rowCount: number;
  errorRowCount: number;
  columns: string[];
  fileSize: number | null;
  errorMessage: string | null;
  createdAt: string;
  confirmedAt: string | null;
  expiresAt: string;
};
export const aiApi = {
  conversations: (q = '') => apiFetch<Conversation[]>(`/ai/conversations?q=${encodeURIComponent(q)}`),
  create: () => apiFetch<Conversation>('/ai/conversations', { method: 'POST' }),
  messages: (id: string) => apiFetch<Message[]>(`/ai/conversations/${id}/messages`),
  openSource: (messageId: string, citation: number) => apiFetch<Source>(`/ai/knowledge/${messageId}/${citation}`),
  rename: (id: string, title: string) => apiFetch<Conversation>(`/ai/conversations/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
  remove: (id: string) => apiFetch<null>(`/ai/conversations/${id}`, { method: 'DELETE' }),
  usage: () => apiFetch<AiUsage>('/ai/usage'),
  exports: (conversationId: string) => apiFetch<ExportSummary[]>(`/ai/conversations/${conversationId}/exports`),
  confirmExport: (exportId: string) => apiFetch<ExportSummary>(`/ai/exports/${exportId}/confirm`, { method: 'POST' }),
  cancelExport: (exportId: string) => apiFetch<ExportSummary>(`/ai/exports/${exportId}/cancel`, { method: 'POST' }),
  downloadExport: async (exportId: string, fallbackName: string): Promise<void> => {
    const response = await authFetch(`/ai/exports/${exportId}/download`, { method: 'GET' });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const msg = body && typeof body === 'object' && 'message' in body && typeof (body as { message?: unknown }).message === 'string'
        ? (body as { message: string }).message
        : 'Không thể tải file xuất. File có thể đã hết hạn hoặc bạn không còn quyền truy cập.';
      throw new Error(msg);
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error('File tải về rỗng. Vui lòng thử tạo lại.');
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackName || 'accoffice-export.xlsx';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  send: async (payload: { conversationId: string; requestId: string; content: string; useKnowledge: boolean; mode: LookupMode }, handlers: {
    progress: (label: string) => void;
    onExport?: (item: ExportSummary) => void;
    delta: (value: string) => void;
    terminal: (event: Awaited<ReturnType<typeof readAiEventStream>>) => void;
    signal?: AbortSignal;
  }) => {
    const response = await authFetch('/ai/chat/stream', { method: 'POST', body: JSON.stringify(payload), signal: handlers.signal, headers: { Accept: 'text/event-stream' } });
    if (!response.ok || !response.body) {
      const body: unknown = await response.json().catch(() => null);
      const error = body && typeof body === 'object' ? body as Record<string, unknown> : {};
      const code = typeof error.code === 'string' ? error.code : undefined;
      const message = typeof error.message === 'string' ? error.message : 'Không thể kết nối Trợ lý AI.';
      throw new AiQuotaError(
        quotaErrorMessage(code, response.status === 429 ? 'Yêu cầu AI bị từ chối do hạn mức.' : message),
        code,
        response.status,
      );
    }
    try {
      return await readAiEventStream(response.body, {
        ...handlers,
        onExport: handlers.onExport
          ? (raw) => handlers.onExport?.(raw as unknown as ExportSummary)
          : undefined,
      });
    } catch (error) {
      if (error instanceof AiStreamError && isQuotaRejection(error.code)) {
        throw new AiQuotaError(error.message, error.code);
      }
      throw error;
    }
  },
  stop: (requestId: string) => apiFetch<null>(`/ai/chat/stop?requestId=${requestId}`, { method: 'POST' }),
};
