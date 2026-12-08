/**
 * Counts failures per key in a sliding window. In-memory, so each server process counts on its own.
 * @param {{ maxFailures: number, windowMs: number, now?: () => number }} options
 */
export function createAttemptLimiter({ maxFailures, windowMs, now = Date.now }) {
  /** @type {Map<string, number[]>} */
  const failures = new Map();

  /** @param {string} key */
  const recent = (key) => {
    const cutoff = now() - windowMs;
    const kept = (failures.get(key) ?? []).filter((time) => time > cutoff);
    if (kept.length) failures.set(key, kept);
    else failures.delete(key);
    return kept;
  };

  return {
    /** @param {string} key */
    isBlocked: (key) => recent(key).length >= maxFailures,
    /** @param {string} key */
    recordFailure(key) {
      failures.set(key, [...recent(key), now()]);
    },
    /** @param {string} key */
    clear(key) {
      failures.delete(key);
    },
  };
}
