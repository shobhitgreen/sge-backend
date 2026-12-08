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
 * @param {{ method?: string, body?: unknown }} [options] A `FormData` body is sent as a multipart form; anything else as JSON.
 */
export async function api(path, { method = 'GET', body } = {}) {
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined || isForm ? undefined : { 'content-type': 'application/json' },
      body: body === undefined || isForm ? /** @type {FormData | undefined} */ (body) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { code: 'offline', message: 'Could not reach the server. Check your connection and try again.' });
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.error);
  return data;
}
