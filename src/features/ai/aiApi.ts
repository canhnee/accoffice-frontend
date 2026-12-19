import { apiFetch, authFetch } from '@/shared/api/httpClient';
import { readAiEventStream } from './sseClient';

export type LookupMode = 'AUTO' | 'INTERNAL' | 'GENERAL';
export type Conversation = { id: string; title: string; createdAt: string; updatedAt: string };
export type Source = { sourceType: string; sourceRef: string; title: string; heading: string; excerpt: string; version: string; chunkId: number; sourceId: number };
export type Message = { id: string; role: 'USER'|'ASSISTANT'; content: string; status: string; ragEnabled: boolean; createdAt: string; sources: Source[] };
export const aiApi = {
  conversations: (q = '') => apiFetch<Conversation[]>(`/ai/conversations?q=${encodeURIComponent(q)}`),
  create: () => apiFetch<Conversation>('/ai/conversations', { method: 'POST' }),
  messages: (id: string) => apiFetch<Message[]>(`/ai/conversations/${id}/messages`),
  openSource: (messageId: string, citation: number) => apiFetch<Source>(`/ai/knowledge/${messageId}/${citation}`),
  rename: (id: string, title: string) => apiFetch<Conversation>(`/ai/conversations/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
  remove: (id: string) => apiFetch<null>(`/ai/conversations/${id}`, { method: 'DELETE' }),
  usage: () => apiFetch<{ chatUsed: number; chatReserved: number; chatLimit: number; ocrUsed: number; ocrReserved: number; ocrLimit: number }>('/ai/usage'),
  send: async (payload: { conversationId: string; requestId: string; content: string; useKnowledge: boolean; mode: LookupMode }, handlers: {
    delta: (value: string) => void;
    terminal: (event: Awaited<ReturnType<typeof readAiEventStream>>) => void;
    signal?: AbortSignal;
  }) => {
    const response = await authFetch('/ai/chat/stream', { method: 'POST', body: JSON.stringify(payload), signal: handlers.signal, headers: { Accept: 'text/event-stream' } });
    if (!response.ok || !response.body) throw new Error(response.status === 429 ? 'Đã hết hạn mức AI hôm nay.' : 'Không thể kết nối Trợ lý AI.');
    return readAiEventStream(response.body, { delta: handlers.delta, terminal: handlers.terminal, signal: handlers.signal });
  },
  stop: (requestId: string) => apiFetch<null>(`/ai/chat/stop?requestId=${requestId}`, { method: 'POST' }),
};
