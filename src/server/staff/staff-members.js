import { and, asc, desc, eq } from 'drizzle-orm';
import { isUniqueViolation } from '../db/errors.js';
import { staff, staffSessions } from '../db/schema.js';
import { hashPassword } from '../auth/passwords.js';
import { cleanEmail, emailProblem, passwordProblem } from './credentials.js';
import { areas } from './permissions.js';
import { revokeSessions } from './sessions.js';
import { toStaffMember } from './staff-member.js';

/** @typedef {import('./staff-member.js').StaffMember} StaffMember */
/** @typedef {{ result: 'done', staff: StaffMember } | { result: 'invalid', problems: Record<string, string> } | { result: 'not-found' | 'super-admin' }} Outcome */

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const levels = new Set(['view', 'edit']);

/** @param {unknown} input */
function permissionsProblem(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 'Send Permissions as an object of area to "view" or "edit".';
  for (const [area, level] of Object.entries(input)) {
    if (!areas.includes(/** @type {any} */ (area))) return `"${area}" is not an area.`;
    if (!levels.has(level)) return `Choose "view" or "edit" for ${area}.`;
  }
  return null;
}

/**
 * The Super Admin's management of Staff members. Callers check that the Super Admin is asking.
 * The Super Admin's own account cannot be changed here.
 * @param {import('../db/client.js').Database} database
 */
export function createStaffMembers({ db }) {
  /**
   * Changes any Staff member except the Super Admin.
   * @param {string} id
   * @param {Partial<typeof staff.$inferInsert>} values
   * @param {{ endSessions?: boolean }} [options]
   * @returns {Promise<Outcome>}
   */
  async function updateStaffMember(id, values, { endSessions = false } = {}) {
    if (!uuidPattern.test(id)) return { result: 'not-found' };
    const [row] = await db.select({ isSuperAdmin: staff.isSuperAdmin }).from(staff).where(eq(staff.id, id)).limit(1);
    if (!row) return { result: 'not-found' };
    if (row.isSuperAdmin) return { result: 'super-admin' };
    return db.transaction(async (tx) => {
      const [updated] = await tx.update(staff)
        .set({ ...values, updatedAt: new Date() })
        .where(and(eq(staff.id, id), eq(staff.isSuperAdmin, false)))
        .returning();
      if (!updated) return /** @type {Outcome} */ ({ result: 'not-found' });
      if (endSessions) await revokeSessions(tx, eq(staffSessions.staffId, id));
      return /** @type {Outcome} */ ({ result: 'done', staff: toStaffMember(updated) });
    });
  }

  return {
    /** Everyone with an admin panel account, the Super Admin first, then in the order they were added. */
    async list() {
      const rows = await db.select().from(staff).orderBy(desc(staff.isSuperAdmin), asc(staff.createdAt));
      return rows.map(toStaffMember);
    },

    /**
     * @param {{ name: unknown, email: unknown, password: unknown }} input
     * @returns {Promise<Outcome>}
     */
    async create(input) {
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      const email = cleanEmail(input.email);
      const problems = {};
      if (!name) problems.name = 'Enter a name.';
      else if (name.length > 100) problems.name = 'Use at most 100 characters.';
      const badEmail = emailProblem(email);
      if (badEmail) problems.email = badEmail;
      const badPassword = passwordProblem(input.password);
      if (badPassword) problems.password = badPassword;
      if (Object.keys(problems).length) return { result: 'invalid', problems };
      try {
        const [row] = await db.insert(staff).values({
          name,
          email,
          passwordHash: await hashPassword(/** @type {string} */ (input.password)),
        }).returning();
        return { result: 'done', staff: toStaffMember(row) };
      } catch (error) {
        if (isUniqueViolation(error)) return { result: 'invalid', problems: { email: 'A Staff member with this email already exists.' } };
        throw error;
      }
    },

    /**
     * Replaces all of a Staff member's Permissions; areas left out get no Permission.
     * @param {string} id
     * @param {unknown} permissions
     */
    async setPermissions(id, permissions) {
      const problem = permissionsProblem(permissions);
      if (problem) return /** @type {Outcome} */ ({ result: 'invalid', problems: { permissions: problem } });
      return updateStaffMember(id, { permissions });
    },

    /** Blocks login and ends every session at once; Permissions are kept for a later reactivation. @param {string} id */
    deactivate: (id) => updateStaffMember(id, { deactivatedAt: new Date() }, { endSessions: true }),

    /** @param {string} id */
    reactivate: (id) => updateStaffMember(id, { deactivatedAt: null }),

    /**
     * Sets a new password chosen by the Super Admin and ends the Staff member's sessions.
     * @param {string} id
     * @param {unknown} password
     */
    async resetPassword(id, password) {
      const problem = passwordProblem(password);
      if (problem) return /** @type {Outcome} */ ({ result: 'invalid', problems: { password: problem } });
      return updateStaffMember(id, { passwordHash: await hashPassword(/** @type {string} */ (password)) }, { endSessions: true });
    },
  };
}

/** @typedef {ReturnType<typeof createStaffMembers>} StaffMembers */
