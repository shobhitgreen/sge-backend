/**
 * True when PostgreSQL refused a row because a unique index already holds its value.
 * Drizzle wraps the driver's error, so its code can be on the error or on its `cause`.
 * @param {unknown} error
 */
export function isUniqueViolation(error) {
  const failure = /** @type {{ code?: string, cause?: { code?: string } } | undefined} */ (error);
  return (failure?.code ?? failure?.cause?.code) === '23505';
}
