import { randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { createAttemptLimiter } from '../auth/attempt-limiter.js';
import { cleanEmail } from '../auth/credentials.js';
import { decoyHash, hashPassword, verifyPassword } from '../auth/passwords.js';
import { hashToken } from '../auth/tokens.js';
import { isUniqueViolation } from '../db/errors.js';
import { customers, customerSessions } from '../db/schema.js';

const daySeconds = 86_400;
const lockoutMinutes = 15;
export const customerFields = { id: customers.id, name: customers.name, email: customers.email, phone: customers.phone };
const credentials = { id: customers.id, passwordHash: customers.passwordHash, deactivatedAt: customers.deactivatedAt };
export const customerRetryMessage = `Too many failed attempts. Wait ${lockoutMinutes} minutes and try again.`;

/** @param {import('../db/client.js').Database} database */
export function createCustomers({ db }) {
  const windowMs = lockoutMinutes * 60_000;
  const loginAttempts = createAttemptLimiter({ maxFailures: 5, windowMs });
  const addressAttempts = createAttemptLimiter({ maxFailures: 20, windowMs });
  const passwordAttempts = createAttemptLimiter({ maxFailures: 5, windowMs });

  /** @param {string} id */
  const active = (id) => and(eq(customers.id, id), isNull(customers.deactivatedAt));

  return {
    /** @param {{ name: string, email: string, phone: string, password: string }} details */
    async signup({ password, ...details }) {
      try {
        const [customer] = await db.insert(customers).values({ ...details, passwordHash: await hashPassword(password) }).returning(customerFields);
        return customer;
      } catch (error) {
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },

    /** @param {{ email: string, password: string, keepLoggedIn: boolean, address: string }} input */
    async logIn({ email, password, keepLoggedIn, address }) {
      const cleanedEmail = cleanEmail(email);
      const key = `${cleanedEmail}|${address}`;
      if (addressAttempts.isBlocked(address) || loginAttempts.isBlocked(key)) return { result: /** @type {const} */ ('limited') };
      const [saved] = await db.select(credentials).from(customers).where(eq(customers.email, cleanedEmail));
      const matches = await verifyPassword(password, saved?.passwordHash ?? decoyHash);
      if (!saved || !matches) {
        loginAttempts.recordFailure(key);
        addressAttempts.recordFailure(address);
        return { result: /** @type {const} */ ('refused') };
      }
      if (saved.deactivatedAt) return { result: /** @type {const} */ ('deactivated') };
      loginAttempts.clear(key);

      const token = randomBytes(32).toString('base64url');
      const maxAgeSeconds = (keepLoggedIn ? 30 : 1) * daySeconds;
      return db.transaction(async (tx) => {
        // Serialize session issuance with password changes and deactivation.
        const [current] = await tx.select({ customer: customerFields, ...credentials }).from(customers)
          .where(eq(customers.id, saved.id)).for('update');
        if (!current || current.passwordHash !== saved.passwordHash) return { result: /** @type {const} */ ('refused') };
        if (current.deactivatedAt) return { result: /** @type {const} */ ('deactivated') };
        await tx.insert(customerSessions).values({
          customerId: current.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + maxAgeSeconds * 1000),
        });
        return { result: /** @type {const} */ ('signed-in'), customer: current.customer, token, maxAgeSeconds };
      });
    },

    /** @param {string | undefined} token */
    async forSession(token) {
      if (!token) return null;
      const [customer] = await db.select(customerFields).from(customerSessions)
        .innerJoin(customers, eq(customers.id, customerSessions.customerId))
        .where(and(
          eq(customerSessions.tokenHash, hashToken(token)),
          isNull(customerSessions.revokedAt),
          gt(customerSessions.expiresAt, new Date()),
          isNull(customers.deactivatedAt),
        ));
      return customer ?? null;
    },

    /** @param {string | undefined} token */
    async logOut(token) {
      if (!token) return;
      await db.update(customerSessions).set({ revokedAt: new Date() })
        .where(and(eq(customerSessions.tokenHash, hashToken(token)), isNull(customerSessions.revokedAt)));
    },

    /** @param {string} id @param {{ name: string, phone: string }} profile */
    async updateProfile(id, profile) {
      const [customer] = await db.update(customers).set({ ...profile, updatedAt: new Date() })
        .where(active(id)).returning(customerFields);
      return customer ?? null;
    },

    /** @param {{ id: string, token: string, currentPassword: string, newPassword: string }} input */
    async changePassword({ id, token, currentPassword, newPassword }) {
      if (passwordAttempts.isBlocked(id)) return 'limited';
      const [saved] = await db.select({ passwordHash: customers.passwordHash }).from(customers).where(active(id));
      if (!saved) return 'signed-out';
      if (!await verifyPassword(currentPassword, saved.passwordHash)) {
        passwordAttempts.recordFailure(id);
        return 'incorrect';
      }
      passwordAttempts.clear(id);
      const passwordHash = await hashPassword(newPassword);
      return db.transaction(async (tx) => {
        const [changed] = await tx.update(customers).set({ passwordHash, updatedAt: new Date() })
          .where(and(active(id), eq(customers.passwordHash, saved.passwordHash))).returning({ id: customers.id });
        if (!changed) return 'changed-elsewhere';
        await tx.update(customerSessions).set({ revokedAt: new Date() }).where(and(
          eq(customerSessions.customerId, id),
          ne(customerSessions.tokenHash, hashToken(token)),
          isNull(customerSessions.revokedAt),
        ));
        return 'changed';
      });
    },
  };
}
