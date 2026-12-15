/**
 * Local pages are opened as either name. Treat them as one site so a tab on
 * localhost can call an API that was configured for 127.0.0.1, and the reverse.
 * @param {string[]} origins
 * @returns {string[]}
 */
export function withLoopbackTwins(origins) {
  const all = [];
  for (const origin of origins) {
    if (!origin) continue;
    all.push(origin);
    try {
      const url = new URL(origin);
      if (url.hostname === '127.0.0.1') url.hostname = 'localhost';
      else if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
      else continue;
      all.push(url.origin);
    } catch {
      // Invalid entries are reported when the config loads.
    }
  }
  return [...new Set(all)];
}

/**
 * Lets a browser on an allowed origin call the API with the session cookie.
 * @param {string[]} allowedOrigins
 * @returns {import('express').RequestHandler}
 */
export function browserCors(allowedOrigins) {
  const allowed = new Set(allowedOrigins);
  return (request, response, next) => {
    const origin = request.headers.origin;
    if (typeof origin === 'string' && allowed.has(origin)) {
      response.set('access-control-allow-origin', origin);
      response.set('access-control-allow-credentials', 'true');
      response.set('vary', 'Origin');
      response.set('access-control-allow-methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
      response.set('access-control-allow-headers', 'Content-Type');
    }
    if (request.method === 'OPTIONS') {
      response.status(204).end();
      return;
    }
    next();
  };
}
