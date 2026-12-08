import { randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { isUniqueViolation } from '../db/errors.js';
import { staff, staffSessions } from '../db/schema.js';
import { createAttemptLimiter } from '../auth/attempt-limiter.js';
import { decoyHash, hashPassword, verifyPassword } from '../auth/passwords.js';
import { cleanEmail, emailProblem, passwordProblem } from './credentials.js';
import { hashToken, revokeSessions } from './sessions.js';
import { toStaffMember } from './staff-member.js';

const sessionHours = 12;
export const sessionMaxAgeSeconds = sessionHours * 3600;
export const lockoutMinutes = 15;

/** @typedef {import('./staff-member.js').StaffMember} StaffMember */

export class SetupError extends Error {}

/**
 * Staff member accounts, Super Admin setup, and admin panel sessions.
 * @param {import('../db/client.js').Database} database
 */
export function createStaffAuth({ db }) {
  const windowMs = lockoutMinutes * 60_000;
  // Per email and address, so a stranger cannot lock someone out from elsewhere; per address, so one
  // address cannot spray guesses across many emails.
  const accountAttempts = createAttemptLimiter({ maxFailures: 5, windowMs });
  const addressAttempts = createAttemptLimiter({ maxFailures: 20, windowMs });
  // Per Staff member, so a stolen session cannot be used to guess the current password.
  const passwordChangeAttempts = createAttemptLimiter({ maxFailures: 5, windowMs });

  return {
    /** @param {{ email: unknown, password: unknown }} input */
    async createSuperAdmin(input) {
      const email = cleanEmail(input.email);
      const problem = emailProblem(email) ?? passwordProblem(input.password);
      if (problem) throw new SetupError(problem);
      const existing = await db.select({ id: staff.id }).from(staff).where(eq(staff.isSuperAdmin, true)).limit(1);
      if (existing.length) throw new SetupError('A Super Admin already exists. Use the reset command to change their password.');
      try {
        const [row] = await db.insert(staff).values({
          email,
          name: 'Super Admin',
          passwordHash: await hashPassword(/** @type {string} */ (input.password)),
          isSuperAdmin: true,
        }).returning();
        return toStaffMember(row);
      } catch (error) {
        if (isUniqueViolation(error)) throw new SetupError('A Super Admin, or a Staff member with this email, already exists. Nothing was changed.');
        throw error;
      }
    },

    /**
     * Replaces the Super Admin's password and ends all their sessions; for someone with server access.
     * @param {{ email: unknown, password: unknown }} input
     */
    async resetSuperAdminPassword(input) {
      const email = cleanEmail(input.email);
      const problem = passwordProblem(input.password);
      if (problem) throw new SetupError(problem);
      const passwordHash = await hashPassword(/** @type {string} */ (input.password));
      return db.transaction(async (tx) => {
        const [row] = await tx.update(staff)
          .set({ passwordHash, updatedAt: new Date() })
          .where(and(eq(staff.email, email), eq(staff.isSuperAdmin, true)))
          .returning();
        if (!row) throw new SetupError(`${email || 'That email'} is not the Super Admin. Nothing was changed.`);
        await revokeSessions(tx, eq(staffSessions.staffId, row.id));
        return toStaffMember(row);
      });
    },

    /**
     * @param {{ email: string, password: string, address: string }} attempt
     * @returns {Promise<{ result: 'signed-in', staff: StaffMember, token: string } | { result: 'refused' | 'limited' }>}
     */
    async logIn({ email: rawEmail, password, address }) {
      const email = cleanEmail(rawEmail);
      const accountKey = `${email}|${address}`;
      if (addressAttempts.isBlocked(address) || accountAttempts.isBlocked(accountKey)) return { result: 'limited' };
      const [row] = await db.select().from(staff).where(eq(staff.email, email)).limit(1);
      const matches = await verifyPassword(password, row?.passwordHash ?? decoyHash);
      if (!row || !matches || row.deactivatedAt) {
        accountAttempts.recordFailure(accountKey);
        addressAttempts.recordFailure(address);
        return { result: 'refused' };
      }
      accountAttempts.clear(accountKey);
      const token = randomBytes(32).toString('base64url');
      await db.insert(staffSessions).values({
        staffId: row.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + sessionMaxAgeSeconds * 1000),
      });
      return { result: 'signed-in', staff: toStaffMember(row), token };
    },

    /**
     * @param {string | undefined} token
     * @returns {Promise<StaffMember | null>}
     */
    async staffForSession(token) {
      if (!token) return null;
      const [row] = await db.select({ staff }).from(staffSessions)
        .innerJoin(staff, eq(staff.id, staffSessions.staffId))
        .where(and(
          eq(staffSessions.tokenHash, hashToken(token)),
          isNull(staffSessions.revokedAt),
          gt(staffSessions.expiresAt, new Date()),
          isNull(staff.deactivatedAt),
        ))
        .limit(1);
      return row ? toStaffMember(row.staff) : null;
    },

    /**
     * A Staff member's own password change in Settings. Ends their other sessions and keeps this one.
     * @param {{ staffId: string, token: string, currentPassword: unknown, newPassword: unknown }} change
     * @returns {Promise<{ result: 'changed' | 'limited' } | { result: 'invalid', problems: Record<string, string> }>}
     */
    async changePassword({ staffId, token, currentPassword, newPassword }) {
      if (passwordChangeAttempts.isBlocked(staffId)) return { result: 'limited' };
      const [row] = await db.select({ passwordHash: staff.passwordHash }).from(staff).where(eq(staff.id, staffId)).limit(1);
      const matches = typeof currentPassword === 'string' && await verifyPassword(currentPassword, row?.passwordHash ?? decoyHash);
      if (!row || !matches) {
        passwordChangeAttempts.recordFailure(staffId);
        return { result: 'invalid', problems: { currentPassword: 'Your current password is incorrect.' } };
      }
      passwordChangeAttempts.clear(staffId);
      const problem = passwordProblem(newPassword);
      if (problem) return { result: 'invalid', problems: { newPassword: problem } };
      const passwordHash = await hashPassword(/** @type {string} */ (newPassword));
      await db.transaction(async (tx) => {
        await tx.update(staff).set({ passwordHash, updatedAt: new Date() }).where(eq(staff.id, staffId));
        await revokeSessions(tx, and(eq(staffSessions.staffId, staffId), ne(staffSessions.tokenHash, hashToken(token))));
      });
      return { result: 'changed' };
    },

    /** @param {string | undefined} token */
    async logOut(token) {
      if (token) await revokeSessions(db, eq(staffSessions.tokenHash, hashToken(token)));
    },
  };
}

/** @typedef {ReturnType<typeof createStaffAuth>} StaffAuth */
