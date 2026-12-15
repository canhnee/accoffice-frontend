const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api';

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  code?: string;
  message?: string;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('accoffice_token');
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  const json = (await res.json().catch(() => null)) as ApiResponse<T> | null;
  if (!res.ok || !json?.ok) {
    if (res.status === 401) {
      localStorage.removeItem('accoffice_token');
    }
    throw new Error(json?.message ?? `HTTP ${res.status}`);
  }
  return json.data as T;
}
