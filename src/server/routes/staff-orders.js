import { Router } from 'express';
import { HttpError } from '../http/errors.js';
import { cancellationReason } from '../orders/checkout-input.js';
import { orderPageSize } from '../orders/staff-orders.js';
import { sendDraftInvoice } from '../orders/invoice.js';
import { orderStatuses } from '../orders/status.js';
import { textProblem } from '../validation.js';

const notFound = () => new HttpError(404, 'not-found', 'There is no such Order.');
/** @param {unknown} value @returns {value is import('../orders/status.js').OrderStatus} */
const validStatus = (value) => orderStatuses.some((status) => status === value);
/** @param {unknown} value @returns {value is string} */
const validDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + 'T00:00:00Z'))
  && new Date(value + 'T00:00:00Z').toISOString().startsWith(value);

/** @param {ReturnType<typeof import('../orders/staff-orders.js').createStaffOrders>} orders */
export function staffOrderRoutes(orders) {
  const router = Router();
  router.use((request, response, next) => { response.set('cache-control', 'no-store'); next(); });

  router.get('/', async (request, response) => {
    const { q = '', status, from, to, page: rawPage = '1' } = request.query;
    if (typeof q !== 'string' || q.trim().length > 254 || q.includes('\0')) throw new HttpError(400, 'invalid-input', 'Enter a valid search of up to 254 characters.');
    if (status !== undefined && !validStatus(status)) throw new HttpError(400, 'invalid-input', 'Choose an Order status.');
    if ((from !== undefined && !validDay(from)) || (to !== undefined && !validDay(to))) throw new HttpError(400, 'invalid-input', 'Enter dates as YYYY-MM-DD.');
    if (validDay(from) && validDay(to) && from > to) throw new HttpError(400, 'invalid-input', 'The start date must be on or before the end date.');
    const page = typeof rawPage === 'string' && /^[1-9][0-9]*$/.test(rawPage) ? Number(rawPage) : NaN;
    if (!Number.isSafeInteger(page * orderPageSize)) throw new HttpError(400, 'invalid-input', 'Enter a valid page number.');
    response.json(await orders.list({
      query: q.trim(), status: validStatus(status) ? status : undefined,
      from: validDay(from) ? from : undefined, to: validDay(to) ? to : undefined, page,
    }));
  });

  router.get('/:orderNumber', async (request, response) => {
    const details = await orders.find(request.params.orderNumber);
    if (!details) throw notFound();
    response.json(details);
  });

  router.get('/:orderNumber/invoice', async (request, response) => {
    const details = await orders.find(request.params.orderNumber);
    if (!details) throw notFound();
    await sendDraftInvoice(response, details.order);
  });

  router.put('/:orderNumber/status', async (request, response) => {
    const { status, reason } = request.body ?? {};
    if (!validStatus(status)) throw new HttpError(400, 'invalid-input', 'Choose an Order status.');
    const cancellation = status === 'cancelled' ? cancellationReason(reason) : null;
    if (status === 'cancelled' && !cancellation) throw new HttpError(400, 'invalid-input', 'Enter a cancellation reason.', { reason: 'Enter why the Order was cancelled.' });
    const order = await orders.changeStatus(request.params.orderNumber, status, cancellation, response.locals.staff);
    if (!order) throw notFound();
    response.json({ order });
  });

  router.post('/:orderNumber/notes', async (request, response) => {
    const text = request.body?.text;
    const problem = textProblem(text, 'Enter an internal note.', 2000) ?? (typeof text === 'string' && text.includes('\0') ? 'Remove the invalid character.' : null);
    if (problem) throw new HttpError(400, 'invalid-input', 'Check the note.', { text: problem });
    const note = await orders.addNote(request.params.orderNumber, text.trim(), response.locals.staff);
    if (!note) throw notFound();
    response.status(201).json({ note });
  });
  return router;
}
