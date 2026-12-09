const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checked before querying, because PostgreSQL rejects a malformed uuid with an error instead of finding nothing. @param {string} id */
export const isUuid = (id) => uuidPattern.test(id);

/** @param {unknown} value @returns {value is string} */
export const isUuidString = (value) => typeof value === 'string' && value.length === 36 && isUuid(value);
