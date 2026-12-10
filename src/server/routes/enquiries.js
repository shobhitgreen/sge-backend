import { DrizzleQueryError } from 'drizzle-orm';
import { Router } from 'express';
import { enquiryPageSize } from '../enquiries/enquiries.js';
import { areaPermission } from '../http/admin-guards.js';
import { HttpError } from '../http/errors.js';

/** @type {import('express').ErrorRequestHandler} */
function protectEnquiryText(error, request, response, next) {
  // Drizzle includes bound values in query errors. Enquiries contain contact details and private notes.
  if (!(error instanceof DrizzleQueryError)) return next(error);
  const cause = error.cause;
  const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : null;
  const sqlState = typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? ` (${code})` : '';
  next(new Error(`Enquiries database operation failed${sqlState}.`));
}

/** @param {ReturnType<typeof import('../enquiries/enquiries.js').createEnquiries>} enquiries */
export function publicEnquiryRoutes(enquiries) {
  const router = Router();
  router.post('/', async (request, response) => {
    await enquiries.submit(request.body ?? {});
    response.status(201).json({ message: 'Your Enquiry was received.' });
  });
  router.use(protectEnquiryText);
  return router;
}

/** @param {ReturnType<typeof import('../enquiries/enquiries.js').createEnquiries>} enquiries */
export function staffEnquiryRoutes(enquiries) {
  const router = Router();
  const canView = areaPermission('enquiries', 'view');
  const canEdit = areaPermission('enquiries', 'edit');
  router.use((request, response, next) => {
    response.set('cache-control', 'no-store');
    next();
  });
  router.get('/', canView, async (request, response) => {
    const { page: rawPage = '1' } = request.query;
    const page = typeof rawPage === 'string' && /^[1-9][0-9]*$/.test(rawPage) ? Number(rawPage) : NaN;
    if (!Number.isSafeInteger(page * enquiryPageSize)) throw new HttpError(400, 'invalid-input', 'Enter a valid page number.');
    response.json(await enquiries.list(page));
  });
  router.post('/:id/read', canView, async (request, response) => {
    response.json(await enquiries.open(String(request.params.id)));
  });
  router.post('/:id/handle', canEdit, async (request, response) => {
    response.json({ enquiry: await enquiries.markHandled(String(request.params.id)) });
  });
  router.post('/:id/notes', canEdit, async (request, response) => {
    const note = await enquiries.addNote(String(request.params.id), response.locals.staff, request.body?.text);
    response.status(201).json({ note });
  });
  router.use(protectEnquiryText);
  return router;
}
