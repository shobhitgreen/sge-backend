import { createHash } from 'node:crypto';
import { and, isNull } from 'drizzle-orm';
import { staffSessions } from '../db/schema.js';

/** @param {string} token */
export const hashToken = (token) => createHash('sha256').update(token).digest('base64url');

/**
 * Ends the matching Staff sessions that are still open.
 * @param {Pick<import('../db/client.js').Database['db'], 'update'>} executor
 * @param {import('drizzle-orm').SQL} which
 */
export const revokeSessions = (executor, which) => executor.update(staffSessions)
  .set({ revokedAt: new Date() })
  .where(and(which, isNull(staffSessions.revokedAt)));
