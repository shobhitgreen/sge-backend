import { createHash } from 'node:crypto';

/** @param {string} token */
export const hashToken = (token) => createHash('sha256').update(token).digest('base64url');
