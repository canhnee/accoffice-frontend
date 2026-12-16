export const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api';
export const tokenKey = 'accoffice_token';

export type Profile = { id: number; username: string; fullName: string; role: 'USER' | 'ADMIN' };

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = sessionStorage.getItem(tokenKey);
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (token && path !== '/auth/login') headers.set('Authorization', 'Bearer ' + token);
  const res = await fetch(BASE_URL + path, { ...init, headers });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    if (res.status === 401 && token && token === sessionStorage.getItem(tokenKey) && path !== '/auth/login') {
      endSession('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    }
    throw new Error(json?.message ?? (res.status === 403 ? 'Bạn không có quyền thực hiện thao tác này.' : 'Yêu cầu thất bại (' + res.status + ').'));
  }
  return json.data as T;
}

export function endSession(message = '') {
  sessionStorage.removeItem(tokenKey);
  sessionStorage.setItem('loginMessage', message);
  window.location.replace('/login');
}

export const post = <T = void>(path: string, data?: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(data) });
