import { apiFetch, authFetchBlob, endSession, getAccessToken } from '@/shared/api/httpClient';
import { triggerDownload } from '@/engines/pdf/pdfTools';

export type SigningHistoryItem = {
  id: number;
  tool: string;
  filename: string;
  detail: string;
  mime: string;
  size: number;
  hasFile: boolean;
  createdAt: string;
};

export function fetchSigningHistory() {
  return apiFetch<SigningHistoryItem[]>('/signing/history');
}

export async function saveSigningHistory(params: {
  tool: string;
  filename: string;
  detail: string;
  size?: number;
  mime?: string;
}): Promise<SigningHistoryItem> {
  return apiFetch<SigningHistoryItem>('/signing/history', {
    method: 'POST',
    body: JSON.stringify({
      tool: params.tool,
      filename: params.filename,
      detail: params.detail,
      size: params.size ?? 0,
      mime: params.mime ?? 'application/pdf',
    }),
  });
}

export function renameSigningHistory(id: number, filename: string) {
  return apiFetch<SigningHistoryItem>(`/signing/history/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ filename }),
  });
}

export async function downloadSigningHistoryFile(id: number, filename: string) {
  const hadToken = !!getAccessToken();
  const { res, blob } = await authFetchBlob(`/signing/history/${id}/content?filename=${encodeURIComponent(filename)}`);
  if (res.status === 401 && hadToken) {
    endSession('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    throw new Error('Phiên đã hết hạn.');
  }
  if (!res.ok) {
    throw new Error(`Không tải được tệp (${res.status}).`);
  }
  triggerDownload(blob, filename);
}

export function deleteSigningHistoryItem(id: number) {
  return apiFetch<void>(`/signing/history/${id}`, { method: 'DELETE' });
}

export function clearSigningHistory() {
  return apiFetch<void>('/signing/history', { method: 'DELETE' });
}
