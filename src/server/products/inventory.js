import { and, eq, inArray, sql } from 'drizzle-orm';
import { productPackInventory } from '../db/schema.js';
import { HttpError } from '../http/errors.js';

/** @typedef {import('../db/client.js').Database['db']} Database */
/** @typedef {Parameters<Parameters<Database['transaction']>[0]>[0]} Transaction */
/** @typedef {{ productId: string, packSizeId: string, quantity: number }} StockDebit */

const table = productPackInventory;
/** @param {{ productId: string, packSizeId: string }} line */
const key = ({ productId, packSizeId }) => productId + ':' + packSizeId;
/** @param {{ productId: string, packSizeId: string }} line */
const at = ({ productId, packSizeId }) => and(eq(table.productId, productId), eq(table.packSizeId, packSizeId));

/** @param {Database | Transaction} db @param {string[]} productIds */
export async function inventoryFor(db, productIds) {
  if (!productIds.length) return new Map();
  const rows = await db.select().from(table).where(inArray(table.productId, productIds));
  return new Map(rows.map((row) => [key(row), row]));
}

/** @param {Transaction} tx @param {StockDebit[]} lines */
export async function debitStock(tx, lines) {
  const debits = [];
  for (const { productId, packSizeId, quantity } of lines.toSorted((a, b) => key(a).localeCompare(key(b)))) {
    const line = { productId, packSizeId, quantity };
    const [stock] = await tx.select().from(table).where(at(line)).for('update');
    if (!stock) continue;
    if (!stock.backorder && quantity > stock.quantity) {
      throw new HttpError(409, 'insufficient-stock', 'A Pack size no longer has enough stock. Review your Cart.', undefined,
        { productId, packSizeId, available: Math.max(0, stock.quantity) });
    }
    await tx.update(table).set({ quantity: sql`${table.quantity} - ${quantity}` }).where(at(line));
    debits.push(line);
  }
  return debits;
}

/**
 * Puts back only stock this order recorded as a debit. An order from before stock tracking,
 * or a line that never had an inventory row, does not create inventory.
 * @param {Transaction} tx
 * @param {unknown} saved
 */
export async function returnStock(tx, saved) {
  if (!Array.isArray(saved)) return;
  const debits = /** @type {StockDebit[]} */ (saved);
  for (const line of debits.toSorted((a, b) => key(a).localeCompare(key(b)))) {
    const [stock] = await tx.select({ productId: table.productId }).from(table).where(at(line)).for('update');
    if (!stock) continue;
    await tx.update(table).set({ quantity: sql`${table.quantity} + ${line.quantity}` }).where(at(line));
  }
}
