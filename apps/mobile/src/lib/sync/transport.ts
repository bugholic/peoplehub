import { ApiError, request, requestText, type ApiRequest } from '@/lib/api';
import { authClient } from '@/lib/auth-client';

export type ApiCall = <T>(path: string, init?: Omit<ApiRequest, 'cookie'>) => Promise<T>;

/** From SecureStore, so it also works in the background task, where no React tree is mounted. */
async function sessionCookie(): Promise<string | null> {
  try {
    return (await authClient.getCookie()) || null;
  } catch {
    return null; // e.g. the device is locked: the API answers 401, which the sync engine retries later
  }
}

/** The only way the app reaches the API: the sync engine, the punch drain and online-only actions use it. */
export const apiCall: ApiCall = async <T>(path: string, init: Omit<ApiRequest, 'cookie'> = {}) =>
  request<T>(path, { ...init, cookie: await sessionCookie() });

export const apiCallText = async (path: string, init: Omit<ApiRequest, 'cookie'> = {}) =>
  requestText(path, { ...init, cookie: await sessionCookie() });

/**
 * A 4xx means the server understood and refused (already checked in, not enough balance, ...), so retrying
 * can't help. 401 (session), 408, 429 and 409 IDEMPOTENCY_IN_PROGRESS are transient, as are network errors,
 * timeouts and 5xx.
 */
export function isPermanentError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status < 400 || error.status >= 500) return false;
  if (error.status === 401 || error.status === 408 || error.status === 429) return false;
  if (error.status === 409 && error.code === 'IDEMPOTENCY_IN_PROGRESS') return false;
  return true;
}
