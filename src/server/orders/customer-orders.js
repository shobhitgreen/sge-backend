import { createHash } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { cartForCheckout, clearCart, withCartWrite } from '../cart/cart.js';
import { addressForCheckout } from '../customers/delivery-addresses.js';
import { orders } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { deliveryAddressVersion } from './checkout-input.js';
import { recordOrderStatus } from './order-history.js';
import { debitStock, returnStock } from '../products/inventory.js';

export const paymentMethod = 'cash-on-delivery';
export const orderNumberPattern = /^SGE-[1-9][0-9]{0,18}$/;
export const customerOrderFields = {
  orderNumber: orders.orderNumber, status: orders.status, paymentMethod: orders.paymentMethod,
  lines: orders.lines, deliveryAddress: orders.deliveryAddress, totalPaise: orders.totalPaise,
  cancellationReason: orders.cancellationReason, cancelledAt: orders.cancelledAt, placedAt: orders.placedAt,
};

/** @typedef {import('./checkout-input.js').CheckoutInput} CheckoutInput */
/** @typedef {Pick<typeof orders.$inferSelect, keyof typeof customerOrderFields>} OrderDetails */

/** @param {OrderDetails} order */
export const toOrder = (order) => ({ ...order, currency: 'INR', priceLabel: 'Inclusive of GST' });

/** @param {import('../db/client.js').Database} database */
export function createCustomerOrders({ db }) {
  /** @param {string} customerId @param {string} orderNumber */
  const owned = (customerId, orderNumber) => and(eq(orders.customerId, customerId), eq(orders.orderNumber, orderNumber));

  /** @param {string} customerId @param {string} orderNumber */
  async function find(customerId, orderNumber) {
    if (!orderNumberPattern.test(orderNumber)) return null;
    const [order] = await db.select(customerOrderFields).from(orders).where(owned(customerId, orderNumber));
    return order ? toOrder(order) : null;
  }

  return {
    /** @param {string} customerId */
    async list(customerId) {
      const history = await db.select(customerOrderFields).from(orders).where(eq(orders.customerId, customerId))
        .orderBy(desc(orders.placedAt), desc(orders.id));
      return history.map(toOrder);
    },

    find,

    /** @param {{ id: string, name: string }} customer @param {CheckoutInput} input */
    place({ id: customerId, name }, { requestId, cartVersion, delivery }) {
      const requestHash = createHash('sha256').update(JSON.stringify({ cartVersion, delivery })).digest('hex');
      return withCartWrite(db, customerId, async (tx) => {
        const [existing] = await tx.select({ order: customerOrderFields, requestHash: orders.checkoutRequestHash }).from(orders)
          .where(and(eq(orders.customerId, customerId), eq(orders.checkoutRequestId, requestId)));
        if (existing) {
          if (existing.requestHash !== requestHash) throw new HttpError(409, 'checkout-id-reused', 'Use a new request ID for a different Checkout.');
          return { order: toOrder(existing.order), replayed: true };
        }

        const snapshot = await cartForCheckout(tx, customerId, cartVersion);
        const deliveryAddress = 'addressId' in delivery ? await addressForCheckout(tx, customerId, delivery.addressId) : delivery.address;
        if (!deliveryAddress) throw new HttpError(404, 'address-not-found', 'There is no such saved delivery address.');
        if ('addressVersion' in delivery && deliveryAddressVersion(deliveryAddress) !== delivery.addressVersion) {
          throw new HttpError(409, 'address-changed', 'The saved delivery address changed. Review it and try again.');
        }
        const stockDebits = await debitStock(tx, snapshot.lines);
        const [created] = await tx.insert(orders).values({
          customerId, checkoutRequestId: requestId, checkoutRequestHash: requestHash, deliveryAddress,
          paymentMethod, lines: snapshot.lines, totalPaise: snapshot.totalPaise, stockDebits,
        }).returning({ id: orders.id, ...customerOrderFields });
        const { id, ...order } = created;
        await recordOrderStatus(tx, id, 'placed', { type: 'customer', id: customerId, name }, order.placedAt);
        await clearCart(tx, customerId);
        return { order: toOrder(order), replayed: false };
      });
    },

    /** @param {{ id: string, name: string }} customer @param {string} orderNumber @param {string | null} reason */
    async cancel({ id: customerId, name }, orderNumber, reason) {
      if (!orderNumberPattern.test(orderNumber)) return null;
      return db.transaction(async (tx) => {
        const [current] = await tx.select({ id: orders.id, status: orders.status, stockDebits: orders.stockDebits }).from(orders)
          .where(owned(customerId, orderNumber)).for('update');
        if (!current) return null;
        if (current.status !== 'placed' && current.status !== 'confirmed') {
          throw new HttpError(409, 'order-not-cancellable', 'Only Placed or Confirmed Orders can be cancelled.');
        }
        const now = new Date();
        const [cancelled] = await tx.update(orders).set({ status: 'cancelled', cancellationReason: reason, cancelledAt: now, updatedAt: now })
          .where(eq(orders.id, current.id)).returning(customerOrderFields);
        await returnStock(tx, current.stockDebits);
        await recordOrderStatus(tx, current.id, 'cancelled', { type: 'customer', id: customerId, name }, now, reason);
        return toOrder(cancelled);
      });
    },
  };
}
