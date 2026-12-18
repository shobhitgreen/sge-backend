import { Router } from 'express';
import { cartVersion } from '../cart/cart.js';
import { HttpError } from '../http/errors.js';
import { cancellationReason, checkoutInput, deliveryAddressVersion } from '../orders/checkout-input.js';
import { paymentMethod } from '../orders/customer-orders.js';
import { sendDraftInvoice } from '../orders/invoice.js';

const orderNotFound = () => new HttpError(404, 'not-found', 'There is no such Order.');

/**
 * @param {{
 *   orders: ReturnType<typeof import('../orders/customer-orders.js').createCustomerOrders>,
 *   addresses: ReturnType<typeof import('../customers/delivery-addresses.js').createDeliveryAddresses>,
 *   cart: ReturnType<typeof import('../cart/cart.js').createCart>,
 *   notifyOrder: ReturnType<typeof import('../orders/order-notifications.js').createOrderNotifier>,
 * }} dependencies
 */
export function checkoutRoutes({ orders, addresses, cart, notifyOrder }) {
  const router = Router();

  router.get('/', async (request, response) => {
    const { id } = response.locals.customer;
    const [savedCart, savedAddresses] = await Promise.all([cart.get(id), addresses.list(id)]);
    response.json({
      cart: savedCart, cartVersion: cartVersion(savedCart.items), paymentMethod,
      addresses: savedAddresses.map((address) => ({ ...address, version: deliveryAddressVersion(address) })),
    });
  });

  router.post('/', async (request, response) => {
    const customer = response.locals.customer;
    const { order, replayed } = await orders.place(customer, checkoutInput(request.body));
    response.status(replayed ? 200 : 201).json({ order });
    if (!replayed) void notifyOrder(order, customer).catch(() => console.error('Could not prepare notifications for ' + order.orderNumber));
  });
  return router;
}

/** @param {ReturnType<typeof import('../orders/customer-orders.js').createCustomerOrders>} orders */
export function customerOrderRoutes(orders) {
  const router = Router();

  router.get('/', async (request, response) => {
    response.json({ orders: await orders.list(response.locals.customer.id) });
  });

  router.get('/:orderNumber', async (request, response) => {
    const order = await orders.find(response.locals.customer.id, request.params.orderNumber);
    if (!order) throw orderNotFound();
    response.json({ order });
  });

  router.get('/:orderNumber/invoice', async (request, response) => {
    const order = await orders.find(response.locals.customer.id, request.params.orderNumber);
    if (!order) throw orderNotFound();
    await sendDraftInvoice(response, order);
  });

  router.post('/:orderNumber/cancel', async (request, response) => {
    const order = await orders.cancel(response.locals.customer, request.params.orderNumber, cancellationReason(request.body?.reason));
    if (!order) throw orderNotFound();
    response.json({ order });
  });

  return router;
}
