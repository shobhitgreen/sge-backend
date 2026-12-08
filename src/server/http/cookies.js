/** Holds a Staff member's admin panel session token. */
export const staffCookie = 'sge_staff';

/**
 * @param {import('express').Request} request
 * @param {string} name
 */
export function readCookie(request, name) {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator !== -1 && part.slice(0, separator).trim() === name) return decodeURIComponent(part.slice(separator + 1).trim());
  }
  return undefined;
}
