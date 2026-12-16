import { adminCache, adminPolicy, adminQueryKey, invalidateAdminWrite } from './admin-cache.js';

export class ApiError extends Error {
  constructor(status, { code, message, fields } = {}) {
    super(message ?? 'Something went wrong. Try again.');
    this.status = status;
    this.code = code;
    this.fields = fields ?? {};
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown, signal?: AbortSignal }} [options]
 */
export async function request(path, { method = 'GET', body, signal } = {}) {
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
export function adminQueryOptions(path, staleTime = adminPolicy(path)) {
  return {
    queryKey: adminQueryKey(path), staleTime,
    queryFn: ({ signal }) => request(path, { signal }),
    refetchOnMount: (query) => query.state.isInvalidated || Date.now() - query.state.dataUpdatedAt >= staleTime,
  };
}

export async function api(path, options = {}) {
  if (!options.method || options.method === 'GET') return adminCache.fetchQuery(adminQueryOptions(path));
  const value = await request(path, options);
  if (options.invalidate !== false) void invalidateAdminWrite(path, options.body);
  return value;
}
