export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api';

const WORKSPACE_STORAGE_KEY = 'sl_active_workspace_id';

export function getStoredWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
}

export function setStoredWorkspaceId(id: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(WORKSPACE_STORAGE_KEY, id);
}

export function clearStoredWorkspaceId(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { workspaceId?: string } = {}
): Promise<T> {
  const { workspaceId, headers, body, ...rest } = options;
  const activeWsId = workspaceId ?? getStoredWorkspaceId();

  const resolvedHeaders = new Headers(headers);
  if (activeWsId) {
    resolvedHeaders.set('x-workspace-id', activeWsId);
  }
  if (!(body instanceof FormData) && body && !resolvedHeaders.has('Content-Type')) {
    resolvedHeaders.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: resolvedHeaders,
    body,
    credentials: 'include',
  });

  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } = {};
    try {
      payload = (await res.json()) as typeof payload;
    } catch {
      // non-json error
    }
    throw new ApiClientError(
      res.status,
      payload.error?.code ?? 'REQUEST_FAILED',
      payload.error?.message ?? `Request failed (${res.status})`,
      payload.error?.details
    );
  }

  return (await res.json()) as T;
}

export function buildExportUrl(path: string, params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) sp.set(k, v);
  }
  const activeWsId = getStoredWorkspaceId();
  if (activeWsId) sp.set('workspaceId', activeWsId);
  sp.set('export', 'csv');
  return `${API_BASE_URL}${path}?${sp.toString()}`;
}
