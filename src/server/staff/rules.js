export const passwordLength = { min: 12, max: 128 };

/** @param {unknown} value */
export function cleanEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** @param {string} email */
export function emailProblem(email) {
  if (!email) return 'Enter an email address.';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
  return null;
}

/** @param {unknown} password */
export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < passwordLength.min) return `Use at least ${passwordLength.min} characters.`;
  if (password.length > passwordLength.max) return `Use at most ${passwordLength.max} characters.`;
  return null;
}
