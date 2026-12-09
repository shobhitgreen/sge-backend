export { cleanEmail, emailProblem } from '../auth/credentials.js';

export const passwordLength = { min: 12, max: 128 };

/** @param {unknown} password */
export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < passwordLength.min) return `Use at least ${passwordLength.min} characters.`;
  if (password.length > passwordLength.max) return `Use at most ${passwordLength.max} characters.`;
  return null;
}
