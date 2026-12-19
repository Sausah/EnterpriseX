const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || '/api/v1';
const AI_BASE = process.env.NEXT_PUBLIC_AI_BASE_URL || '/ai';

const TOKEN_KEY = 'ex_access_token';
const REFRESH_KEY = 'ex_refresh_token';

let memoryAccessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getAccessToken(): string | null {
  if (memoryAccessToken) return memoryAccessToken;
  if (typeof window !== 'undefined') {
    const stored = window.sessionStorage.getItem(TOKEN_KEY);
    if (stored) {
      memoryAccessToken = stored;
      return stored;
    }
  }
  return null;
}

export function setSessionTokens(accessToken: string | null, refreshToken?: string | null): void {
  memoryAccessToken = accessToken;
  if (typeof window !== 'undefined') {
    if (accessToken) {
      window.sessionStorage.setItem(TOKEN_KEY, accessToken);
    } else {
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
    if (refreshToken !== undefined) {
      if (refreshToken) {
        window.sessionStorage.setItem(REFRESH_KEY, refreshToken);
      } else {
        window.sessionStorage.removeItem(REFRESH_KEY);
      }
    }
  }
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(REFRESH_KEY);
}

/** Single-flight refresh token rotation prevents React Strict Mode parallel race failures. */
export async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const storedRefresh = getStoredRefreshToken();
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(storedRefresh ? { refreshToken: storedRefresh } : {}),
      });
      if (!res.ok) {
        setSessionTokens(null, null);
        return null;
      }
      const data = await res.json();
      if (data.accessToken) {
        setSessionTokens(data.accessToken, data.refreshToken ?? storedRefresh);
        return data.accessToken as string;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

function extractErrorMessage(payload: unknown, fallback: string): { code: string; message: string } {
  if (payload && typeof payload === 'object') {
    const p = payload as Record<string, unknown>;
    if (p.error && typeof p.error === 'object') {
      const e = p.error as Record<string, unknown>;
      return {
        code: String(e.code || 'API_ERROR'),
        message: String(e.message || fallback),
      };
    }
    if (typeof p.detail === 'string') {
      return { code: 'AI_ERROR', message: p.detail };
    }
    if (typeof p.message === 'string') {
      return { code: 'API_ERROR', message: p.message };
    }
  }
  return { code: 'API_ERROR', message: fallback };
}

async function request<T>(
  base: string,
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${base}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOn401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      return request<T>(base, path, options, false);
    }
  }

  let payload: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { message: text };
    }
  }

  if (!res.ok) {
    const err = extractErrorMessage(payload, `Request failed with status ${res.status}`);
    throw new ApiError(res.status, err.code, err.message);
  }

  return payload as T;
}

export const api = {
  get: <T>(path: string) => request<T>(API_BASE, path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown, extraHeaders?: Record<string, string>) =>
    request<T>(API_BASE, path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      headers: extraHeaders,
    }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(API_BASE, path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
};

export const aiApi = {
  baseUrl: AI_BASE,
  get: <T>(path: string) => request<T>(AI_BASE, path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown) =>
    request<T>(AI_BASE, path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
};
