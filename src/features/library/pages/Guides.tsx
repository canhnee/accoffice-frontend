import { useEffect, useState } from 'react';
import { MarkdownEditor } from './MarkdownEditor';
import Markdown from 'react-markdown';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, post } from '@/shared/api/httpClient';

type GuideSummary = { id: number; title: string; updatedAt: string };
type Guide = GuideSummary & { bodyMarkdown: string };
type GuidePage = { items: GuideSummary[]; totalElements: number; totalPages: number };
const PAGE_SIZE = 15;

function Reader({ body }: { body: string }) {
  const [message, setMessage] = useState('');
  return <article className="min-w-0 space-y-3 break-words text-sm leading-6 [&_blockquote]:border-l-4 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_h1]:font-semibold [&_h2]:font-semibold [&_h1]:text-xl [&_h2]:text-lg [&_h3]:font-semibold [&_ol]:list-decimal [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:pl-5">
    <Markdown skipHtml components={{
      img: ({ alt }) => <span>{alt}</span>,
      a: ({ href, children }) => href?.startsWith('https://')
        ? <a href={href} target="_blank" rel="noreferrer" className="underline">{children}</a> : <span>{children}</span>,
      pre: ({ children }) => <div className="overflow-hidden rounded-lg bg-slate-900 text-slate-100">
        <button type="button" className="px-4 py-2 text-xs underline" onClick={async e => {
          const code = e.currentTarget.nextElementSibling?.textContent ?? '';
          try { await navigator.clipboard.writeText(code); setMessage('Đã sao chép đoạn lệnh.'); }
          catch { setMessage('Hãy chọn đoạn lệnh và sao chép thủ công.'); }
        }}>Sao chép lệnh</button>
        <pre className="overflow-x-auto px-4 pb-4">{children}</pre>
      </div>,
    }}>{body}</Markdown>
    {message && <p role="status">{message}</p>}
  </article>;
}

export default function Guides({ admin, initialArticleId }: { admin: boolean; initialArticleId?: number }) {
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number | undefined>(initialArticleId);
  const [draft, setDraft] = useState<Guide>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const id = setTimeout(() => setDebouncedSearch(trimmed), 1500);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    setPage(0);
  }, [debouncedSearch]);

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['articles', debouncedSearch, page],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
      if (debouncedSearch) qs.set('q', debouncedSearch);
      return apiFetch<GuidePage>('/articles/search?' + qs.toString());
    },
    staleTime: 0,
  });

  const shown = data?.items ?? [];
  const totalElements = data?.totalElements ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const activeSummary = shown.find(g => g.id === selected) ?? (initialArticleId ? { id: initialArticleId, title: '', updatedAt: '' } : shown[0]);

  const detailQuery = useQuery({
    queryKey: ['article', activeSummary?.id],
    queryFn: () => apiFetch<Guide>('/articles/' + activeSummary!.id),
    enabled: !!activeSummary && !draft,
    staleTime: 0,
  });
  const active = detailQuery.data;

  async function save(input: Guide, remove = false) {
    if (busy || (remove && !confirm('Xóa bài ' + input.title + '?'))) return;
    setBusy(true); setError('');
    const url = input.id ? '/articles/' + input.id : '/articles';
    try {
      if (remove) await apiFetch(url, { method: 'DELETE' });
      else {
        const result = await post<Guide>(url, { title: input.title, bodyMarkdown: input.bodyMarkdown });
        setSelected(result.id); setSearch(''); setDebouncedSearch(''); setPage(0);
      }
      setDraft(undefined);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['articles'] }),
        cache.invalidateQueries({ queryKey: ['article'] }),
      ]);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <div className={draft ? '' : 'grid gap-4 md:grid-cols-[17rem_minmax(0,1fr)]'}>
    <aside hidden={!!draft} className="panel min-w-0 space-y-3 p-4">
      <label className="field">Tìm hướng dẫn<input type="search" value={search} placeholder="Tiêu đề hoặc nội dung" onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') setDebouncedSearch(search.trim()); }} /></label>
      {admin && <button className="btn primary w-full" disabled={!!draft || busy}
        onClick={() => setDraft({ id: 0, title: '', bodyMarkdown: '', updatedAt: '' })}>Viết hướng dẫn</button>}
      {isPending ? <p>Đang tải…</p> : isError ? <button className="btn" onClick={() => refetch()}>Lỗi tải bài. Thử lại</button> :
        <p className="text-xs text-slate-500">{totalElements} bài viết</p>}
      {shown.map(g => <button key={g.id} disabled={!!draft || busy} aria-pressed={activeSummary?.id === g.id}
        className="block w-full break-words rounded px-3 py-2 text-left text-sm font-medium hover:bg-slate-50 aria-pressed:bg-slate-100"
        onClick={() => setSelected(g.id)}>{g.title}</button>)}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2 text-xs">
          <button type="button" className="btn px-2 py-1" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Trước</button>
          <span>{page + 1} / {totalPages}</span>
          <button type="button" className="btn px-2 py-1" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>Sau</button>
        </div>
      )}
    </aside>
    <section className="panel min-w-0 space-y-5 p-5">
      {error && <p className="error" role="alert">{error}</p>}
      {draft ? <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(draft); }}>
        <label className="field">Tiêu đề<input value={draft.title} required maxLength={200} onChange={e => setDraft({...draft, title: e.target.value})} /></label>
        <MarkdownEditor body={draft.bodyMarkdown} title={draft.title} change={bodyMarkdown => setDraft({...draft, bodyMarkdown})}>
          <Reader body={draft.bodyMarkdown} />
        </MarkdownEditor>
        <div className="flex gap-2"><button className="btn primary" disabled={busy || !draft.title.trim() || !draft.bodyMarkdown.trim()}>Lưu bài</button>
          <button className="btn" type="button" disabled={busy} onClick={() => setDraft(undefined)}>Hủy</button></div>
      </form> : activeSummary ? (
        detailQuery.isPending ? <p role="status" className="text-sm text-slate-600">Đang tải nội dung bài viết…</p> :
        detailQuery.isError ? <button className="btn" onClick={() => detailQuery.refetch()}>Không tải được nội dung. Thử lại</button> :
        active ? <>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="min-w-0"><h2 className="break-words text-lg font-semibold">{active.title}</h2>
              <p className="text-xs text-slate-500">Cập nhật {new Date(active.updatedAt).toLocaleString('vi-VN')}</p></div>
            {admin && <div className="flex gap-2"><button disabled={busy} className="btn" onClick={() => setDraft(active)}>Sửa bài</button>
              <button disabled={busy} className="btn" onClick={() => save(active, true)}>Xóa bài</button></div>}
          </div>
          <Reader key={active.id} body={active.bodyMarkdown} />
        </> : null
      ) : <p className="text-sm text-slate-600">{debouncedSearch ? 'Không có bài phù hợp.' : 'Chưa có bài hướng dẫn.'}</p>}
    </section>
  </div>;
}
