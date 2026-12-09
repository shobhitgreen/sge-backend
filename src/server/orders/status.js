export const orderStatuses = /** @type {const} */ (['placed', 'confirmed', 'shipped', 'delivered', 'cancelled']);

/** @typedef {typeof orderStatuses[number]} OrderStatus */
/** @type {Partial<Record<OrderStatus, OrderStatus>>} */
export const nextOrderStatus = { placed: 'confirmed', confirmed: 'shipped', shipped: 'delivered' };

/** @param {OrderStatus} status */
export const canStaffCancel = (status) => Object.hasOwn(nextOrderStatus, status);
