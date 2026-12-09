import { orderStatusHistory } from '../db/schema.js';

/** @typedef {{ type: 'customer' | 'staff', id: string, name: string }} OrderActor */

/**
 * Record a status change with the same transaction and timestamp as the Order update.
 * @param {Pick<import('../db/client.js').Database['db'], 'insert'>} tx
 * @param {string} orderId @param {import('./status.js').OrderStatus} status
 * @param {OrderActor} actor @param {Date} changedAt @param {string | null} [reason]
 */
export const recordOrderStatus = (tx, orderId, status, actor, changedAt, reason = null) => tx.insert(orderStatusHistory).values({
  orderId, status, actorType: actor.type, actorId: actor.id, actorName: actor.name, changedAt, reason,
});
