/** An error the API reports to the caller as `{ error: { code, message, fields? } }`. */
export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message
   * @param {Record<string, string>} [fields] Field-level messages the admin panel and website show next to each input.
   */
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** @type {import('express').ErrorRequestHandler} */
export function errorHandler(error, request, response, next) {
  if (response.headersSent) return next(error);
  if (error instanceof HttpError) {
    return response.status(error.status).json({ error: { code: error.code, message: error.message, ...(error.fields && { fields: error.fields }) } });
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
