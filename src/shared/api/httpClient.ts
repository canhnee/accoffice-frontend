export const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api';
export const tokenKey = 'accoffice_token';
export const refreshTokenKey = 'accoffice_refresh_token';

export type Profile = { id: number; username: string; fullName: string; role: 'USER' | 'ADMIN' };

let refreshPromise: Promise<string | null> | null = null;

export function getAccessToken(): string | null {
  return localStorage.getItem(tokenKey);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(refreshTokenKey);
}

export function setSessionTokens(accessToken: string, refreshToken?: string | null) {
  localStorage.setItem(tokenKey, accessToken);
  if (refreshToken) {
    localStorage.setItem(refreshTokenKey, refreshToken);
  }
}

export function clearSessionTokens() {
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(refreshTokenKey);
  sessionStorage.removeItem(tokenKey);
}

async function runWithRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request('accoffice_refresh_lock', fn);
  }
  return fn();
}

export async function refreshAccessToken(failedAccessToken?: string | null): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = runWithRefreshLock(async () => {
    const latestAccess = getAccessToken();
    if (failedAccessToken && latestAccess && latestAccess !== failedAccessToken) {
      return latestAccess;
    }

    const refreshToken = getRefreshToken();
    if (!refreshToken) return null;

    try {
      const res = await fetch(BASE_URL + '/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json?.data?.accessToken) {
        return null;
      }
      setSessionTokens(json.data.accessToken, json.data.refreshToken);
      return json.data.accessToken as string;
    } catch {
      return null;
    }
  }).finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const buildHeaders = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (token && path !== '/auth/login' && path !== '/auth/refresh') {
      headers.set('Authorization', 'Bearer ' + token);
    }
    return headers;
  };

  const token = getAccessToken();
  let res = await fetch(BASE_URL + path, { ...init, headers: buildHeaders(token) });

  if (res.status === 401 && path !== '/auth/login' && path !== '/auth/refresh') {
    const nextToken = await refreshAccessToken(token);
    if (nextToken) {
      res = await fetch(BASE_URL + path, { ...init, headers: buildHeaders(nextToken) });
    }
  }

  return res;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const hadToken = !!getAccessToken();
  const res = await authFetch(path, init);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    if (res.status === 401 && (hadToken || getRefreshToken()) && path !== '/auth/login' && path !== '/auth/refresh') {
      endSession('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    }
    throw new Error(json?.message ?? (res.status === 403 ? 'Bạn không có quyền thực hiện thao tác này.' : 'Yêu cầu thất bại (' + res.status + ').'));
  }
  return json.data as T;
}

export function endSession(message = '') {
  clearSessionTokens();
  sessionStorage.setItem('loginMessage', message);
  window.location.replace('/login');
}

export const post = <T = void>(path: string, data?: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(data) });
