/** @param {unknown} value */
export const cleanEmail = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';

/** @param {string} email */
export function emailProblem(email) {
  if (!email) return 'Enter an email address.';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
  return null;
}
