import { apiFetch, BASE_URL, post, tokenKey } from '@/shared/api/httpClient';

export type Item = {
  id: number; name: string; prefixPath: string; section: string;
  size: number; internal: boolean; createdAt: string; mime: string;
};
export type Banks = Record<string, string>;

export function folderPaths(files: Item[]) {
  const paths = new Set<string>();
  for (const file of files) {
    if (!file.prefixPath) continue;
    const parts = file.prefixPath.split('/');
    parts.forEach((_, i) => paths.add(parts.slice(0, i + 1).join('/')));
  }
  return Array.from(paths).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
}

export function sizeText(bytes: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
  return bytes.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' ' + units[i];
}

export function previewType(file: Item) {
  const formats: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return Object.hasOwn(formats, ext) ? formats[ext] : '';
}

export async function readFile(file: Item, preview: boolean) {
  const res = await fetch(BASE_URL + '/files/' + file.id + '/content', {
    headers: { Authorization: 'Bearer ' + sessionStorage.getItem(tokenKey) }, cache: 'no-store',
  });
  if (!res.ok) throw new Error(res.status === 403 ? 'Bạn không có quyền đọc tệp này.' : 'Không tải được tệp. Hãy làm mới danh sách.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob.slice(0, blob.size, preview ? previewType(file) : 'application/octet-stream'));
  if (preview) return url;
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function putFile(url: string, file: File, signal: AbortSignal, progress: (n: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open('PUT', url);
    xhr.upload.onprogress = e => progress(e.loaded);
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('MinIO từ chối tệp.'));
    xhr.onerror = () => reject(new Error('Không kết nối được kho MinIO.'));
    xhr.onabort = () => reject(new Error('Đã hủy tải lên.'));
    xhr.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(file);
  });
}

export async function upload(file: File, section: string, path: string, internal: boolean,
  signal: AbortSignal, progress: (n: number) => void) {
  if (!file.size || file.size > 5 * 1024 ** 3) throw new Error('Chọn tệp có dữ liệu, tối đa 5 GiB.');
  const folder = file.webkitRelativePath.split('/').slice(0, -1).join('/');
  const prefixPath = [path.trim().replace(/\/+$/, ''), folder].filter(Boolean).join('/');
  const grant = await post<{id: number; uploadUrl: string}>('/files/presign', {
    section, prefixPath, internal, fileName: file.name, size: file.size, mime: file.type || 'application/octet-stream',
  });
  try {
    signal.throwIfAborted();
    await putFile(grant.uploadUrl, file, signal, progress);
    signal.throwIfAborted();
    await post('/files/' + grant.id + '/complete');
  } catch (error) {
    // Cancellation never deletes a file already confirmed by the server.
    await apiFetch('/files/' + grant.id + '?cancel=true', { method: 'DELETE' }).catch(() => {});
    throw error;
  }
}
