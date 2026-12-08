import { HttpError } from './errors.js';

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Refuses state-changing requests unless the browser says they come from an allowed origin.
 * @param {string[]} allowedOrigins
 * @returns {import('express').RequestHandler}
 */
export function originCheck(allowedOrigins) {
  const allowed = new Set(allowedOrigins);
  return (request, response, next) => {
    if (safeMethods.has(request.method) || allowed.has(request.headers.origin ?? '')) return next();
    next(new HttpError(403, 'bad-origin', 'This request came from a page that is not allowed to make changes.'));
  };
}
