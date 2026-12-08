import { Router } from 'express';
import { isFaqPlace } from '../faqs/faqs.js';
import { HttpError } from '../http/errors.js';
import { publishableRoutes } from './publishable.js';

/** Refuses FAQ places that don't exist, before any route reads `request.params.place`. @type {import('express').RequestHandler} */
export const knownFaqPlace = (request, response, next) => {
  if (!isFaqPlace(request.params.place)) throw new HttpError(404, 'not-found', 'There is no such FAQ place.');
  next();
};

/**
 * FAQs management, one list per place at `/:place`; use after `areaPermission('faqs')`.
 * @param {{ faqs: import('../faqs/faqs.js').Faqs }} dependencies
 */
export function faqRoutes({ faqs }) {
  const router = Router();
  router.use('/:place', knownFaqPlace, publishableRoutes({
    listFor: (request) => faqs.in(/** @type {import('../faqs/faqs.js').FaqPlace} */ (request.params.place)),
    itemName: 'faq',
    listName: 'faqs',
    notFound: 'There is no such FAQ.',
  }));
  return router;
}
