/**
 * The problem with a required text field, or null if it is fine.
 * @param {unknown} value
 * @param {string} missing the message when it is empty
 * @param {number} maxLength
 */
export function textProblem(value, missing, maxLength) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return missing;
  if (text.length > maxLength) return `Use at most ${maxLength} characters.`;
  return null;
}

/**
 * The problem with an optional text field, which may be missing or empty, or null if it is fine.
 * @param {unknown} value
 * @param {number} maxLength
 */
export function optionalTextProblem(value, maxLength) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return 'Enter text.';
  if (value.trim().length > maxLength) return `Use at most ${maxLength} characters.`;
  return null;
}

/** An optional text field, trimmed, as '' when missing. Check it with `optionalTextProblem` first. @param {unknown} value */
export const optionalText = (value) => (typeof value === 'string' ? value.trim() : '');
