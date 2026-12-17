import { apiFetch, authFetch, authFetchBlob } from '@/shared/api/httpClient';

export const EINVOICE_PROVIDERS = ['VNPT', 'Viettel', 'BKAV', 'MISA', 'Softdreams'] as const;
export type EInvoiceProvider = (typeof EINVOICE_PROVIDERS)[number];

export type InvoiceAlbumItem = {
  id: number;
  provider: string;
  groupName: string | null;
  title: string;
  description: string | null;
  hasImage: boolean;
  sampleImageName: string | null;
  sampleImageMime: string | null;
  imageUrl: string | null;
  hasQuotePdf: boolean;
  quotePdfName: string | null;
  quotePdfSize: number | null;
  quotePdfUrl: string | null;
  updatedBy: number | null;
  updatedAt: string;
  createdAt: string;
};

export type InvoiceAlbumMetadata = {
  provider: string;
  groupName?: string | null;
  title: string;
  description?: string | null;
};

export type InvoiceAlbumUpdateMetadata = InvoiceAlbumMetadata & {
  removeImage?: boolean;
  removeQuotePdf?: boolean;
};

export type InvoiceAlbumFilter = {
  provider?: string;
  groupName?: string;
  q?: string;
};

export async function listAlbumItems(filter: InvoiceAlbumFilter = {}): Promise<InvoiceAlbumItem[]> {
  const params = new URLSearchParams();
  if (filter.provider && filter.provider !== 'ALL') {
    params.set('provider', filter.provider);
  }
  if (filter.groupName && filter.groupName !== 'ALL') {
    params.set('groupName', filter.groupName);
  }
  if (filter.q && filter.q.trim()) {
    params.set('q', filter.q.trim());
  }
  const qs = params.toString();
  return apiFetch<InvoiceAlbumItem[]>(`/einvoice/album${qs ? `?${qs}` : ''}`);
}

function buildAlbumFormData(
  metadata: InvoiceAlbumMetadata | InvoiceAlbumUpdateMetadata,
  files: { image?: File | null; quotePdf?: File | null },
): FormData {
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  if (files.image) {
    form.append('image', files.image);
  }
  if (files.quotePdf) {
    form.append('quotePdf', files.quotePdf);
  }
  return form;
}

export async function createAlbumItem(
  metadata: InvoiceAlbumMetadata,
  files: { image?: File | null; quotePdf?: File | null },
): Promise<InvoiceAlbumItem> {
  return apiFetch<InvoiceAlbumItem>('/einvoice/album', {
    method: 'POST',
    body: buildAlbumFormData(metadata, files),
  });
}

export async function updateAlbumItem(
  id: number,
  metadata: InvoiceAlbumUpdateMetadata,
  files: { image?: File | null; quotePdf?: File | null },
): Promise<InvoiceAlbumItem> {
  return apiFetch<InvoiceAlbumItem>(`/einvoice/album/${id}`, {
    method: 'PUT',
    body: buildAlbumFormData(metadata, files),
  });
}

export async function deleteAlbumItem(id: number): Promise<void> {
  const res = await authFetch(`/einvoice/album/${id}`, { method: 'DELETE' });
  const json = await res.json().catch(() => null);
  if (!res.ok || (json && json.ok === false)) {
    throw new Error(
      json?.message ??
        (res.status === 403 ? 'Bạn không có quyền xóa mục này.' : `Xóa thất bại (${res.status}).`),
    );
  }
}

export async function fetchAlbumImageBlob(id: number): Promise<Blob> {
  const { res, blob } = await authFetchBlob(`/einvoice/album/${id}/image`);
  if (!res.ok) {
    throw new Error(`Không tải được ảnh mẫu (${res.status}).`);
  }
  return blob;
}

function parseFilenameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1]);
    } catch {
      return utfMatch[1];
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(header);
  return plainMatch?.[1] ?? null;
}

export async function downloadAlbumQuotePdf(id: number, fallbackFilename = 'bao-gia.pdf'): Promise<void> {
  const { res, blob } = await authFetchBlob(`/einvoice/album/${id}/quote-pdf`);
  if (!res.ok) {
    throw new Error(`Không tải được tệp báo giá (${res.status}).`);
  }
  const filename = parseFilenameFromHeader(res.headers.get('content-disposition')) || fallbackFilename;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
