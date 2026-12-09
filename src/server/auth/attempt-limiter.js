/**
 * Counts failures per key in a sliding window. In-memory, so each server process counts on its own
 * and counts reset when the process restarts.
 * @param {{ maxFailures: number, windowMs: number }} options
 */
export function createAttemptLimiter({ maxFailures, windowMs }) {
  /** @type {Map<string, number[]>} */
  const failures = new Map();
  let nextSweep = Date.now() + windowMs;

  /** @param {string} key */
  const recent = (key) => {
    const cutoff = Date.now() - windowMs;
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
      const now = Date.now();
      if (now >= nextSweep) {
        for (const recordedKey of failures.keys()) recent(recordedKey);
        nextSweep = now + windowMs;
      }
      failures.set(key, [...recent(key), now]);
    },
    /** @param {string} key */
    clear(key) {
      failures.delete(key);
    },
  };
}
