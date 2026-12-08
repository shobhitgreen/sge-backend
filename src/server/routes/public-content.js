import { Router } from 'express';
import { knownFaqPlace } from './faqs.js';

/**
 * Published content for the website. Anyone can read it, so it must never include Drafts.
 * @param {{
 *   teamMembers: import('../team/team-members.js').TeamMembers,
 *   faqs: import('../faqs/faqs.js').Faqs,
 *   products: import('../products/products.js').Products,
 * }} dependencies
 */
export function publicContentRoutes({ teamMembers, faqs, products }) {
  const router = Router();
  router.use((request, response, next) => {
    response.set('cache-control', 'no-store');
    next();
  });

  router.get('/team-members', async (request, response) => {
    response.json({ teamMembers: await teamMembers.listPublished() });
  });

  router.get('/products', async (request, response) => {
    response.json({ products: await products.listPublished() });
  });

  router.get('/faqs/:place', knownFaqPlace, async (request, response) => {
    const place = /** @type {import('../faqs/faqs.js').FaqPlace} */ (request.params.place);
    response.json({ faqs: await faqs.in(place).listPublished() });
  });

  return router;
}
