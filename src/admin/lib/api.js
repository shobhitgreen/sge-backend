import { adminCache, adminPolicy, adminQueryKey, invalidateAdminWrite } from './admin-cache.js';
import { showToast } from './toast.js';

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

/**
 * Cached admin request with global feedback for successful writes.
 * @param {string} path
 * @param {{ method?: string, body?: unknown, signal?: AbortSignal, invalidate?: boolean,
 *   toast?: false | string | { title: string, description?: string, tone?: 'success' | 'warning' | 'error' } }} [options]
 */
export async function api(path, options = {}) {
  if (!options.method || options.method === 'GET') return adminCache.fetchQuery(adminQueryOptions(path));
  try {
    const value = await request(path, options);
    if (options.invalidate !== false) void invalidateAdminWrite(path, options.body);
    const notice = options.toast === false ? null
      : typeof options.toast === 'string' ? { title: options.toast }
        : options.toast ?? mutationToast(path, options.method);
    if (notice) showToast(notice);
    return value;
  } catch (error) {
    if (options.toast !== false && (!error.status || error.status >= 500)) {
      showToast({ title: 'Action failed', description: error.message, tone: 'error' });
    }
    throw error;
  }
}

function mutationToast(path, method) {
  if (path.startsWith('/admin/auth/') || path.endsWith('/read')) return null;
  if (/\/import\/preview$/.test(path)) return { title: 'Workbook validated', description: 'Review the preview before creating product drafts.' };
  if (/\/import\/[^/]+\/confirm$/.test(path)) return { title: 'Products imported', description: 'The new products were saved as drafts.' };
  if (path.endsWith('/import')) return { title: 'Products imported', description: 'The imported products were saved as drafts.' };
  if (method === 'POST' && path === '/admin/images') return { title: 'Image uploaded', description: 'The image is ready to use across the admin.' };
  if (path.endsWith('/publish')) return { title: 'Published', description: 'The latest saved version is now live.' };
  if (path.endsWith('/unpublish')) return { title: 'Hidden from the website', description: 'The draft remains available in the admin.' };
  if (path.endsWith('/archive')) return { title: 'Archived', description: 'The record is retained but no longer live.' };
  if (path.endsWith('/status')) return { title: 'Status updated' };
  if (path.endsWith('/notes')) return { title: 'Note added' };
  if (path.endsWith('/password')) return { title: 'Password changed' };
  if (path.endsWith('/reactivate')) return { title: 'Customer reactivated' };
  if (path.endsWith('/deactivate')) return { title: 'Customer deactivated' };
  if (method === 'DELETE') return { title: 'Deleted', description: 'The record was removed successfully.' };
  if (method === 'PATCH') return { title: 'Changes saved' };
  if (method === 'PUT') return { title: 'Changes saved' };
  if (method === 'POST') return { title: 'Added successfully' };
  return null;
}
