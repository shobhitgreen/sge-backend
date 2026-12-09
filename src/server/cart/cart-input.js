import { isUuid } from '../db/ids.js';
import { HttpError } from '../http/errors.js';

export const maxCartQuantity = 999;
export const maxCartLines = 100;

/** @param {unknown} value @returns {value is string} */
const isCartId = (value) => typeof value === 'string' && value.length === 36 && isUuid(value);

/**
 * @typedef {{ productId: string, packSizeId: string }} CartItemKey
 * @typedef {CartItemKey & { quantity: number }} CartItemInput
 */

/** @param {any} input @returns {CartItemKey} */
export function cartItemKey(input) {
  const { productId, packSizeId } = input ?? {};
  const fields = {};
  if (!isCartId(productId)) fields.productId = 'Choose a Product.';
  if (!isCartId(packSizeId)) fields.packSizeId = 'Choose a Pack size.';
  if (Object.keys(fields).length) throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', fields);
  return { productId: productId.toLowerCase(), packSizeId: packSizeId.toLowerCase() };
}

/** @param {any} quantity */
export function cartQuantity(quantity) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxCartQuantity) {
    throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', { quantity: `Enter a whole number from 1 to ${maxCartQuantity}.` });
  }
  return /** @type {number} */ (quantity);
}

/** @param {any} input @returns {CartItemInput} */
export const cartItemInput = (input) => ({ ...cartItemKey(input), quantity: cartQuantity(input?.quantity) });

/** @param {any} input */
export function cartMergeInput(input) {
  const { mergeId, items } = input ?? {};
  if (!isCartId(mergeId)) {
    throw new HttpError(400, 'invalid-input', 'Send a valid merge ID.', { mergeId: 'Send a UUID for this merge.' });
  }
  if (!Array.isArray(items)) {
    throw new HttpError(400, 'invalid-input', 'Check the Cart items.', { items: 'Send the Cart items as a list.' });
  }
  return { mergeId: mergeId.toLowerCase(), items: items.map(cartItemInput) };
}
