import { apiFetch, authFetch } from '@/shared/api/httpClient';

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
  send: async (payload: { conversationId: string; requestId: string; content: string; useKnowledge: boolean }, handlers: {
    delta: (value: string) => void; done: () => void; error: (message: string) => void; signal?: AbortSignal;
  }) => {
    const response = await authFetch('/ai/chat/stream', { method: 'POST', body: JSON.stringify(payload), signal: handlers.signal, headers: { Accept: 'text/event-stream' } });
    if (!response.ok || !response.body) throw new Error(response.status === 429 ? 'Đã hết hạn mức AI hôm nay.' : 'Không thể kết nối Trợ lý AI.');
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ''; let finished = false;
    const parse = (block: string) => {
      const event = block.split('\n').find(line => line.startsWith('event:'))?.slice(6).trim();
      const data = block.split('\n').find(line => line.startsWith('data:'))?.slice(5).trim() ?? '';
      if (event === 'delta') { try { handlers.delta(JSON.parse(data) as string); } catch { handlers.delta(data); } }
      if (event === 'done' || event === 'duplicate') { finished = true; handlers.done(); }
      if (event === 'error') { try { handlers.error(JSON.parse(data).message); } catch { handlers.error('Không thể hoàn tất câu trả lời.'); } }
    };
    while (true) {
      const part = await reader.read(); if (part.done) break;
      buffer += decoder.decode(part.value, { stream: true }).replaceAll('\r\n', '\n');
      const blocks = buffer.split('\n\n'); buffer = blocks.pop() ?? ''; blocks.forEach(parse);
    }
    if (buffer.trim()) parse(buffer);
    if (!finished && !handlers.signal?.aborted) throw new Error('Kết nối bị ngắt trước khi câu trả lời hoàn tất. Hãy tải lại hội thoại để kiểm tra trạng thái.');
  },
  stop: (requestId: string) => apiFetch<null>(`/ai/chat/stop?requestId=${requestId}`, { method: 'POST' }),
};
