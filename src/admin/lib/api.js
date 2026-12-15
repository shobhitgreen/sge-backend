import { adminCache, adminPolicy, adminQueryKey, invalidateAdminWrite } from './admin-cache.js';

export class ApiError extends Error {
  constructor(status, { code, message, fields } = {}) {
    super(message ?? 'Something went wrong. Try again.');
    this.status = status;
    this.code = code;
    this.fields = fields ?? {};
  }
}

const requestLog = import.meta.env.DEV ? new Map() : null;
if (import.meta.env.DEV) window.addEventListener('admin-route-change', () => requestLog.clear());

function logRequest(path, method, callerHint) {
  const url = new URL('/api' + path, window.location.origin);
  // Query names identify the request without writing search terms or customer details to the console.
  const keys = [...url.searchParams.keys()].sort();
  const endpoint = url.pathname + (keys.length ? '?' + keys.join('&') : '');
  const caller = callerHint ?? (new Error().stack?.split('\n').slice(3)
    .filter((frame) => /\/(?:pages|components|lib)\/|\/App\.jsx/.test(frame) && !frame.includes('/lib/api.js'))
    .slice(0, 2).map((frame) => frame.trim().replaceAll(window.location.origin, '')).join(' ← ') || 'Admin client');
  const key = method + ' ' + endpoint;
  const count = (requestLog.get(key) ?? 0) + 1;
  requestLog.set(key, count);
  console.debug('[admin request]', { route: window.location.pathname, endpoint, method, caller, count });
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown, signal?: AbortSignal, caller?: string }} [options]
 */
export async function request(path, { method = 'GET', body, signal, caller } = {}) {
  if (import.meta.env.DEV) logRequest(path, method, caller);
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      credentials: 'same-origin',
      headers: body === undefined || isForm ? undefined : { 'content-type': 'application/json' },
      body: body === undefined || isForm ? /** @type {FormData | undefined} */ (body) : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, { code: 'offline', message: 'Could not reach the server. Check your connection and try again.' });
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.error);
  return data;
}
export function adminQueryOptions(path, caller, staleTime = adminPolicy(path)) {
  return {
    queryKey: adminQueryKey(path), staleTime,
    queryFn: ({ signal }) => request(path, { signal, caller }),
    refetchOnMount: (query) => query.state.isInvalidated || Date.now() - query.state.dataUpdatedAt >= staleTime,
  };
}

export async function api(path, options = {}) {
  if (!options.method || options.method === 'GET') return adminCache.fetchQuery(adminQueryOptions(path, options.caller));
  const value = await request(path, options);
  if (options.invalidate !== false) void invalidateAdminWrite(path, options.body);
  return value;
}
