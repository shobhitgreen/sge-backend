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
