import { useId, useRef, useState, type ReactNode } from 'react';
import { Bold, Italic, Heading2, List, ListOrdered, Link2, SquareCode, Quote, Columns2, Eye, Pencil } from 'lucide-react';

const tools = [
  { label: 'Tiêu đề mục', icon: Heading2, prefix: '## ', block: true },
  { label: 'In đậm', icon: Bold, prefix: '**', suffix: '**', key: 'b' },
  { label: 'In nghiêng', icon: Italic, prefix: '*', suffix: '*', key: 'i' },
  { label: 'Danh sách', icon: List, prefix: '- ', block: true },
  { label: 'Danh sách đánh số', icon: ListOrdered, prefix: '1. ', block: true },
  { label: 'Trích dẫn', icon: Quote, prefix: '> ', block: true },
  { label: 'Liên kết', icon: Link2, prefix: '[', suffix: '](https://)', key: 'k' },
  { label: 'Khối lệnh', icon: SquareCode, prefix: '```\n', suffix: '\n```', block: true },
];

const modes = [
  { id: 'write', name: 'Soạn', icon: Pencil },
  { id: 'split', name: 'Song song', icon: Columns2 },
  { id: 'read', name: 'Xem trước', icon: Eye },
] as const;

type Props = { body: string; change: (body: string) => void; title: string; children: ReactNode };

export function MarkdownEditor({ body, change, title, children }: Props) {
  const [mode, setMode] = useState<'write' | 'split' | 'read'>(() =>
    window.matchMedia('(min-width: 768px)').matches ? 'split' : 'write');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  function insert(tool: typeof tools[number]) {
    const field = textarea.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const chosen = body.slice(start, end);
    const text = chosen || tool.label;
    const before = body.slice(0, start);
    const after = body.slice(end);
    const lead = tool.block && before && !before.endsWith('\n') ? '\n' : '';
    const tail = tool.block && after && !after.startsWith('\n') ? '\n' : '';
    const formatted = tool.block && !tool.suffix
      ? text.split('\n').map((line, i) => (tool.icon === ListOrdered ? (i + 1) + '. ' : tool.prefix) + line).join('\n')
      : tool.prefix + text + (tool.suffix ?? '');
    const updated = before + lead + formatted + tail + after;
    if (updated.length > field.maxLength) return;
    change(updated);
    const from = start + lead.length + tool.prefix.length;
    requestAnimationFrame(() => {
      field.focus();
      if (tool.key === 'k' && chosen) {
        const url = from + text.length + 2;
        field.setSelectionRange(url, url + 8);
      } else {
        field.setSelectionRange(from, start + lead.length + formatted.length - (tool.suffix?.length ?? 0));
      }
    });
  }

  return <div className="min-w-0 overflow-hidden rounded-lg border border-slate-300">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 p-2">
      <div className="flex flex-wrap items-center" role="group" aria-label="Định dạng Markdown">
        {mode !== 'read' && tools.map(tool => <button key={tool.label} type="button"
          title={tool.label + (tool.key ? ' (Ctrl+' + tool.key.toUpperCase() + ')' : '')} aria-label={tool.label}
          onMouseDown={e => e.preventDefault()} onClick={() => insert(tool)}
          className="grid size-9 place-items-center rounded text-slate-700 hover:bg-slate-200">
          <tool.icon size={17} />
        </button>)}
      </div>
      <div className="flex rounded-md border border-slate-200 bg-white p-0.5" role="group" aria-label="Chế độ soạn">
        {modes.map(m => <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}
          className="flex min-h-8 items-center gap-1.5 rounded px-2 text-xs font-medium text-slate-600 aria-pressed:bg-[#1E3A5F] aria-pressed:text-white">
          <m.icon size={14} />{m.name}
        </button>)}
      </div>
    </div>
    <div className={mode === 'split' ? 'grid min-w-0 md:grid-cols-2' : ''}>
      <div hidden={mode === 'read'} className="min-w-0">
        <label htmlFor={id} className="block px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Nội dung Markdown</label>
        <textarea id={id} ref={textarea} maxLength={100000} value={body}
          placeholder="Viết hướng dẫn hoặc dùng thanh định dạng phía trên…"
          className="block h-[clamp(16rem,40vh,34rem)] w-full resize-y p-4 font-mono text-sm leading-6 outline-offset-[-2px]"
          onChange={e => change(e.target.value)} onKeyDown={e => {
            if (!(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing) return;
            const tool = tools.find(t => t.key === e.key.toLowerCase());
            if (tool) { e.preventDefault(); e.stopPropagation(); insert(tool); }
          }} />
      </div>
      {mode !== 'write' && <section aria-label="Bản xem trước" className={'min-w-0 bg-slate-50/50 ' +
        (mode === 'split' ? 'border-t border-slate-200 md:border-l md:border-t-0' : '')}>
        <h2 className="px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Xem trước</h2>
        <div className="h-[clamp(16rem,40vh,34rem)] overflow-auto break-words p-4">
          {title && <h1 className="mb-4 border-b border-slate-200 pb-3 text-xl font-semibold">{title}</h1>}
          {body.trim() ? children : <p className="text-sm text-slate-500">Nội dung sẽ hiển thị tại đây khi bạn nhập.</p>}
        </div>
      </section>}
    </div>
  </div>;
}
