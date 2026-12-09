/** An error the API reports to the caller as `{ error: { code, message, fields? } }`. */
export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message
   * @param {Record<string, string>} [fields] Field-level messages the admin panel and website show next to each input.
   * @param {object} [details] Structured information for an error, such as the list of changes blocking Checkout.
   */
  constructor(status, code, message, fields, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.details = details;
  }
}

/** @type {import('express').ErrorRequestHandler} */
export function errorHandler(error, request, response, next) {
  if (response.headersSent) return next(error);
  if (error instanceof HttpError) {
    const { status, code, message, fields, details } = error;
    return response.status(status).json({ error: { code, message, ...(fields && { fields }), ...(details && { details }) } });
  }
  if (error?.type === 'entity.parse.failed') {
    return response.status(400).json({ error: { code: 'invalid-json', message: 'The request body could not be read.' } });
  }
  if (error?.type === 'entity.too.large') {
    return response.status(413).json({ error: { code: 'too-large', message: 'The request is too large.' } });
  }
  console.error(error);
  response.status(500).json({ error: { code: 'internal', message: 'Something went wrong. Try again.' } });
}
