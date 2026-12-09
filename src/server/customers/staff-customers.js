import { and, asc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';
import { customers, customerSessions } from '../db/schema.js';
import { customerFields } from './customers.js';

export const customerPageSize = 50;
const staffCustomerFields = { ...customerFields, createdAt: customers.createdAt, deactivatedAt: customers.deactivatedAt };

/** @param {import('../db/client.js').Database} database */
export function createStaffCustomers({ db }) {
  return {
    /** @param {string} query @param {number} page */
    async list(query, page) {
      // Escape LIKE metacharacters so a name, email address or phone fragment is matched literally.
      const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
      const matching = query ? or(ilike(customers.name, pattern), ilike(customers.email, pattern), ilike(customers.phone, pattern)) : undefined;
      const rows = await db.select(staffCustomerFields).from(customers).where(matching)
        .orderBy(asc(sql`lower(${customers.name})`), asc(customers.id))
        .limit(customerPageSize + 1).offset((page - 1) * customerPageSize);
      return { customers: rows.slice(0, customerPageSize), hasMore: rows.length > customerPageSize };
    },

    /** @param {string} id */
    async find(id) {
      if (!isUuid(id)) return null;
      const [customer] = await db.select(staffCustomerFields).from(customers).where(eq(customers.id, id));
      return customer ?? null;
    },

    /** @param {string} id */
    async deactivate(id) {
      if (!isUuid(id)) return null;
      return db.transaction(async (tx) => {
        // The Customer row lock also serializes this operation with sign-in session issuance.
        const now = new Date();
        const [customer] = await tx.update(customers)
          .set({ deactivatedAt: sql`coalesce(${customers.deactivatedAt}, ${now.toISOString()}::timestamptz)`, updatedAt: now })
          .where(eq(customers.id, id)).returning(staffCustomerFields);
        if (!customer) return null;
        await tx.update(customerSessions).set({ revokedAt: now })
          .where(and(eq(customerSessions.customerId, id), isNull(customerSessions.revokedAt)));
        return customer;
      });
    },

    /** @param {string} id */
    async reactivate(id) {
      if (!isUuid(id)) return null;
      const [customer] = await db.update(customers).set({ deactivatedAt: null, updatedAt: new Date() })
        .where(eq(customers.id, id)).returning(staffCustomerFields);
      return customer ?? null;
    },
  };
}
