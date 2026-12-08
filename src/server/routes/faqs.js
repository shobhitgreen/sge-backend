import { Router } from 'express';
import { HttpError } from '../http/errors.js';
import { publishableRoutes } from './publishable.js';

/**
 * Finds the FAQ list for `request.params.place` and keeps it in `response.locals.faqList`, refusing places that
 * don't exist.
 * @param {import('../faqs/faqs.js').Faqs} faqs
 * @returns {import('express').RequestHandler}
 */
export const faqListForPlace = (faqs) => async (request, response, next) => {
  const list = await faqs.find(String(request.params.place));
  if (!list) throw new HttpError(404, 'not-found', 'There is no such FAQ place.');
  response.locals.faqList = list;
  next();
};

/**
 * FAQs management, one list per place at `/:place`; use after `areaPermission('faqs')`.
 * @param {{ faqs: import('../faqs/faqs.js').Faqs }} dependencies
 */
export function faqRoutes({ faqs }) {
  const router = Router();
  router.get('/places', async (request, response) => {
    response.json({ places: await faqs.listPlaces() });
  });
  router.use('/:place', faqListForPlace(faqs), publishableRoutes({
    listFor: (request, response) => response.locals.faqList,
    itemName: 'faq',
    listName: 'faqs',
    notFound: 'There is no such FAQ.',
  }));
  return router;
}
