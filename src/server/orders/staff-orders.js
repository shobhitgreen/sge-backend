import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { customers, orderNotes, orders, orderStatusHistory } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { customerOrderFields, orderNumberPattern, toOrder } from './customer-orders.js';
import { recordOrderStatus } from './order-history.js';
import { canStaffCancel, nextOrderStatus } from './status.js';
import { returnStock } from '../products/inventory.js';

export const orderPageSize = 50;
const customer = { id: customers.id, name: customers.name, email: customers.email, phone: customers.phone };
const summary = {
  orderNumber: orders.orderNumber, status: orders.status, totalPaise: orders.totalPaise, placedAt: orders.placedAt, paymentMethod: orders.paymentMethod,
  purchased: sql`${orders.lines}->0->>'productName'`.mapWith(String),
  lineCount: sql`jsonb_array_length(${orders.lines})`.mapWith(Number),
  items: sql`(select coalesce(sum((line->>'quantity')::int), 0) from jsonb_array_elements(${orders.lines}) as line)`.mapWith(Number),
  customer,
};
/** Start of an India calendar day, as an instant. */
const indiaDay = (/** @type {string} */ day) => sql`(${day}::date)::timestamp at time zone 'Asia/Kolkata'`;
const noteFields = { id: orderNotes.id, text: orderNotes.text, staffName: orderNotes.staffName, createdAt: orderNotes.createdAt };
const historyFields = {
  id: orderStatusHistory.id, status: orderStatusHistory.status, actorType: orderStatusHistory.actorType,
  actorId: orderStatusHistory.actorId, actorName: orderStatusHistory.actorName, reason: orderStatusHistory.reason, changedAt: orderStatusHistory.changedAt,
};

/** @typedef {import('./status.js').OrderStatus} OrderStatus */
/** @typedef {{ id: string, name: string }} StaffMember */
/** @param {import('../db/client.js').Database} database */
export function createStaffOrders({ db }) {
  return {
    /** @param {{ query: string, status?: OrderStatus, from?: string, to?: string, page: number }} filter */
    async list({ query, status, from, to, page }) {
      const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
      const matches = query ? or(
        ilike(orders.orderNumber, pattern), ilike(customers.name, pattern), ilike(customers.email, pattern), ilike(customers.phone, pattern),
      ) : undefined;
      const found = await db.select(summary).from(orders).innerJoin(customers, eq(customers.id, orders.customerId))
        .where(and(matches, status ? eq(orders.status, status) : undefined,
          from ? sql`${orders.placedAt} >= ${indiaDay(from)}` : undefined,
          to ? sql`${orders.placedAt} < ${indiaDay(to)} + interval '1 day'` : undefined))
        .orderBy(desc(orders.placedAt), desc(orders.id)).limit(orderPageSize + 1).offset((page - 1) * orderPageSize);
      return { orders: found.slice(0, orderPageSize), hasMore: found.length > orderPageSize };
    },

    /** @param {string} number */
    async find(number) {
      if (!orderNumberPattern.test(number)) return null;
      return db.transaction(async (tx) => {
        const [row] = await tx.select({ id: orders.id, order: customerOrderFields, customer }).from(orders)
          .innerJoin(customers, eq(customers.id, orders.customerId)).where(eq(orders.orderNumber, number));
        if (!row) return null;
        const history = await tx.select(historyFields).from(orderStatusHistory).where(eq(orderStatusHistory.orderId, row.id))
          .orderBy(asc(orderStatusHistory.id));
        const notes = await tx.select(noteFields).from(orderNotes).where(eq(orderNotes.orderId, row.id))
          .orderBy(asc(orderNotes.createdAt), asc(orderNotes.id));
        return { order: { ...toOrder(row.order), customer: row.customer }, history, notes };
      }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    },

    /** @param {string} number @param {OrderStatus} status @param {string | null} reason @param {StaffMember} staff */
    async changeStatus(number, status, reason, staff) {
      if (!orderNumberPattern.test(number)) return null;
      return db.transaction(async (tx) => {
        const [current] = await tx.select({ id: orders.id, status: orders.status, stockDebits: orders.stockDebits }).from(orders)
          .where(eq(orders.orderNumber, number)).for('update');
        if (!current) return null;
        const cancelling = status === 'cancelled';
        if (cancelling ? !canStaffCancel(current.status) : nextOrderStatus[current.status] !== status) {
          throw new HttpError(409, 'invalid-order-transition', 'This status change is not allowed.');
        }
        const now = new Date();
        const [changed] = await tx.update(orders).set({
          status, updatedAt: now, ...(cancelling && { cancellationReason: reason, cancelledAt: now }),
        }).where(eq(orders.id, current.id)).returning(customerOrderFields);
        if (cancelling) await returnStock(tx, current.stockDebits);
        await recordOrderStatus(tx, current.id, status, { type: 'staff', id: staff.id, name: staff.name }, now, reason);
        return toOrder(changed);
      });
    },

    /** @param {string} number @param {string} text @param {StaffMember} staff */
    async addNote(number, text, staff) {
      if (!orderNumberPattern.test(number)) return null;
      const [order] = await db.select({ id: orders.id }).from(orders).where(eq(orders.orderNumber, number));
      if (!order) return null;
      const [note] = await db.insert(orderNotes).values({ orderId: order.id, staffId: staff.id, staffName: staff.name, text })
        .returning(noteFields);
      return note;
    },
  };
}
