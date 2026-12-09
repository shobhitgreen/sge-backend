import { createHash } from 'node:crypto';
import { deliveryAddress } from '../customers/customer-input.js';
import { isUuidString } from '../db/ids.js';
import { HttpError } from '../http/errors.js';
import { optionalText, optionalTextProblem } from '../validation.js';

/** @param {unknown} value @returns {value is string} */
const validVersion = (value) => typeof value === 'string' && value.length === 64 && /^[0-9a-f]+$/.test(value);
const invalidDatabaseText = /[\u0000\uD800-\uDFFF]/u;

/** @typedef {{ requestId: string, cartVersion: string, delivery: { addressId: string, addressVersion: string } | { address: ReturnType<typeof deliveryAddress> } }} CheckoutInput */

/** @param {ReturnType<typeof deliveryAddress>} address */
export function deliveryAddressVersion({ recipientName, line1, line2, city, state, pinCode }) {
  return createHash('sha256').update(JSON.stringify([recipientName, line1, line2, city, state, pinCode])).digest('hex');
}

/** @param {any} input @returns {CheckoutInput} */
export function checkoutInput(input) {
  const { requestId, cartVersion, addressId, addressVersion, address } = input ?? {};
  if (!isUuidString(requestId)) {
    throw new HttpError(400, 'invalid-input', 'Send a valid Checkout request ID.', { requestId: 'Send a UUID for this Checkout.' });
  }
  if (!validVersion(cartVersion)) {
    throw new HttpError(400, 'invalid-input', 'Review the Cart before Checkout.', { cartVersion: 'Use the Cart version from Checkout.' });
  }
  if ((addressId === undefined) === (address === undefined)) {
    throw new HttpError(400, 'invalid-input', 'Choose one delivery address.', { address: 'Choose a saved address or enter a new one.' });
  }
  if (addressId !== undefined) {
    if (!isUuidString(addressId)) throw new HttpError(400, 'invalid-input', 'Choose a saved address.', { addressId: 'Send a saved address ID.' });
    if (!validVersion(addressVersion)) {
      throw new HttpError(400, 'invalid-input', 'Review the saved address before Checkout.', { addressVersion: 'Use the address version from Checkout.' });
    }
    return { requestId: requestId.toLowerCase(), cartVersion, delivery: { addressId: addressId.toLowerCase(), addressVersion } };
  }
  const details = deliveryAddress(address ?? {});
  const badField = Object.entries(details).find(([, text]) => invalidDatabaseText.test(text));
  if (badField) throw new HttpError(400, 'invalid-input', 'Check the delivery address.', { [badField[0]]: 'Remove the invalid character.' });
  return { requestId: requestId.toLowerCase(), cartVersion, delivery: { address: details } };
}

/** @param {unknown} value */
export function cancellationReason(value) {
  const text = optionalText(value);
  const problem = optionalTextProblem(value, 500) ?? (invalidDatabaseText.test(text) ? 'Remove the invalid character.' : null);
  if (problem) throw new HttpError(400, 'invalid-input', 'Check the cancellation reason.', { reason: problem });
  return text || null;
}
