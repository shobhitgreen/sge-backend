import { createHash } from 'node:crypto';
import { currentPackPrice } from '../products/prices.js';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { cartItems, cartMerges, customers, products } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { maxCartLines, maxCartQuantity } from './cart-input.js';

/**
 * @typedef {import('../db/client.js').Database['db']} Database
 * @typedef {Parameters<Parameters<Database['transaction']>[0]>[0]} Transaction
 * @typedef {import('./cart-input.js').CartItemKey} CartItemKey
 * @typedef {import('./cart-input.js').CartItemInput} CartItemInput
 * @typedef {typeof cartItems.$inferSelect} CartItem
 * @typedef {Pick<import('../products/products.js').PublicProduct, 'name' | 'kind' | 'packSizes' | 'codAvailable'>} PublishedProduct
 */

const cartProblems = {
  'product-unavailable': 'This Product is no longer published or does not exist.',
  'display-only': 'This Product is Display-only and cannot be ordered.',
  'pack-size-unavailable': 'This Pack size is unavailable.',
  'out-of-stock': 'This Pack size is Out of stock.',
  'quantity-limit': `Use at most ${maxCartQuantity} of each Pack size.`,
  'cart-full': `Use at most ${maxCartLines} different Pack sizes in your Cart.`,
};
const cartOrder = [asc(cartItems.createdAt), asc(cartItems.productId), asc(cartItems.packSizeId)];

/** @typedef {keyof typeof cartProblems} CartProblem */
/** @typedef {CartItemInput & { code: CartProblem, message: string }} RejectedItem */

/** @param {CartItemKey} item */
const lineKey = ({ productId, packSizeId }) => `${productId}:${packSizeId}`;

/** @param {string} customerId @param {CartItemKey} item */
const sameItem = (customerId, { productId, packSizeId }) => and(
  eq(cartItems.customerId, customerId), eq(cartItems.productId, productId), eq(cartItems.packSizeId, packSizeId),
);

/** @param {unknown} published @param {string} packSizeId */
function offerFor(published, packSizeId) {
  const product = /** @type {PublishedProduct | null | undefined} */ (published);
  if (!product) return { status: /** @type {const} */ ('product-unavailable') };
  if (product.kind !== 'orderable') return { status: /** @type {const} */ ('display-only') };
  const matches = product.packSizes.filter(({ id }) => typeof id === 'string' && id.toLowerCase() === packSizeId);
  if (matches.length !== 1) return { status: /** @type {const} */ ('pack-size-unavailable') };
  const [saved] = matches;
  const pack = { ...saved, ...currentPackPrice(saved) };
  return { status: pack.outOfStock ? /** @type {const} */ ('out-of-stock') : /** @type {const} */ ('available'), product, pack };
}

/** @param {CartItemInput[]} items */
function combinedItems(items) {
  /** @type {Map<string, CartItemInput>} */
  const combined = new Map();
  for (const item of items) {
    const key = lineKey(item);
    const quantity = (combined.get(key)?.quantity ?? 0) + item.quantity;
    combined.set(key, { ...item, quantity });
  }
  return [...combined].sort(([left], [right]) => left.localeCompare(right)).map(([, item]) => item);
}

/** @param {Pick<Database, 'select'>} executor @param {string} customerId */
async function readCart(executor, customerId) {
  const rows = await executor.select({ item: cartItems, published: products.published }).from(cartItems)
    .leftJoin(products, eq(products.id, cartItems.productId)).where(eq(cartItems.customerId, customerId))
    .orderBy(...cartOrder);
  const items = rows.map(({ item, published }) => {
    const { productId, packSizeId, productName, packSizeLabel, quantity, unitPricePaise } = item;
    const offer = offerFor(published, packSizeId);
    return {
      productId, packSizeId, productName, packSizeLabel, quantity, unitPricePaise,
      currentUnitPricePaise: offer.pack?.pricePaise ?? null,
      lineTotalPaise: unitPricePaise * quantity,
      availability: offer.status,
    };
  });
  return { items, totalPaise: items.reduce((total, item) => total + item.lineTotalPaise, 0), currency: 'INR', priceLabel: 'Inclusive of GST' };
}

/** @param {Transaction} tx @param {CartItemKey[]} items */
async function lockProducts(tx, items) {
  if (!items.length) return new Map();
  const ids = [...new Set(items.map(({ productId }) => productId))];
  const rows = await tx.select({ id: products.id, published: products.published }).from(products)
    .where(inArray(products.id, ids)).orderBy(asc(products.id)).for('share');
  return new Map(rows.map(({ id, published }) => [id, published]));
}

/**
 * @param {Transaction} tx @param {string} customerId @param {CartItemInput} item @param {unknown} published
 * @param {Map<string, CartItem>} saved @param {'add' | 'set'} change
 * @returns {Promise<CartProblem | null>}
 */
async function writeItem(tx, customerId, item, published, saved, change) {
  const key = lineKey(item);
  const previous = saved.get(key);
  if (change === 'set' && !previous) throw new HttpError(404, 'not-found', 'This Pack size is not in your Cart.');
  const offer = offerFor(published, item.packSizeId);
  if (offer.status !== 'available') return offer.status;
  const quantity = item.quantity + (change === 'add' ? previous?.quantity ?? 0 : 0);
  if (quantity > maxCartQuantity) return 'quantity-limit';
  if (!previous && saved.size >= maxCartLines) return 'cart-full';
  if (previous) {
    await tx.update(cartItems).set({ quantity }).where(sameItem(customerId, item));
    saved.set(key, { ...previous, quantity });
  } else {
    const [created] = await tx.insert(cartItems).values({
      ...item, customerId, quantity, productName: offer.product.name,
      packSizeLabel: offer.pack.label, unitPricePaise: offer.pack.pricePaise,
    }).returning();
    saved.set(key, created);
  }
  return null;
}

/**
 * Serializes Cart changes and Checkout for one active Customer.
 * @template T
 * @param {Database} db @param {string} customerId @param {(tx: Transaction) => Promise<T>} change
 * @returns {Promise<T>}
 */
export function withCartWrite(db, customerId, change) {
  return db.transaction(async (tx) => {
    const [owner] = await tx.select({ id: customers.id }).from(customers)
      .where(and(eq(customers.id, customerId), isNull(customers.deactivatedAt))).for('update');
    if (!owner) throw new HttpError(401, 'not-signed-in', 'Log in to continue.');
    return change(tx);
  });
}

/** @param {(CartItemInput & { unitPricePaise: number, productName: string, packSizeLabel: string })[]} items */
export function cartVersion(items) {
  const reviewed = [...items].sort((left, right) => lineKey(left).localeCompare(lineKey(right)))
    .map(({ productId, packSizeId, quantity, unitPricePaise, productName, packSizeLabel }) => [productId, packSizeId, quantity, unitPricePaise, productName, packSizeLabel]);
  return createHash('sha256').update(JSON.stringify(reviewed)).digest('hex');
}

/** @param {Transaction} tx @param {string} customerId */
export const clearCart = (tx, customerId) => tx.delete(cartItems).where(eq(cartItems.customerId, customerId));

/**
 * Revalidates the locked Cart and builds the snapshots only after every item passes.
 * @param {Transaction} tx @param {string} customerId @param {string} reviewedVersion
 */
export async function cartForCheckout(tx, customerId, reviewedVersion) {
  const items = await tx.select().from(cartItems).where(eq(cartItems.customerId, customerId)).orderBy(...cartOrder);
  if (cartVersion(items) !== reviewedVersion) throw new HttpError(409, 'cart-updated', 'Your Cart changed after you opened Checkout. Review it and try again.');
  if (!items.length) throw new HttpError(409, 'cart-empty', 'Add something to your Cart before Checkout.');
  const catalog = await lockProducts(tx, items);
  const changes = [];
  const lines = [];
  for (const { productId, packSizeId, productName, packSizeLabel, quantity, unitPricePaise } of items) {
    const offer = offerFor(catalog.get(productId), packSizeId);
    const currentUnitPricePaise = offer.pack?.pricePaise ?? null;
    const line = { productId, packSizeId, quantity };
    if (offer.status !== 'available') {
      changes.push({ ...line, productName, packSizeLabel, code: offer.status, message: cartProblems[offer.status], savedUnitPricePaise: unitPricePaise, currentUnitPricePaise });
    } else if (currentUnitPricePaise !== unitPricePaise) {
      changes.push({ ...line, productName, packSizeLabel, code: 'price-changed', message: 'The Pack size price changed.', savedUnitPricePaise: unitPricePaise, currentUnitPricePaise });
    } else if (offer.product.name !== productName || offer.pack.label !== packSizeLabel) {
      changes.push({
        ...line, productName, packSizeLabel, code: 'product-details-changed', message: 'The Product name or Pack size label changed.',
        currentProductName: offer.product.name, currentPackSizeLabel: offer.pack.label,
      });
    } else if (offer.product.codAvailable === false) {
      changes.push({ ...line, productName, packSizeLabel, code: 'cod-unavailable', message: 'Cash on delivery is unavailable for this Product.' });
    } else {
      lines.push({
        ...line, productName: offer.product.name, packSizeLabel: offer.pack.label,
        unitPricePaise, lineTotalPaise: unitPricePaise * quantity,
        ...(offer.pack.gstRateBps != null && { gstRateBps: offer.pack.gstRateBps }),
        ...(offer.pack.hsnCode != null && { hsnCode: offer.pack.hsnCode }),
      });
    }
  }
  if (changes.length) {
    throw new HttpError(409, 'cart-changed', 'Review the changes in your Cart before Checkout.', undefined, { changes });
  }
  return { lines, totalPaise: lines.reduce((total, line) => total + line.lineTotalPaise, 0) };
}

/** @param {import('../db/client.js').Database} database */
export function createCart({ db }) {
  /** @param {Transaction} tx @param {string} customerId */
  async function savedItems(tx, customerId) {
    const saved = await tx.select().from(cartItems).where(eq(cartItems.customerId, customerId));
    return new Map(saved.map((item) => [lineKey(item), item]));
  }

  return {
    /** @param {string} customerId */
    get: (customerId) => readCart(db, customerId),

    /** @param {string} customerId @param {CartItemInput} item @param {'add' | 'set'} mode */
    change: (customerId, item, mode) => withCartWrite(db, customerId, async (tx) => {
      const catalog = await lockProducts(tx, [item]);
      const problem = await writeItem(tx, customerId, item, catalog.get(item.productId), await savedItems(tx, customerId), mode);
      if (problem) throw new HttpError(409, problem, cartProblems[problem]);
      return readCart(tx, customerId);
    }),

    /** @param {string} customerId @param {CartItemKey} item */
    remove: (customerId, item) => withCartWrite(db, customerId, async (tx) => {
      await tx.delete(cartItems).where(sameItem(customerId, item));
      return readCart(tx, customerId);
    }),

    /** @param {string} customerId @param {{ mergeId: string, items: CartItemInput[] }} input */
    merge: (customerId, { mergeId, items }) => {
      const lines = combinedItems(items);
      const itemHash = createHash('sha256').update(JSON.stringify(lines)).digest('hex');
      return withCartWrite(db, customerId, async (tx) => {
        const [receipt] = await tx.select().from(cartMerges)
          .where(and(eq(cartMerges.customerId, customerId), eq(cartMerges.mergeId, mergeId)));
        if (receipt) {
          if (receipt.itemHash !== itemHash) throw new HttpError(409, 'merge-id-reused', 'Use a new merge ID for a different Cart.');
          return { cart: await readCart(tx, customerId), rejected: /** @type {RejectedItem[]} */ (receipt.rejected) };
        }
        const catalog = await lockProducts(tx, lines);
        const saved = await savedItems(tx, customerId);
        const rejected = [];
        for (const item of lines) {
          const problem = await writeItem(tx, customerId, item, catalog.get(item.productId), saved, 'add');
          if (problem) rejected.push({ ...item, code: problem, message: cartProblems[problem] });
        }
        await tx.insert(cartMerges).values({ customerId, mergeId, itemHash, rejected });
        return { cart: await readCart(tx, customerId), rejected };
      });
    },
  };
}
