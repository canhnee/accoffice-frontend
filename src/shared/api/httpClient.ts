export const BASE_URL = import.meta.env?.VITE_API_BASE_URL ?? '/api';
export const tokenKey = 'accoffice_token';
export const refreshTokenKey = 'accoffice_refresh_token';
const AUTH_CHANNEL = 'accoffice_auth';
const AUTH_BROADCAST_KEY = 'accoffice_auth_broadcast';

export type Profile = { id: number; username: string; fullName: string; role: 'USER' | 'ADMIN' };

export type SessionBroadcastEvent =
  | {
      type: 'LOGOUT';
      sessionId: string | null;
      userId?: number;
      all?: boolean;
      ts: number;
    }
  | {
      type: 'REFRESHED';
      oldSessionId: string | null;
      accessToken: string;
      refreshToken?: string | null;
      ts: number;
    }
  | {
      type: 'REQUEST_TOKENS';
      sessionId: string | null;
      failedAccessToken?: string | null;
      ts: number;
    };

export class SessionStaleError extends Error {
  constructor() {
    super('Phiên làm việc đã thay đổi.');
    this.name = 'SessionStaleError';
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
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

export function assertSessionEpoch(expectedEpoch: number) {
  if (expectedEpoch !== sessionEpoch) {
    throw new SessionStaleError();
  }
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

export function broadcastRefreshed(payload: {
  oldSessionId: string | null;
  accessToken: string;
  refreshToken?: string | null;
}) {
  const event: SessionBroadcastEvent = {
    type: 'REFRESHED',
    oldSessionId: payload.oldSessionId,
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
    ts: Date.now(),
  };
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(AUTH_CHANNEL);
      ch.postMessage(event);
      ch.close();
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

export function applyRefreshedBroadcast(event: SessionBroadcastEvent): boolean {
  if (event.type !== 'REFRESHED') return false;
  const curSid = getCurrentSessionId();
  if (!event.oldSessionId || !curSid || event.oldSessionId !== curSid) return false;
  if (getAccessToken() === event.accessToken) return false;
  setSessionTokens(event.accessToken, event.refreshToken, false);
  return true;
}

function handleChannelMessage(ev: SessionBroadcastEvent) {
  if (ev.type === 'REFRESHED') {
    applyRefreshedBroadcast(ev);
  } else if (ev.type === 'REQUEST_TOKENS' && ev.sessionId && ev.sessionId === getCurrentSessionId()) {
    const curAccess = getAccessToken();
    const curRefresh = getRefreshToken();
    if (curAccess && curAccess !== ev.failedAccessToken) {
      broadcastRefreshed({
        oldSessionId: ev.sessionId,
        accessToken: curAccess,
        refreshToken: curRefresh,
      });
    }
  }
}

// Keep an early module-level listener in browser tabs so sibling token sync works before AppShell mounts
if (typeof document !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    const globalChannel = new BroadcastChannel(AUTH_CHANNEL);
    globalChannel.onmessage = (msg) => {
      if (msg?.data && typeof msg.data === 'object') {
        handleChannelMessage(msg.data as SessionBroadcastEvent);
      }
    };
  } catch { /* ignore */ }
}

async function requestTokensFromSiblings(sessionId: string | null, failedAccessToken?: string | null): Promise<string | null> {
  if (!sessionId || typeof document === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  return new Promise((resolve) => {
    let settled = false;
    let ch: BroadcastChannel | null = null;
    const finish = (tok: string | null) => {
      if (settled) return;
      settled = true;
      try { ch?.close(); } catch { /* ignore */ }
      resolve(tok);
    };
    try {
      ch = new BroadcastChannel(AUTH_CHANNEL);
      ch.onmessage = (msg) => {
        const ev = msg?.data as SessionBroadcastEvent | undefined;
        if (ev?.type === 'REFRESHED' && ev.oldSessionId === sessionId && ev.accessToken !== failedAccessToken) {
          applyRefreshedBroadcast(ev);
          finish(ev.accessToken);
        }
      };
      ch.postMessage({
        type: 'REQUEST_TOKENS',
        sessionId,
        failedAccessToken: failedAccessToken ?? null,
        ts: Date.now(),
      } satisfies SessionBroadcastEvent);
      setTimeout(() => finish(null), 250);
    } catch {
      finish(null);
    }
  });
}

async function withCrossTabLock<T>(sessionId: string | null, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? (navigator as { locks?: { request: <R>(name: string, cb: () => Promise<R>) => Promise<R> } }).locks : undefined;
  if (sessionId && locks && typeof locks.request === 'function') {
    return locks.request('accoffice_refresh_' + sessionId, fn);
  }
  return fn();
}

export function subscribeSessionEvents(onEvent: (event: SessionBroadcastEvent) => void): () => void {
  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(AUTH_CHANNEL);
      ch.onmessage = (msg) => {
        if (msg?.data && typeof msg.data === 'object') {
          const ev = msg.data as SessionBroadcastEvent;
          handleChannelMessage(ev);
          onEvent(ev);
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
  const currentPromise = withCrossTabLock(expectedSessionId, async () => {
    if (expectedEpoch !== sessionEpoch) return null;
    const latestAccess = getAccessToken();
    if (failedAccessToken && latestAccess && latestAccess !== failedAccessToken) {
      return expectedEpoch === sessionEpoch ? latestAccess : null;
    }

    const siblingToken = await requestTokensFromSiblings(expectedSessionId, failedAccessToken ?? latestAccess);
    if (expectedEpoch !== sessionEpoch) return null;
    if (siblingToken) {
      return siblingToken;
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
      setSessionTokens(json.data.accessToken, json.data.refreshToken, false);
      broadcastRefreshed({
        oldSessionId: expectedSessionId,
        accessToken: json.data.accessToken,
        refreshToken: json.data.refreshToken,
      });
      return json.data.accessToken as string;
    } catch {
      return null;
    }
  }).finally(() => {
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
  assertSessionEpoch(startEpoch);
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
    throw new ApiError(
      json?.message ?? (res.status === 403 ? 'Bạn không có quyền thực hiện thao tác này.' : 'Yêu cầu thất bại (' + res.status + ').'),
      res.status,
      typeof json?.code === 'string' ? json.code : undefined,
    );
  }
  return json.data as T;
}

export async function authFetchBlob(path: string, init: RequestInit = {}): Promise<{ res: Response; blob: Blob }> {
  const startEpoch = sessionEpoch;
  const res = await authFetch(path, init);
  const blob = await res.blob();
  assertSessionEpoch(startEpoch);
  return { res, blob };
}

export async function authFetchArrayBuffer(path: string, init: RequestInit = {}): Promise<{ res: Response; buffer: ArrayBuffer }> {
  const startEpoch = sessionEpoch;
  const res = await authFetch(path, init);
  const buffer = await res.arrayBuffer();
  assertSessionEpoch(startEpoch);
  return { res, buffer };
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
