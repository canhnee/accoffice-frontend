import { ChatOcr } from './ChatOcr';
import { LookupSelect } from './LookupSelect';
import type { LookupMode } from './aiApi';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  Bot,
  Copy,
  History,
  Maximize2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { aiApi, type Conversation, type ExportSummary, type Message } from './aiApi';
import { ExportActionCard } from './ExportActionCard';
import { getCurrentSessionId } from '@/shared/api/httpClient';
import { AiQuotaError, isQuotaRejection, quotaErrorMessage } from './quota';
import { AiQuotaStatus } from './AiQuotaStatus';
import { isInternalRoute } from './internalLink';
import { notifyAiUsageChanged, useAiUsage } from './useAiUsage';

type ActiveRequest = {
  id: string;
  conversationId: string;
  epoch: number;
  assistantMessageId: string;
  controller: AbortController;
};

export function AiFloatingWidget() {
  const navigate = useNavigate();
  const sessionKey = getCurrentSessionId() ?? 'session';
  const selectedKey = `accoffice.ai.selected.${sessionKey}`;
  const draftKey = (id: string) => `accoffice.ai.draft.${sessionKey}.${id || 'new'}`;

  const [open, setOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState(() => sessionStorage.getItem(selectedKey) ?? '');
  const [messages, setMessages] = useState<Message[]>([]);
  const [exportsList, setExportsList] = useState<ExportSummary[]>([]);
  const [draft, setDraft] = useState(() => sessionStorage.getItem(draftKey(sessionStorage.getItem(selectedKey) ?? '')) ?? '');
  const [mode, setMode] = useState<LookupMode>('AUTO');
  const rag = mode !== 'GENERAL';
  const usageQuery = useAiUsage(open);
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const selectedRef = useRef(selected);
  const selectionEpoch = useRef(0);
  const messageLoadEpoch = useRef(0);
  const activeRef = useRef<ActiveRequest | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const list = await aiApi.conversations('');
      setConversations(list ?? []);
    } catch {
      // Keep widget usable even if history fetch fails silently
    }
  }, []);

  const loadMessages = useCallback(async (id: string, epoch = selectionEpoch.current, allowActiveRequest = '') => {
    if (!id) {
      if (selectedRef.current === '') {
        setMessages([]);
        setExportsList([]);
      }
      return;
    }
    const reqEpoch = ++messageLoadEpoch.current;
    try {
      const [list, exp] = await Promise.all([
        aiApi.messages(id),
        aiApi.exports(id).catch(() => [] as ExportSummary[]),
      ]);
      if (selectedRef.current !== id || selectionEpoch.current !== epoch || reqEpoch !== messageLoadEpoch.current) return;
      const active = activeRef.current;
      if (active?.conversationId === id && active.id !== allowActiveRequest) return;
      setMessages(list ?? []);
      setExportsList(exp ?? []);
    } catch {
      if (selectedRef.current !== id || selectionEpoch.current !== epoch || reqEpoch !== messageLoadEpoch.current) return;
      if (activeRef.current?.conversationId === id && activeRef.current.id !== allowActiveRequest) return;
      setMessages([]);
      setError('Không tải được nội dung cuộc trò chuyện.');
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const saved = sessionStorage.getItem(selectedKey) ?? '';
    if (saved !== selectedRef.current) {
      selectionEpoch.current++;
      selectedRef.current = saved;
      setSelected(saved);
      setDraft(sessionStorage.getItem(draftKey(saved)) ?? '');
    }
    void loadConversations();
    void loadMessages(saved, selectionEpoch.current);
  }, [open, selectedKey, loadConversations, loadMessages]);

  useEffect(() => {
    sessionStorage.setItem(selectedKey, selected);
    sessionStorage.setItem(draftKey(selected), draft);
  }, [selected, draft, selectedKey]);

  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
    }
  }, [draft, open]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, open]);

  const stopActiveRequest = useCallback(async (request = activeRef.current) => {
    if (!request) return;
    const stopPromise = aiApi.stop(request.id);
    request.controller.abort();
    if (activeRef.current?.id === request.id) {
      activeRef.current = null;
      setBusy(false);
    }
    try {
      await stopPromise;
    } catch {
      if (selectedRef.current === request.conversationId) {
        setError('Không xác nhận được yêu cầu dừng.');
        setMessages(v => v.map(m => (m.id === request.assistantMessageId ? { ...m, status: 'FAILED' } : m)));
      }
      return;
    } finally {
      notifyAiUsageChanged();
    }
    setMessages(v => v.map(m => (m.id === request.assistantMessageId ? { ...m, status: 'STOPPED' } : m)));
    if (selectedRef.current === request.conversationId) {
      void loadMessages(request.conversationId, request.epoch, request.id);
    }
  }, [loadMessages]);

  useEffect(() => () => {
    const request = activeRef.current;
    if (request) {
      void aiApi.stop(request.id);
      request.controller.abort();
      activeRef.current = null;
    }
  }, []);

  function chooseConversation(id: string) {
    if (id === selectedRef.current) {
      setShowHistory(false);
      return;
    }
    sessionStorage.setItem(draftKey(selectedRef.current), draft);
    const active = activeRef.current;
    if (active && active.conversationId !== id) void stopActiveRequest(active);
    selectionEpoch.current++;
    selectedRef.current = id;
    setSelected(id);
    setMessages([]);
    setExportsList([]);
    setDraft(sessionStorage.getItem(draftKey(id)) ?? '');
    setError('');
    setShowHistory(false);
    void loadMessages(id, selectionEpoch.current);
  }

  async function newConversation() {
    try {
      const c = await aiApi.create();
      setConversations(v => [c, ...v]);
      chooseConversation(c.id);
    } catch {
      setError('Không tạo được cuộc trò chuyện mới.');
    }
  }

  async function removeConversation(c: Conversation) {
    if (!window.confirm(`Xóa cuộc trò chuyện “${c.title}”?`)) return;
    try {
      if (activeRef.current?.conversationId === c.id) await stopActiveRequest(activeRef.current);
      await aiApi.remove(c.id);
      setConversations(v => v.filter(x => x.id !== c.id));
      if (selectedRef.current === c.id) chooseConversation('');
    } catch {
      setError('Không xóa được cuộc trò chuyện.');
    }
  }

  async function send(question?: string) {
    const content = (question ?? draft).trim();
    if (!content || busy) return;
    let id = selectedRef.current;
    if (!id) {
      try {
        const c = await aiApi.create();
        id = c.id;
        setConversations(v => [c, ...v]);
        selectionEpoch.current++;
        selectedRef.current = id;
        setSelected(id);
        setMessages([]);
        setDraft('');
      } catch {
        setError('Không tạo được cuộc trò chuyện mới.');
        return;
      }
    }

    const epoch = selectionEpoch.current;
    const requestId = crypto.randomUUID();
    const controller = new AbortController();
    const localUser: Message = {
      id: crypto.randomUUID(),
      role: 'USER',
      content,
      status: 'COMPLETED',
      ragEnabled: rag,
      createdAt: new Date().toISOString(),
      sources: [],
    };
    const localBot: Message = {
      id: crypto.randomUUID(),
      role: 'ASSISTANT',
      content: '',
      status: 'STREAMING',
      ragEnabled: rag,
      createdAt: new Date().toISOString(),
      sources: [],
    };
    const request: ActiveRequest = { id: requestId, conversationId: id, epoch, assistantMessageId: localBot.id, controller };
    activeRef.current = request;
    setProgress(mode === 'AUTO' ? 'Đang chọn công cụ…' : 'Đang xử lý…'); setBusy(true);
    setDraft('');
    setError('');
    setMessages(v => [...v, localUser, localBot]);

    const isCurrent = () =>
      activeRef.current?.id === requestId && selectedRef.current === id && selectionEpoch.current === epoch;

    try {
      await aiApi.send(
        { conversationId: id, requestId, content, useKnowledge: rag, mode },
        {
          progress: label => { if (isCurrent()) setProgress(label); },
          onExport: item => {
            if (isCurrent()) {
              setExportsList(v => (v.some(x => x.id === item.id) ? v.map(x => (x.id === item.id ? item : x)) : [...v, item]));
            }
          },
          delta: text => {
            if (isCurrent()) {
              setMessages(v => v.map(m => (m.id === localBot.id ? { ...m, content: m.content + text } : m)));
            }
          },
          terminal: event => {
            if (!isCurrent()) return;
            setBusy(false);
            if (event.type === 'error') {
              const message = typeof event.payload.message === 'string' ? event.payload.message : 'Không thể hoàn tất câu trả lời.';
              setError(message);
              return;
            }
            if (event.type === 'source_invalidated') {
              sessionStorage.removeItem(draftKey(id));
              setMessages(v => v.filter(m => m.id !== localBot.id));
              setError('Nguồn tham khảo đã thay đổi trong lúc trả lời.');
              void loadMessages(id, epoch, requestId);
              return;
            }
            if (event.type === 'duplicate') return;
            const status = event.payload.status === 'STOPPED' ? 'STOPPED' : 'COMPLETED';
            const sources = Array.isArray(event.payload.sources) ? (event.payload.sources as Message['sources']) : undefined;
            setMessages(v => v.map(m => (m.id === localBot.id ? { ...m, status, ...(sources ? { sources } : {}) } : m)));
          },
          signal: controller.signal,
        },
      );
      if (isCurrent()) {
        await loadMessages(id, epoch, requestId);
        void loadConversations();
      }
    } catch (e) {
      if (isCurrent() && !controller.signal.aborted) {
        const code = e instanceof AiQuotaError ? e.code : undefined;
        if (isQuotaRejection(code)) {
          setDraft(content);
          setMessages(v => v.filter(m => m.id !== localUser.id && m.id !== localBot.id));
          setError(quotaErrorMessage(code, e instanceof Error ? e.message : undefined));
        } else {
          setError(e instanceof Error ? e.message : 'Không gửi được câu hỏi.');
          setMessages(v => v.map(m => (m.id === localBot.id ? { ...m, status: 'FAILED' } : m)));
        }
      } else if (isCurrent() && controller.signal.aborted) {
        setMessages(v => v.map(m => (m.id === localBot.id ? { ...m, status: 'STOPPED' } : m)));
      }
    } finally {
      if (activeRef.current?.id === requestId) {
        activeRef.current = null;
        setBusy(false);
      }
      notifyAiUsageChanged();
    }
  }

  async function openCitation(messageId: string, citation: number, type: string) {
    try {
      const r = await aiApi.openSource(messageId, citation);
      if (type === 'ARTICLE') navigate('/library?tool=guides&article=' + encodeURIComponent(r.sourceRef));
      else if (type === 'FILE') navigate('/library');
      else navigate('/tax?tool=bhxh');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nguồn đã thay đổi hoặc không còn quyền truy cập.');
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Mở Trợ lý AI"
        title="Trợ lý AI kế toán"
        className="fixed right-5 bottom-5 z-40 inline-flex h-13 w-13 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-gradient-to-br from-[#1E3A5F] to-[#2d6f9f] text-white shadow-[0_14px_34px_-8px_rgba(30,58,95,0.48),inset_0_1px_1px_rgba(255,255,255,0.4)] transition-all duration-200 hover:scale-105 active:scale-95"
      >
        <Sparkles size={22} />
        {busy && (
          <span className="absolute -top-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400 animate-pulse" />
        )}
      </button>
    );
  }

  return (
    <aside
      aria-label="Trợ lý AI nổi"
      className="fixed right-3 bottom-3 z-40 flex h-[min(600px,calc(100dvh-5.5rem))] w-[min(420px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/88 ring-1 ring-slate-900/10 backdrop-blur-xl backdrop-saturate-150 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28),inset_0_1px_1px_rgba(255,255,255,0.95)] sm:right-5 sm:bottom-5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/60 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="hidden min-[380px]:grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#1E3A5F] to-[#2d6f9f] text-white shadow-sm">
            <Bot size={17} />
          </span>
          <div className="min-w-0">
            <span className="whitespace-nowrap text-sm font-semibold text-slate-900">Trợ lý AI</span>
            <p className="hidden min-[400px]:block truncate text-[11px] text-slate-500">Hỏi đáp nghiệp vụ &amp; tra cứu nội bộ</p>
          </div>
        </div>

        <div className="shrink-0">
          <AiQuotaStatus query={usageQuery} compact />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void newConversation()}
            title="Trò chuyện mới"
            aria-label="Trò chuyện mới"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-[#1E3A5F]"
          >
            <MessageSquarePlus size={16} />
          </button>
          <button
            type="button"
            onClick={() => setShowHistory(v => !v)}
            title="Lịch sử trò chuyện"
            aria-label="Lịch sử trò chuyện"
            className={`rounded-lg p-1.5 transition-colors ${
              showHistory ? 'bg-[#1E3A5F]/10 text-[#1E3A5F]' : 'text-slate-500 hover:bg-slate-900/5 hover:text-[#1E3A5F]'
            }`}
          >
            <History size={16} />
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate('/ai');
            }}
            title="Mở toàn màn hình"
            aria-label="Mở toàn màn hình"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-[#1E3A5F]"
          >
            <Maximize2 size={15} />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="Thu gọn"
            aria-label="Thu gọn Trợ lý AI"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-900/5 hover:text-slate-800"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* History drawer */}
      {showHistory && (
        <div className="max-h-56 overflow-y-auto border-b border-slate-200/80 bg-slate-50/90 p-2 space-y-1">
          {conversations.length === 0 ? (
            <p className="px-2 py-3 text-center text-xs text-slate-500">Chưa có cuộc trò chuyện nào.</p>
          ) : (
            conversations.map(c => (
              <div
                key={c.id}
                className={`group flex items-center rounded-lg ${
                  selected === c.id ? 'bg-[#EDF2F7] text-[#1E3A5F]' : 'hover:bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => chooseConversation(c.id)}
                  className="min-w-0 flex-1 truncate px-2.5 py-2 text-left text-xs font-medium"
                >
                  {c.title}
                </button>
                <button
                  type="button"
                  aria-label="Xóa"
                  onClick={() => void removeConversation(c)}
                  className="mr-1 hidden rounded p-1 text-rose-600 hover:bg-rose-50 group-hover:block"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="mt-8 text-center">
            <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-[#EDF2F7] text-[#1E3A5F]">
              <Sparkles size={20} />
            </div>
            <p className="text-sm font-semibold text-slate-800">Bạn cần hỗ trợ việc gì?</p>
            <p className="mt-1 text-xs text-slate-500">Hỏi nhanh nghiệp vụ kế toán ngay trên trang đang làm.</p>
            <div className="mt-4 flex flex-col gap-1.5">
              {[
                'Cách lập hóa đơn điều chỉnh?',
                'Hồ sơ đăng ký BHXH gồm những gì?',
                ...(mode === 'AUTO' ? ['Hôm nay tôi có bao nhiêu tệp PDF?', 'Tôi còn bao nhiêu lượt hỏi?'] : ['Giải thích cách tính VAT ngược']),
              ].map(q => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setDraft(q)}
                  className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:border-[#2d6f9f]/40 hover:bg-white"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <article
              key={m.id}
              className={
                m.role === 'USER'
                  ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-sm border border-[#D4E2F0] bg-[#EDF2F7] px-3.5 py-2.5 text-slate-900 shadow-sm selection:bg-blue-200 selection:text-slate-900'
                  : 'max-w-[95%] rounded-2xl rounded-bl-sm border border-slate-200/70 bg-white/90 px-3.5 py-2.5 text-slate-900 shadow-sm selection:bg-blue-200 selection:text-slate-900'
              }
            >
              {m.role === 'USER' ? (
                <p className="whitespace-pre-wrap text-xs leading-5 text-slate-900">{m.content}</p>
              ) : (
                <div className="[&_a]:font-semibold [&_a]:text-blue-700 [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-blue-900 prose prose-xs max-w-none text-xs leading-5 text-slate-900">
                  <ReactMarkdown
                    components={{
                      a: ({ href, children, ...props }) =>
                        isInternalRoute(href) ? (
                          <a
                            {...props}
                            href={href}
                            onClick={e => {
                              e.preventDefault();
                              navigate(href);
                            }}
                          >
                            {children}
                          </a>
                        ) : (
                          <a {...props} href={href} target="_blank" rel="noreferrer noopener">
                            {children}
                          </a>
                        ),
                    }}
                  >
                    {m.content || (busy && i === messages.length - 1 ? progress : '')}
                  </ReactMarkdown>
                </div>
              )}

              {exportsList.filter(ex => ex.messageId === m.id).map(ex => (
                <ExportActionCard
                  key={ex.id}
                  item={ex}
                  compact
                  onUpdated={updated => setExportsList(v => v.map(x => (x.id === updated.id ? updated : x)))}
                />
              ))}

              {m.status === 'FAILED' && (
                <div className="mt-1.5 text-[11px] text-rose-600">
                  Gián đoạn.{' '}
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => {
                      const prev = messages.slice(0, i).reverse().find(x => x.role === 'USER');
                      if (prev) void send(prev.content);
                    }}
                  >
                    Thử lại
                  </button>
                </div>
              )}

              {m.sources?.length > 0 && (
                <div className="mt-2.5 border-t border-slate-200/80 pt-2 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Nguồn tham khảo</div>
                  {m.sources.map((s, n) => (
                    <details key={`${s.sourceType}-${s.sourceRef}-${n}`} className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 text-[11px]">
                      <summary className="cursor-pointer font-medium text-[#1E3A5F]">
                        [{n + 1}] {s.title}
                      </summary>
                      <p className="mt-1 whitespace-pre-wrap text-slate-600">{s.excerpt}</p>
                      <button
                        type="button"
                        className="mt-1 text-[11px] font-semibold text-[#2d6f9f] underline"
                        onClick={() => void openCitation(m.id, n + 1, s.sourceType)}
                      >
                        Mở nguồn gốc
                      </button>
                    </details>
                  ))}
                </div>
              )}

              {m.role === 'ASSISTANT' && m.content && (
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(m.content)}
                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700"
                >
                  <Copy size={11} /> Sao chép
                </button>
              )}
            </article>
          ))
        )}
        {exportsList.filter(ex => !messages.some(m => m.id === ex.messageId)).map(ex => (
          <ExportActionCard
            key={ex.id}
            item={ex}
            compact
            onUpdated={updated => setExportsList(v => v.map(x => (x.id === updated.id ? updated : x)))}
          />
        ))}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div role="alert" className="mx-3 mb-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-slate-200/80 bg-white/75 p-3">
        <div className="rounded-xl border border-slate-300/80 bg-white p-2 focus-within:border-[#2d6f9f]">
          <textarea
            ref={inputRef}
            aria-label="Nhập câu hỏi nhanh"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            maxLength={4000}
            placeholder="Hỏi Trợ lý AI… (Enter gửi)"
            className="max-h-28 min-h-9 w-full resize-none overflow-y-auto px-1 text-xs outline-none"
          />
          <div className="mt-1 flex items-center justify-between">
            <LookupSelect mode={mode} busy={busy} setMode={setMode} /><ChatOcr key={sessionKey + ":" + selected} disabled={busy} />
            {busy ? (
              <button
                type="button"
                onClick={() => void stopActiveRequest()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white"
              >
                <Square size={12} /> Dừng
              </button>
            ) : (
              <button
                type="button"
                disabled={!draft.trim()}
                onClick={() => void send()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1E3A5F] px-2.5 py-1.5 text-xs font-medium text-white transition-opacity disabled:opacity-40"
              >
                <Send size={13} /> Gửi
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
