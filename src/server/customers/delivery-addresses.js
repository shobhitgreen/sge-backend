import { and, asc, eq } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';
import { deliveryAddresses } from '../db/schema.js';

const addresses = deliveryAddresses;
const publicAddress = {
  id: addresses.id,
  recipientName: addresses.recipientName,
  line1: addresses.line1,
  line2: addresses.line2,
  city: addresses.city,
  state: addresses.state,
  pinCode: addresses.pinCode,
};

/** @param {string} customerId @param {string} id */
const owned = (customerId, id) => and(eq(addresses.id, id), eq(addresses.customerId, customerId));

/**
 * Reads and locks the Customer's saved address until the Order snapshot has been written.
 * @param {Pick<import('../db/client.js').Database['db'], 'select'>} tx @param {string} customerId @param {string} id
 */
export async function addressForCheckout(tx, customerId, id) {
  const [saved] = await tx.select(publicAddress).from(addresses).where(owned(customerId, id)).for('share');
  if (!saved) return null;
  const { id: _id, ...address } = saved;
  return address;
}

/** @typedef {ReturnType<typeof import('./customer-input.js').deliveryAddress>} AddressInput */

/** @param {import('../db/client.js').Database} database */
export function createDeliveryAddresses({ db }) {
  return {
    /** @param {string} customerId */
    list: (customerId) => db.select(publicAddress).from(addresses).where(eq(addresses.customerId, customerId))
      .orderBy(asc(addresses.createdAt), asc(addresses.id)),

    /** @param {string} customerId @param {AddressInput} details */
    async create(customerId, details) {
      const [address] = await db.insert(addresses).values({ ...details, customerId }).returning(publicAddress);
      return address;
    },

    /** @param {string} customerId @param {string} id @param {AddressInput} details */
    async update(customerId, id, details) {
      if (!isUuid(id)) return null;
      const [address] = await db.update(addresses).set(details).where(owned(customerId, id)).returning(publicAddress);
      return address ?? null;
    },

    /** @param {string} customerId @param {string} id */
    async remove(customerId, id) {
      if (!isUuid(id)) return false;
      const removed = await db.delete(addresses).where(owned(customerId, id)).returning({ id: addresses.id });
      return removed.length > 0;
    },
  };
}
