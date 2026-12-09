import { and, isNull } from 'drizzle-orm';
import { staffSessions } from '../db/schema.js';

export { hashToken } from '../auth/tokens.js';

/**
 * Ends the matching Staff sessions that are still open.
 * @param {Pick<import('../db/client.js').Database['db'], 'update'>} executor
 * @param {import('drizzle-orm').SQL} which
 */
export const revokeSessions = (executor, which) => executor.update(staffSessions)
  .set({ revokedAt: new Date() })
  .where(and(which, isNull(staffSessions.revokedAt)));
