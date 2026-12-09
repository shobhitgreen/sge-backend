import { Router } from 'express';
import { customerPageSize } from '../customers/staff-customers.js';
import { HttpError } from '../http/errors.js';

const customerNotFound = () => new HttpError(404, 'not-found', 'There is no such Customer.');

/** @param {{
 *   customers: ReturnType<typeof import('../customers/staff-customers.js').createStaffCustomers>,
 *   addresses: ReturnType<typeof import('../customers/delivery-addresses.js').createDeliveryAddresses>,
 *   orders: Pick<ReturnType<typeof import('../orders/customer-orders.js').createCustomerOrders>, 'list'>,
 * }} dependencies */
export function staffCustomerRoutes({ customers, addresses, orders }) {
  const router = Router();

  router.use((request, response, next) => {
    response.set('cache-control', 'no-store');
    next();
  });

  router.get('/', async (request, response) => {
    const { q = '', page: rawPage = '1' } = request.query;
    if (typeof q !== 'string' || q.trim().length > 254 || q.includes('\0')) {
      throw new HttpError(400, 'invalid-input', 'Enter a search of up to 254 characters.');
    }
    const page = typeof rawPage === 'string' && /^[1-9][0-9]*$/.test(rawPage) ? Number(rawPage) : NaN;
    if (!Number.isSafeInteger(page * customerPageSize)) throw new HttpError(400, 'invalid-input', 'Enter a valid page number.');
    response.json(await customers.list(q.trim(), page));
  });

  router.get('/:id', async (request, response) => {
    const customer = await customers.find(request.params.id);
    if (!customer) throw customerNotFound();
    const [savedAddresses, orderHistory] = await Promise.all([addresses.list(customer.id), orders.list(customer.id)]);
    response.json({ customer, addresses: savedAddresses, orders: orderHistory });
  });

  router.post('/:id/deactivate', async (request, response) => {
    const customer = await customers.deactivate(request.params.id);
    if (!customer) throw customerNotFound();
    response.json({ customer });
  });

  router.post('/:id/reactivate', async (request, response) => {
    const customer = await customers.reactivate(request.params.id);
    if (!customer) throw customerNotFound();
    response.json({ customer });
  });

  return router;
}
