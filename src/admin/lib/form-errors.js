/**
 * Turns an API error into messages for a form: one per field, or a single form-level message.
 * @param {import('./api.js').ApiError} error
 */
export function formErrors(error) {
  const fields = error.fields ?? {};
  return Object.keys(fields).length ? fields : { form: error.message };
}
