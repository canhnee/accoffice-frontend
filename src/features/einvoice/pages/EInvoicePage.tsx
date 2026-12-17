import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FilePlus2,
  FileSearch,
  Image as ImageIcon,
  Layers,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Profile } from '@/shared/api/httpClient';
import { formatBytes } from '@/engines/pdf/pdfTools';
import {
  createAlbumItem,
  deleteAlbumItem,
  downloadAlbumQuotePdf,
  EINVOICE_PROVIDERS,
  fetchAlbumImageBlob,
  listAlbumItems,
  updateAlbumItem,
  type InvoiceAlbumItem,
} from '../einvoiceAlbumApi';

function formatTimestamp(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function AlbumImage({
  item,
  className = '',
  alt,
  emptyLabel = 'Chưa có ảnh mẫu',
}: {
  item: InvoiceAlbumItem;
  className?: string;
  alt: string;
  emptyLabel?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!item.hasImage) {
      setSrc(null);
      setLoading(false);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);
    setFailed(false);

    fetchAlbumImageBlob(item.id)
      .then(blob => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setSrc(null);
          setFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [item.id, item.hasImage, item.updatedAt, item.sampleImageName]);

  if (!item.hasImage) {
    return (
      <div className={`flex flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-400 ${className}`}>
        <ImageIcon size={24} />
        <span className="text-xs">{emptyLabel}</span>
      </div>
    );
  }

  if (loading) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 text-xs text-slate-400 ${className}`}>
        Đang tải ảnh…
      </div>
    );
  }

  if (failed || !src) {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-slate-100 text-xs text-slate-500 ${className}`}>
        <ImageIcon size={20} className="text-slate-400" />
        <span>Không hiển thị được ảnh</span>
      </div>
    );
  }

  return <img src={src} alt={alt} className={className} />;
}

const MS_INVOICE_WAITING = [
  {
    code: 'INV-001',
    name: 'Tra cứu TK01-MS',
    desc: 'Kiểm tra trạng thái tờ khai đăng ký hóa đơn điện tử gửi MS-Invoice.',
    icon: FileSearch,
  },
  {
    code: 'INV-002',
    name: 'Khởi tạo mẫu hóa đơn',
    desc: 'Gửi cấu hình ký hiệu, màu sắc, QR và trường hiển thị qua kết nối MS-Invoice.',
    icon: FilePlus2,
  },
  {
    code: 'INV-003',
    name: 'Tải hàng loạt PDF / XML',
    desc: 'Tập hợp và tải hóa đơn điện tử PDF, XML hoặc gói ZIP theo kỳ lọc.',
    icon: Layers,
  },
] as const;

export function EInvoicePage() {
  const user = useOutletContext<Profile>();
  const isAdmin = user?.role === 'ADMIN';
  const queryClient = useQueryClient();

  const [provider, setProvider] = useState<string>('ALL');
  const [groupName, setGroupName] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [actionError, setActionError] = useState('');
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const [previewItem, setPreviewItem] = useState<InvoiceAlbumItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InvoiceAlbumItem | null>(null);

  // Admin editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InvoiceAlbumItem | null>(null);
  const [formProvider, setFormProvider] = useState<string>(EINVOICE_PROVIDERS[0]);
  const [formGroupName, setFormGroupName] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formImage, setFormImage] = useState<File | null>(null);
  const [formQuotePdf, setFormQuotePdf] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [removeQuotePdf, setRemoveQuotePdf] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewItem]);

  const {
    data: items = [],
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['einvoice-album', { provider, groupName, q: debouncedQuery }],
    queryFn: () => listAlbumItems({ provider, groupName, q: debouncedQuery }),
  });

  const { data: allItems = [] } = useQuery({
    queryKey: ['einvoice-album-all'],
    queryFn: () => listAlbumItems(),
    staleTime: 30_000,
  });

  const groupOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of allItems) {
      if (it.groupName && it.groupName.trim()) {
        set.add(it.groupName.trim());
      }
    }
    for (const it of items) {
      if (it.groupName && it.groupName.trim()) {
        set.add(it.groupName.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [allItems, items]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const title = formTitle.trim();
      if (!title) {
        throw new Error('Vui lòng nhập tiêu đề mẫu hóa đơn.');
      }
      const metadata = {
        provider: formProvider,
        groupName: formGroupName.trim() || null,
        title,
        description: formDescription.trim() || null,
      };
      if (editingItem) {
        return updateAlbumItem(
          editingItem.id,
          { ...metadata, removeImage, removeQuotePdf },
          { image: formImage, quotePdf: formQuotePdf },
        );
      }
      return createAlbumItem(metadata, { image: formImage, quotePdf: formQuotePdf });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['einvoice-album'] });
      void queryClient.invalidateQueries({ queryKey: ['einvoice-album-all'] });
      setEditorOpen(false);
      setEditingItem(null);
      setFormError('');
    },
    onError: err => {
      setFormError(err instanceof Error ? err.message : 'Không lưu được mục album.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteAlbumItem(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['einvoice-album'] });
      void queryClient.invalidateQueries({ queryKey: ['einvoice-album-all'] });
      if (previewItem && deleteTarget && previewItem.id === deleteTarget.id) {
        setPreviewItem(null);
      }
      setDeleteTarget(null);
      setActionError('');
    },
    onError: err => {
      setActionError(err instanceof Error ? err.message : 'Không xóa được mục album.');
      setDeleteTarget(null);
    },
  });

  function openCreateModal() {
    setEditingItem(null);
    setFormProvider(provider !== 'ALL' ? provider : EINVOICE_PROVIDERS[0]);
    setFormGroupName(groupName !== 'ALL' ? groupName : '');
    setFormTitle('');
    setFormDescription('');
    setFormImage(null);
    setFormQuotePdf(null);
    setRemoveImage(false);
    setRemoveQuotePdf(false);
    setFormError('');
    setEditorOpen(true);
  }

  function openEditModal(item: InvoiceAlbumItem) {
    setEditingItem(item);
    setFormProvider(item.provider);
    setFormGroupName(item.groupName ?? '');
    setFormTitle(item.title);
    setFormDescription(item.description ?? '');
    setFormImage(null);
    setFormQuotePdf(null);
    setRemoveImage(false);
    setRemoveQuotePdf(false);
    setFormError('');
    setEditorOpen(true);
  }

  async function handleDownloadPdf(item: InvoiceAlbumItem) {
    setActionError('');
    setDownloadingId(item.id);
    try {
      await downloadAlbumQuotePdf(item.id, item.quotePdfName || `${item.provider}-${item.id}-bao-gia.pdf`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không tải được tệp báo giá PDF.');
    } finally {
      setDownloadingId(null);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    saveMutation.mutate();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/" className="inline-flex items-center gap-1 font-medium text-[#1E3A5F] hover:underline">
          <ArrowLeft size={13} />
          Tổng quan
        </Link>
        <span>/</span>
        <span>Hóa đơn điện tử</span>
      </div>

      <div className="panel flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-md border border-slate-200 bg-[#F4F5F7] text-[#1E3A5F]">
            <Receipt size={18} />
          </span>
          <div>
            <h1 className="title">Hóa đơn điện tử</h1>
            <p className="mt-1 text-sm text-slate-500">
              Album mẫu hóa đơn &amp; báo giá theo nhà cung cấp (INV-004) và các tiện ích chờ tích hợp MS-Invoice.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            INV-004 · Sẵn sàng
          </span>
          {isAdmin && (
            <button type="button" className="btn primary" onClick={openCreateModal}>
              <Plus size={15} />
              Thêm mẫu &amp; báo giá
            </button>
          )}
        </div>
      </div>

      {/* INV-004: Album mẫu hóa đơn và báo giá */}
      <section className="panel space-y-5 p-5" aria-labelledby="inv-004-heading">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <FileCheck2 size={17} className="text-[#1E3A5F]" />
              <h2 id="inv-004-heading" className="text-base font-semibold text-slate-900">
                Album mẫu hóa đơn và báo giá
              </h2>
              <span className="rounded bg-[#EDF2F7] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E3A5F]">
                INV-004
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Chọn nhà cung cấp, lọc theo nhóm mẫu hoặc tìm kiếm để xem ảnh mẫu kích thước lớn và tải bảng báo giá PDF.
            </p>
          </div>
          <span className="text-xs text-slate-500">
            Hiển thị <strong className="font-semibold text-slate-900">{items.length}</strong> mẫu
          </span>
        </div>

        {/* Filter bar */}
        <div className="space-y-3 border-y border-slate-100 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo nhà cung cấp">
            {(['ALL', ...EINVOICE_PROVIDERS] as const).map(p => {
              const active = provider === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProvider(p)}
                  aria-pressed={active}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {p === 'ALL' ? 'Tất cả' : p}
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_240px]">
            <label className="relative block">
              <span className="sr-only">Tìm kiếm mẫu hóa đơn</span>
              <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="Tìm theo tên mẫu, mô tả, nhóm mẫu…"
                className="control pl-9"
              />
            </label>

            <label className="block">
              <span className="sr-only">Lọc theo nhóm mẫu</span>
              <select
                value={groupName}
                onChange={e => setGroupName(e.target.value)}
                className="control"
                aria-label="Nhóm mẫu"
              >
                <option value="ALL">Tất cả nhóm mẫu</option>
                {groupOptions.map(g => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {actionError && (
          <p role="alert" className="error text-xs">
            {actionError}
          </p>
        )}

        {isError && (
          <p role="alert" className="error text-xs">
            {error instanceof Error ? error.message : 'Không tải được danh sách album mẫu hóa đơn.'}
          </p>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map(n => (
              <div key={n} className="h-72 animate-pulse rounded-lg border border-slate-200 bg-slate-50" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-6 py-12 text-center">
            <ImageIcon size={28} className="mx-auto text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">Chưa có mẫu hóa đơn phù hợp</p>
            <p className="mt-1 text-xs text-slate-500">
              Thử đổi bộ lọc nhà cung cấp, nhóm mẫu hoặc từ khóa tìm kiếm.
            </p>
            {(provider !== 'ALL' || groupName !== 'ALL' || searchInput) && (
              <button
                type="button"
                className="btn mt-4 text-xs"
                onClick={() => {
                  setProvider('ALL');
                  setGroupName('ALL');
                  setSearchInput('');
                }}
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(item => (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition-shadow hover:shadow-md"
              >
                <div className="group relative aspect-[16/10] w-full overflow-hidden border-b border-slate-100 bg-slate-50">
                  <AlbumImage
                    item={item}
                    alt={`Mẫu hóa đơn ${item.title}`}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  {item.hasImage && (
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      aria-label={`Xem ảnh lớn ${item.title}`}
                      className="absolute inset-0 flex items-center justify-center bg-slate-950/0 text-white opacity-0 transition-all group-hover:bg-slate-950/35 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-900/85 px-3 py-1.5 text-xs font-medium shadow">
                        <ZoomIn size={14} />
                        Xem ảnh lớn
                      </span>
                    </button>
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-2.5 p-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[#EDF2F7] px-2 py-0.5 text-[11px] font-semibold text-[#1E3A5F]">
                      {item.provider}
                    </span>
                    {item.groupName && (
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {item.groupName}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                    {item.description && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-auto flex items-center gap-1.5 pt-1 text-[11px] text-slate-400">
                    <Clock size={12} />
                    <span>Cập nhật: {formatTimestamp(item.updatedAt)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.hasImage && (
                      <button
                        type="button"
                        className="btn min-h-8 px-2.5 py-1 text-xs"
                        onClick={() => setPreviewItem(item)}
                      >
                        <ExternalLink size={13} />
                        Xem ảnh
                      </button>
                    )}
                    {item.hasQuotePdf && (
                      <button
                        type="button"
                        className="btn primary min-h-8 px-2.5 py-1 text-xs"
                        disabled={downloadingId === item.id}
                        onClick={() => void handleDownloadPdf(item)}
                      >
                        <Download size={13} />
                        {downloadingId === item.id
                          ? 'Đang tải…'
                          : `Báo giá PDF${item.quotePdfSize ? ` (${formatBytes(item.quotePdfSize)})` : ''}`}
                      </button>
                    )}
                    {!item.hasImage && !item.hasQuotePdf && (
                      <span className="text-xs text-slate-400">Chưa có tệp đính kèm</span>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn min-h-8 p-1.5 text-xs"
                        aria-label={`Sửa ${item.title}`}
                        title="Sửa"
                        onClick={() => openEditModal(item)}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn min-h-8 p-1.5 text-xs text-red-600 hover:border-red-200 hover:bg-red-50"
                        aria-label={`Xóa ${item.title}`}
                        title="Xóa"
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* INV-001..003: Waiting for MS-Invoice API/credentials */}
      <section className="space-y-3" aria-labelledby="ms-invoice-waiting-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ms-invoice-waiting-heading" className="text-sm font-semibold text-slate-700">
            Tiện ích kết nối MS-Invoice
          </h2>
          <span className="rounded border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
            Chờ API &amp; thông tin xác thực MS-Invoice
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {MS_INVOICE_WAITING.map(tool => {
            const Icon = tool.icon;
            return (
              <div key={tool.code} className="panel flex flex-col justify-between gap-3 p-4 opacity-90">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded bg-slate-100 text-slate-500">
                      <Icon size={15} />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{tool.name}</div>
                      <div className="font-mono text-xs text-slate-400">{tool.code}</div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded border border-slate-200 bg-[#F4F5F7] px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    Chờ tích hợp
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-500">{tool.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Lightbox Modal for full-size sample image */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Xem ảnh mẫu ${previewItem.title}`}
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[#EDF2F7] px-2 py-0.5 text-xs font-semibold text-[#1E3A5F]">
                    {previewItem.provider}
                  </span>
                  {previewItem.groupName && (
                    <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
                      {previewItem.groupName}
                    </span>
                  )}
                  <h3 className="truncate text-sm font-semibold text-slate-900">{previewItem.title}</h3>
                </div>
                {previewItem.description && (
                  <p className="mt-0.5 truncate text-xs text-slate-500">{previewItem.description}</p>
                )}
              </div>
              <button
                type="button"
                className="btn min-h-8 p-1.5"
                aria-label="Đóng xem ảnh"
                onClick={() => setPreviewItem(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-slate-100 p-4">
              <AlbumImage
                item={previewItem}
                alt={`Ảnh đầy đủ ${previewItem.title}`}
                className="mx-auto max-h-[68vh] w-auto rounded border border-slate-200 bg-white object-contain shadow-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
              <span>Cập nhật: {formatTimestamp(previewItem.updatedAt)}</span>
              <div className="flex items-center gap-2">
                {previewItem.hasQuotePdf && (
                  <button
                    type="button"
                    className="btn primary text-xs"
                    disabled={downloadingId === previewItem.id}
                    onClick={() => void handleDownloadPdf(previewItem)}
                  >
                    <Download size={14} />
                    {downloadingId === previewItem.id ? 'Đang tải…' : 'Tải báo giá PDF'}
                  </button>
                )}
                <button type="button" className="btn text-xs" onClick={() => setPreviewItem(null)}>
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Create / Edit Modal */}
      {isAdmin && editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingItem ? 'Chỉnh sửa mẫu hóa đơn' : 'Thêm mẫu hóa đơn mới'}
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                {editingItem ? 'Chỉnh sửa mẫu hóa đơn & báo giá' : 'Thêm mẫu hóa đơn & báo giá'}
              </h3>
              <button
                type="button"
                className="btn min-h-8 p-1.5"
                aria-label="Đóng biểu mẫu"
                onClick={() => setEditorOpen(false)}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field">
                  <span>Nhà cung cấp *</span>
                  <select value={formProvider} onChange={e => setFormProvider(e.target.value)} required>
                    {EINVOICE_PROVIDERS.map(p => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Nhóm mẫu</span>
                  <input
                    type="text"
                    value={formGroupName}
                    onChange={e => setFormGroupName(e.target.value)}
                    placeholder="VD: Hóa đơn GTGT, Vé điện tử…"
                  />
                </label>
              </div>

              <label className="field">
                <span>Tiêu đề *</span>
                <input
                  type="text"
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  placeholder="VD: Mẫu 01GTKT0/001 - Doanh nghiệp thương mại"
                  required
                />
              </label>

              <label className="field">
                <span>Mô tả</span>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  placeholder="Ghi chú về bố cục, logo, gói báo giá…"
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none"
                />
              </label>

              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <label className="field">
                  <span>Ảnh mẫu hóa đơn (PNG, JPG, WebP, GIF · tối đa 10MB)</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="border-0 bg-transparent p-0 text-xs file:mr-3 file:rounded file:border-0 file:bg-[#EDF2F7] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#1E3A5F] hover:file:bg-slate-200"
                    onChange={e => {
                      const file = e.target.files?.[0] ?? null;
                      setFormImage(file);
                      if (file) setRemoveImage(false);
                    }}
                  />
                </label>
                {editingItem?.hasImage && !formImage && (
                  <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
                    <span className="truncate">Hiện có: {editingItem.sampleImageName || 'ảnh mẫu'}</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-red-700">
                      <input
                        type="checkbox"
                        checked={removeImage}
                        onChange={e => setRemoveImage(e.target.checked)}
                      />
                      Xóa ảnh hiện tại
                    </label>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <label className="field">
                  <span>Tệp báo giá PDF (tối đa 50MB)</span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="border-0 bg-transparent p-0 text-xs file:mr-3 file:rounded file:border-0 file:bg-[#EDF2F7] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#1E3A5F] hover:file:bg-slate-200"
                    onChange={e => {
                      const file = e.target.files?.[0] ?? null;
                      setFormQuotePdf(file);
                      if (file) setRemoveQuotePdf(false);
                    }}
                  />
                </label>
                {editingItem?.hasQuotePdf && !formQuotePdf && (
                  <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
                    <span className="truncate">Hiện có: {editingItem.quotePdfName || 'bao-gia.pdf'}</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-red-700">
                      <input
                        type="checkbox"
                        checked={removeQuotePdf}
                        onChange={e => setRemoveQuotePdf(e.target.checked)}
                      />
                      Xóa PDF hiện tại
                    </label>
                  </div>
                )}
              </div>

              {formError && (
                <p role="alert" className="error text-xs">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  className="btn"
                  disabled={saveMutation.isPending}
                  onClick={() => setEditorOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="btn primary" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? 'Đang lưu…' : editingItem ? 'Lưu thay đổi' : 'Thêm mẫu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Delete Confirmation Modal */}
      {isAdmin && deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa mẫu hóa đơn"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900">Xác nhận xóa</h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc muốn xóa mẫu <strong>{deleteTarget.title}</strong> ({deleteTarget.provider}) cùng ảnh và PDF báo giá đính kèm?
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn"
                disabled={deleteMutation.isPending}
                onClick={() => setDeleteTarget(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="btn border-red-600 bg-red-600 text-white hover:border-red-700 hover:bg-red-700"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
              >
                {deleteMutation.isPending ? 'Đang xóa…' : 'Xóa mẫu'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
