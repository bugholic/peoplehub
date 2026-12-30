import type { ApiRequest } from '@/lib/api';
import { syncEngine } from '@/lib/sync/engine';

/**
 * For actions that are online-only by design (admin setup, uploads, exports): they need the server's answer
 * (new ids, validation, stored files) so they aren't queued. Fails fast with OfflineError while offline, and
 * refreshes the affected cached GETs after a successful write. Self-service writes use `useSync().submit`.
 */
function onlineApi<T>(path: string, init: Omit<ApiRequest, 'token'> & { invalidates?: string[] } = {}): Promise<T> {
  return syncEngine.online<T>(path, init);
}

export function useOnlineApi() {
  return onlineApi;
}
