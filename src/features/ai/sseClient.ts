export type AiTerminalEvent =
  | { type: 'done'; payload: Record<string, unknown> }
  | { type: 'duplicate'; payload: Record<string, unknown> }
  | { type: 'source_invalidated'; payload: Record<string, unknown> }
  | { type: 'error'; payload: Record<string, unknown> };

export class AiStreamError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'AiStreamError';
    this.code = code;
  }
}

const routeLabels: Record<string,string> = {
  FEATURE_NAVIGATION: 'Đang kiểm tra danh mục chức năng AccOffice…',
  DOCUMENTS: 'Đang tìm tài liệu được phép đọc…',
  BHXH: 'Đang tra danh mục BHXH…',
  PERSONAL: 'Đang tra mã số thuế cá nhân…',
  BUSINESS: 'Đang tra mã số thuế doanh nghiệp…',
  BUSINESS_FILTER: 'Đang lọc danh sách doanh nghiệp vừa tra…',
  EXPORT_PREPARE: 'Đang chuẩn bị xem trước file Excel…',
  WORKFLOW: 'Đang điều phối chuỗi công cụ…',
  VAT: 'Đang tính VAT…',
  INVOICE_NAVIGATION: 'Đang mở hướng dẫn tìm mẫu hóa đơn…',
  INVOICE_LOOKUP: 'Đang kiểm tra phạm vi tra cứu hóa đơn…',
  MY_USAGE: 'Đang kiểm tra hạn mức hôm nay…',
  USAGE_SCOPE: 'Đang kiểm tra phạm vi hạn mức…',
  PERSONAL_FILES: 'Đang đếm tệp của bạn…',
  FILE_SCOPE: 'Đang kiểm tra phạm vi kho tệp…',
  INVOICE_SAMPLES: 'Đang tìm mẫu hóa đơn và báo giá…',
  CHAT: 'Đang soạn câu trả lời…',
};

type StreamHandlers = {
  progress?: (label: string) => void;
  onExport?: (payload: Record<string, unknown>) => void;
  delta: (text: string) => void;
  terminal: (event: AiTerminalEvent) => void;
  signal?: AbortSignal;
};

function parseData(data: string): unknown {
  try { return JSON.parse(data); } catch { return data; }
}

export async function readAiEventStream(body: ReadableStream<Uint8Array>, handlers: StreamHandlers): Promise<AiTerminalEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let eventName = '';
  let dataLines: string[] = [];
  const terminalState: { value: AiTerminalEvent | null } = { value: null };

  const consumeAvailableLines = (endOfStream: boolean) => {
    while (true) {
      const match = buffer.match(/\r\n|\r|\n/);
      if (!match || match.index === undefined) return;
      if (!endOfStream && match[0] === '\r' && match.index === buffer.length - 1) return;
      consumeLine(buffer.slice(0, match.index));
      buffer = buffer.slice(match.index + match[0].length);
      if (terminalState.value) return;
    }
  };

  const dispatch = () => {
    if (!eventName && dataLines.length === 0) return;
    const name = eventName || 'message';
    const raw = dataLines.join('\n');
    eventName = '';
    dataLines = [];
    const value = parseData(raw);
    if (name === 'route') {
      const kind = value && typeof value === 'object' && 'kind' in value ? value.kind : null;
      if (typeof kind === 'string' && Object.hasOwn(routeLabels, kind)) handlers.progress?.(routeLabels[kind]);
      return;
    }
    if (name === 'delta') {
      handlers.delta(typeof value === 'string' ? value : String(value ?? ''));
      return;
    }
    if (name === 'export') {
      if (value && typeof value === 'object') {
        handlers.onExport?.(value as Record<string, unknown>);
      }
      return;
    }
    if (name === 'done' || name === 'duplicate' || name === 'source_invalidated' || name === 'error') {
      const payload = value && typeof value === 'object' ? value as Record<string, unknown> : { message: String(value ?? '') };
      const terminal: AiTerminalEvent = { type: name, payload };
      terminalState.value = terminal;
      handlers.terminal(terminal);
    }
  };

  const consumeLine = (line: string) => {
    if (line === '') { dispatch(); return; }
    if (line.startsWith(':')) return;
    const separator = line.indexOf(':');
    const field = separator < 0 ? line : line.slice(0, separator);
    let value = separator < 0 ? '' : line.slice(separator + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value;
    if (field === 'data') dataLines.push(value);
  };

  try {
    while (!terminalState.value) {
      if (handlers.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
      const part = await reader.read();
      if (part.done) {
        buffer += decoder.decode();
        consumeAvailableLines(true);
        if (buffer.length) consumeLine(buffer);
        buffer = '';
        if (eventName || dataLines.length) dispatch();
        break;
      }
      buffer += decoder.decode(part.value, { stream: true });
      consumeAvailableLines(false);
    }
    const terminal = terminalState.value as AiTerminalEvent | null;
    if (terminal?.type === 'error') {
      const message = typeof terminal.payload.message === 'string' ? terminal.payload.message : 'Không thể hoàn tất câu trả lời.';
      const code = typeof terminal.payload.code === 'string' ? terminal.payload.code : undefined;
      throw new AiStreamError(message, code);
    }
    if (!terminal) {
      if (handlers.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
      throw new AiStreamError('Kết nối bị ngắt trước khi câu trả lời hoàn tất.');
    }
    return terminal;
  } finally {
    if (terminalState.value) {
      void reader.cancel().catch(() => undefined);
    }
    try { reader.releaseLock(); } catch { /* Already released by a failed stream. */ }
  }
}
