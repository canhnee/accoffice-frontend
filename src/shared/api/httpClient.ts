export const BASE_URL = import.meta.env?.VITE_API_BASE_URL ?? '/api';
export const tokenKey = 'accoffice_token';
export const refreshTokenKey = 'accoffice_refresh_token';
const AUTH_CHANNEL = 'accoffice_auth';
const AUTH_BROADCAST_KEY = 'accoffice_auth_broadcast';

export type Profile = { id: number; username: string; fullName: string; role: 'USER' | 'ADMIN' };

export type SessionBroadcastEvent = {
  type: 'LOGOUT';
  sessionId: string | null;
  userId?: number;
  all?: boolean;
  ts: number;
};

export class SessionStaleError extends Error {
  constructor() {
    super('Phiên làm việc đã thay đổi.');
    this.name = 'SessionStaleError';
  }
}

let sessionEpoch = 0;
let refreshPromise: Promise<string | null> | null = null;
let refreshEpoch = -1;

function getSessionStorage(): Storage | null {
  return typeof globalThis !== 'undefined' && 'sessionStorage' in globalThis
    ? globalThis.sessionStorage
    : null;
}

function getLocalStorage(): Storage | null {
  return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
    ? globalThis.localStorage
    : null;
}

export function extractSessionId(token: string | null): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return token;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = JSON.parse(atob(padded)) as { jti?: string; sub?: string };
    return json.jti ?? (json.sub ? `sub:${json.sub}` : token);
  } catch {
    return token;
  }
}

export function getAccessToken(): string | null {
  return getSessionStorage()?.getItem(tokenKey) ?? null;
}

export function getRefreshToken(): string | null {
  return getSessionStorage()?.getItem(refreshTokenKey) ?? null;
}

export function getCurrentSessionId(): string | null {
  return extractSessionId(getAccessToken());
}

export function getSessionEpoch(): number {
  return sessionEpoch;
}

export function setSessionTokens(accessToken: string, refreshToken?: string | null, isNewLogin = false) {
  const prevSid = getCurrentSessionId();
  const nextSid = extractSessionId(accessToken);
  if (isNewLogin || (prevSid && nextSid && prevSid !== nextSid)) {
    sessionEpoch++;
    refreshPromise = null;
    refreshEpoch = -1;
  }
  const ss = getSessionStorage();
  ss?.setItem(tokenKey, accessToken);
  if (refreshToken) {
    ss?.setItem(refreshTokenKey, refreshToken);
  } else if (isNewLogin) {
    ss?.removeItem(refreshTokenKey);
  }
}

export function clearSessionTokens() {
  sessionEpoch++;
  refreshPromise = null;
  refreshEpoch = -1;
  const ss = getSessionStorage();
  ss?.removeItem(tokenKey);
  ss?.removeItem(refreshTokenKey);
  const ls = getLocalStorage();
  ls?.removeItem(tokenKey);
  ls?.removeItem(refreshTokenKey);
}

export function broadcastLogout(payload: { sessionId: string | null; userId?: number; all?: boolean }) {
  const event: SessionBroadcastEvent = {
    type: 'LOGOUT',
    sessionId: payload.sessionId,
    userId: payload.userId,
    all: !!payload.all,
    ts: Date.now(),
  };
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(AUTH_CHANNEL);
      ch.postMessage(event);
      ch.close();
    }
  } catch { /* ignore */ }
  try {
    const ls = getLocalStorage();
    if (ls) {
      ls.setItem(AUTH_BROADCAST_KEY, JSON.stringify(event));
      ls.removeItem(AUTH_BROADCAST_KEY);
    }
  } catch { /* ignore */ }
}

export function shouldReactToLogoutBroadcast(
  event: SessionBroadcastEvent,
  currentSessionId: string | null,
  currentUserId?: number
): boolean {
  if (event.type !== 'LOGOUT') return false;
  if (event.all && currentUserId !== undefined && event.userId === currentUserId) return true;
  if (event.sessionId && currentSessionId && event.sessionId === currentSessionId) return true;
  return false;
}

export function subscribeSessionEvents(onEvent: (event: SessionBroadcastEvent) => void): () => void {
  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(AUTH_CHANNEL);
      ch.onmessage = (msg) => {
        if (msg?.data && typeof msg.data === 'object') {
          onEvent(msg.data as SessionBroadcastEvent);
        }
      };
    }
  } catch { /* ignore */ }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== AUTH_BROADCAST_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as SessionBroadcastEvent;
      onEvent(parsed);
    } catch { /* ignore */ }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return () => {
    try { ch?.close(); } catch { /* ignore */ }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export async function refreshAccessToken(
  failedAccessToken?: string | null,
  expectedEpoch = sessionEpoch,
  expectedSessionId = getCurrentSessionId()
): Promise<string | null> {
  if (expectedEpoch !== sessionEpoch) return null;
  if (refreshPromise && refreshEpoch === expectedEpoch) {
    return refreshPromise;
  }

  refreshEpoch = expectedEpoch;
  const currentPromise = (async () => {
    if (expectedEpoch !== sessionEpoch) return null;
    const latestAccess = getAccessToken();
    if (failedAccessToken && latestAccess && latestAccess !== failedAccessToken) {
      return expectedEpoch === sessionEpoch ? latestAccess : null;
    }

    const usedRefreshToken = getRefreshToken();
    if (!usedRefreshToken) return null;

    try {
      const res = await fetch(BASE_URL + '/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: usedRefreshToken }),
      });
      const json = await res.json().catch(() => null);
      // Guard against stale refresh responses after logout or user switch.
      if (
        expectedEpoch !== sessionEpoch ||
        getCurrentSessionId() !== expectedSessionId ||
        getRefreshToken() !== usedRefreshToken
      ) {
        return null;
      }
      if (!res.ok || !json?.ok || !json?.data?.accessToken) {
        return null;
      }
      setSessionTokens(json.data.accessToken, json.data.refreshToken);
      return json.data.accessToken as string;
    } catch {
      return null;
    }
  })().finally(() => {
    if (refreshPromise === currentPromise) {
      refreshPromise = null;
      refreshEpoch = -1;
    }
  });

  refreshPromise = currentPromise;
  return currentPromise;
}

export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const startEpoch = sessionEpoch;
  const startSessionId = getCurrentSessionId();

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

  if (startEpoch !== sessionEpoch) {
    throw new SessionStaleError();
  }

  if (res.status === 401 && path !== '/auth/login' && path !== '/auth/refresh') {
    const nextToken = await refreshAccessToken(token, startEpoch, startSessionId);
    if (startEpoch !== sessionEpoch) {
      throw new SessionStaleError();
    }
    if (nextToken) {
      res = await fetch(BASE_URL + path, { ...init, headers: buildHeaders(nextToken) });
      if (startEpoch !== sessionEpoch) {
        throw new SessionStaleError();
      }
    }
  }

  return res;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const startEpoch = sessionEpoch;
  const hadToken = !!getAccessToken();
  const res = await authFetch(path, init);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    if (
      res.status === 401 &&
      startEpoch === sessionEpoch &&
      (hadToken || getRefreshToken()) &&
      path !== '/auth/login' &&
      path !== '/auth/refresh'
    ) {
      endSession('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    }
    throw new Error(json?.message ?? (res.status === 403 ? 'Bạn không có quyền thực hiện thao tác này.' : 'Yêu cầu thất bại (' + res.status + ').'));
  }
  return json.data as T;
}

export function endSession(message = '') {
  clearSessionTokens();
  const ss = getSessionStorage();
  ss?.setItem('loginMessage', message);
  if (typeof window !== 'undefined' && window.location) {
    window.location.replace('/login');
  }
}

export const post = <T = void>(path: string, data?: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(data) });
