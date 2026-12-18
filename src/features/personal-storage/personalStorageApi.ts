import { apiFetch, authFetch, authFetchBlob, assertSessionEpoch, getSessionEpoch } from '@/shared/api/httpClient';

export type QuotaBreakdown = {
  docs: number;
  drafts: number;
  generated: number;
  temp: number;
  trash: number;
};

export type QuotaSummary = {
  quotaBytes: number;
  usedBytes: number;
  reservedBytes: number;
  remainingBytes: number;
  breakdown: QuotaBreakdown;
};

export type PersonalFolder = {
  id: number;
  parentId: number | null;
  name: string;
  path: string;
  status: string;
  updatedAt: string;
  deletedAt: string | null;
  purgeAfter: string | null;
};

export type PersonalFile = {
  id: number;
  folderId: number | null;
  folderPath: string;
  name: string;
  mime: string;
  size: number;
  status: 'READY' | 'TEMPORARY' | 'TRASH' | 'UPLOADING' | 'PURGING';
  currentVersion: number;
  sourceModule: string | null;
  metadataJson: unknown;
  expiresAt: string | null;
  deletedAt: string | null;
  purgeAfter: string | null;
  createdAt: string;
};

export type PersonalFilePage = {
  items: PersonalFile[];
  totalElements: number;
  totalPages: number;
};

export type UploadSessionResponse = {
  uploadId: string;
  uploadUrl: string | null;
  fileId: number;
  expiresAt: string;
  alreadyCompleted: boolean;
  completedFile: PersonalFile | null;
};

export type TrashListResponse = {
  totalPages: number;
  totalElements: number;
  folders: PersonalFolder[];
  files: PersonalFile[];
};

export type CleanupPreviewResponse = {
  confirmationToken: string;
  expiresAt: string;
  items: { fileId: number; name: string; version: number; size: number; status: string }[];
  estimatedFreedBytes: number;
};

export type CleanupConfirmResponse = {
  deletedCount: number;
  actualFreedBytes: number;
  failedFileIds: number[];
};

export type PublicationRequest = {
  id: number;
  sourceFileId: number | null;
  sourceVersionId: number | null;
  sourceFileName: string;
  sourceVersionNo: number;
  sourceSize: number;
  targetFileId: number | null;
  targetSection: string;
  targetPrefix: string;
  targetInternal: boolean;
  reason: string;
  decisionReason: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  requestedBy: number;
  reviewedBy: number | null;
  createdAt: string;
  reviewedAt: string | null;
};

export type AdminStorageOverview = {
  defaultQuotaBytes: number;
  totalQuotaBytes: number;
  totalUsedBytes: number;
  totalReservedBytes: number;
  users: {
    userId: number;
    username: string;
    fullName: string;
    active: boolean;
    quotaBytes: number;
    usedBytes: number;
    reservedBytes: number;
    remainingBytes: number;
    fileCount: number;
  }[];
};

export type TransferPreviewResponse = {
  previewToken: string;
  expiresAt: string;
  fromUserId: number;
  toUserId: number;
  items: { fileId: number; version: number; fileName: string; size: number; relativePath: string; hasConflict: boolean }[];
  totalBytes: number;
  receiverQuotaBytes: number;
  receiverUsedBytes: number;
  receiverReservedBytes: number;
  receiverRemainingBytes: number;
  quotaSufficient: boolean;
};

export type TransferItem = {
  id: number;
  transferId: number;
  fileId: number | null;
  sourceVersion: number;
  fileName: string;
  fileSize: number;
  relativePath: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'TRANSFERRED' | 'FAILED';
  errorMessage: string | null;
  updatedAt: string;
};

export type TransferRequest = {
  id: number;
  fromUserId: number;
  toUserId: number;
  initiatedBy: number;
  status: string;
  reason: string;
  createdAt: string;
  completedAt: string | null;
};

export function fetchQuotaSummary() {
  return apiFetch<QuotaSummary>('/me/storage');
}

export function fetchPersonalFolders() {
  return apiFetch<PersonalFolder[]>('/me/folders');
}

export function createPersonalFolder(parentId: number | null, name: string) {
  return apiFetch<PersonalFolder>('/me/folders', {
    method: 'POST',
    body: JSON.stringify({ parentId, name }),
  });
}

export function updatePersonalFolder(id: number, patch: { parentId?: number | null; moveToRoot?: boolean; name?: string }) {
  return apiFetch<PersonalFolder>(`/me/folders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function fetchPersonalFiles(params: {
  folderId?: number | null;
  status?: string;
  sourceModule?: string;
  q?: string;
  page?: number;
  size?: number;
}) {
  const sp = new URLSearchParams();
  if (params.folderId !== undefined && params.folderId !== null) sp.set('folderId', String(params.folderId));
  if (params.status) sp.set('status', params.status);
  if (params.sourceModule) sp.set('sourceModule', params.sourceModule);
  if (params.q) sp.set('q', params.q);
  sp.set('page', String(params.page ?? 0));
  sp.set('size', String(params.size ?? 20));
  return apiFetch<PersonalFilePage>(`/me/files?${sp.toString()}`);
}

function putPresigned(url: string, file: File, signal: AbortSignal, onProgress: (loaded: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open('PUT', url);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('MinIO từ chối tệp.')));
    xhr.onerror = () => reject(new Error('Không kết nối được kho MinIO.'));
    xhr.onabort = () => reject(new Error('Đã hủy tải lên.'));
    xhr.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(file);
  });
}

export async function uploadPersonalFile(params: {
  file: File;
  folderId: number | null;
  retention: 'PERMANENT' | 'TEMPORARY';
  conflictPolicy: 'RENAME' | 'FAIL';
  signal: AbortSignal;
  onProgress: (loaded: number) => void;
}) {
  const { file, folderId, retention, conflictPolicy, signal, onProgress } = params;
  const startEpoch = getSessionEpoch();
  const idempotencyKey = `up-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const session = await apiFetch<UploadSessionResponse>('/me/uploads', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      folderId,
      fileName: file.name,
      mime: file.type || 'application/octet-stream',
      size: file.size,
      retention,
      sourceModule: 'LIB',
      conflictPolicy,
    }),
  });
  assertSessionEpoch(startEpoch);
  if (session.alreadyCompleted && session.completedFile) {
    return session.completedFile;
  }
  try {
    signal.throwIfAborted();
    if (!session.uploadUrl) throw new Error('Không nhận được URL tải lên.');
    await putPresigned(session.uploadUrl, file, signal, onProgress);
    signal.throwIfAborted();
    assertSessionEpoch(startEpoch);
    return await apiFetch<PersonalFile>(`/me/uploads/${session.uploadId}/complete`, { method: 'POST' });
  } catch (err) {
    await apiFetch(`/me/uploads/${session.uploadId}`, { method: 'DELETE' }).catch(() => {});
    throw err;
  }
}

export async function downloadPersonalFile(file: { id: number; name: string }, preview = false) {
  const { res, blob } = await authFetchBlob(`/me/files/${file.id}/content`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Không tải được tệp cá nhân.');
  const url = URL.createObjectURL(blob);
  if (preview) return url;
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return null;
}

export function updatePersonalFile(
  id: number,
  patch: { folderId?: number | null; moveToRoot?: boolean; name?: string; keepPermanent?: boolean }
) {
  return apiFetch<PersonalFile>(`/me/files/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function movePersonalToTrash(payload: { fileIds?: number[]; folderIds?: number[] }) {
  return apiFetch<{ movedFiles: number; movedFolders: number }>('/me/trash', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchPersonalTrash(page: number) {
  return apiFetch<TrashListResponse>(`/me/trash?page=${page}&size=20`);
}

export function restorePersonalTrash(
  id: number,
  type: 'FILE' | 'FOLDER',
  payload?: { targetFolderId?: number | null; toRoot?: boolean; conflictPolicy?: 'RENAME' | 'FAIL' }
) {
  return apiFetch<void>(`/me/trash/${id}/restore?type=${type}`, {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export function purgePersonalTrashFile(id: number) {
  return apiFetch<{ freedBytes: number }>(`/me/trash/${id}`, { method: 'DELETE' });
}

export function previewPersonalCleanup(scope: 'TEMPORARY' | 'TRASH') {
  return apiFetch<CleanupPreviewResponse>('/me/cleanup/preview', {
    method: 'POST',
    body: JSON.stringify({ scope }),
  });
}

export function confirmPersonalCleanup(confirmationToken: string) {
  return apiFetch<CleanupConfirmResponse>('/me/cleanup/confirm', {
    method: 'POST',
    body: JSON.stringify({ confirmationToken }),
  });
}

export async function saveToolResultToPersonal(params: {
  blob: Blob;
  fileName: string;
  folderId: number | null;
  retention: 'PERMANENT' | 'TEMPORARY';
  sourceModule: 'DOC' | 'SIGN' | 'INV';
  conflictPolicy?: 'RENAME' | 'FAIL';
  idempotencyKey: string;
}): Promise<PersonalFile> {
  const startEpoch = getSessionEpoch();
  const form = new FormData();
  form.append('file', params.blob, params.fileName);
  form.append('fileName', params.fileName);
  if (params.folderId !== null) form.append('folderId', String(params.folderId));
  form.append('retention', params.retention);
  form.append('sourceModule', params.sourceModule);
  form.append('conflictPolicy', params.conflictPolicy ?? 'RENAME');
  const res = await authFetch('/me/files/save-result', {
    method: 'POST',
    headers: { 'Idempotency-Key': params.idempotencyKey },
    body: form,
  });
  const json = await res.json().catch(() => null);
  assertSessionEpoch(startEpoch);
  if (!res.ok || !json?.ok) {
    throw new Error(json?.message ?? `Không lưu được tệp (${res.status}).`);
  }
  return json.data as PersonalFile;
}

export function saveDocDraft(payload: { id?: number | null; templateId: number; title: string; folderId?: number | null; payload: unknown }) {
  return apiFetch<PersonalFile>('/me/drafts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loadDocDraft<T = unknown>(id: number) {
  return apiFetch<T>(`/me/drafts/${id}`);
}

export function submitPublication(payload: {
  fileId: number;
  targetSection: 'phanmem' | 'bieumau';
  targetPrefix: string;
  targetInternal: boolean;
  reason: string;
}) {
  return apiFetch<PublicationRequest>('/me/publications', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchMyPublications() {
  return apiFetch<PublicationRequest[]>('/me/publications');
}

export function withdrawPublication(id: number) {
  return apiFetch<PublicationRequest>(`/me/publications/${id}`, { method: 'DELETE' });
}

// Admin APIs
export function fetchAdminStorageOverview() {
  return apiFetch<AdminStorageOverview>('/admin/storage');
}

export function updateAdminDefaultQuota(quotaBytes: number) {
  return apiFetch<{ defaultQuotaBytes: number }>('/admin/storage/default-quota', {
    method: 'PUT',
    body: JSON.stringify({ quotaBytes }),
  });
}

export function updateAdminUserQuota(userId: number, quotaBytes: number) {
  return apiFetch<unknown>(`/admin/storage/${userId}/quota`, {
    method: 'PUT',
    body: JSON.stringify({ quotaBytes }),
  });
}

export function fetchAdminPublications() {
  return apiFetch<PublicationRequest[]>('/admin/storage/publications');
}

export async function downloadAdminPublicationPreview(id: number, filename: string) {
  const { res, blob } = await authFetchBlob(`/admin/storage/publications/${id}/content`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Không xem trước được bản gửi duyệt.');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function decideAdminPublication(id: number, approve: boolean, reason: string) {
  return apiFetch<PublicationRequest>(`/admin/storage/publications/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify({ approve, reason }),
  });
}

export function fetchAdminTransfers() {
  return apiFetch<TransferRequest[]>('/admin/storage/transfers');
}

export function fetchAdminTransferItems(id: number) {
  return apiFetch<TransferItem[]>(`/admin/storage/transfers/${id}/items`);
}

export function previewAdminTransfer(payload: { fromUserId: number; toUserId: number; fileIds?: number[]; reason: string }) {
  return apiFetch<TransferPreviewResponse>('/admin/storage/transfers/preview', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function confirmAdminTransfer(payload: { previewToken?: string; transferId?: number; retryFailedOnly?: boolean; reason?: string }) {
  return apiFetch<{ transferId: number; status: string; items: TransferItem[] }>('/admin/storage/transfers/confirm', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchAdminStorageEvents() {
  return apiFetch<{ id: number; fileId: number | null; actorId: number | null; eventType: string; detailJson: unknown; createdAt: string }[]>('/admin/storage/events');
}
