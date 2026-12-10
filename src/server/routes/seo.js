import { Router } from 'express';
import { HttpError } from '../http/errors.js';

/** @typedef {ReturnType<typeof import('../seo/seo.js').createSeo>} Seo */
/** @param {Seo} seo */
export function staffSeoRoutes(seo) {
  const router = Router();
  router.use((request, response, next) => { response.set('cache-control', 'no-store'); next(); });
  router.get('/', async (request, response) => response.json({ pages: await seo.list() }));
  router.put('/:key', async (request, response) => response.json({ page: await seo.save(request.params.key, request.body) }));
  router.post('/:key/publish', async (request, response) => response.json(await seo.publish(request.params.key)));
  return router;
}

/** @param {Seo} seo */
export function publicSeoRoutes(seo) {
  const router = Router();
  router.use((request, response, next) => { response.set('cache-control', 'no-store'); next(); });
  router.get('/sitemap', async (request, response) => response.json({ paths: await seo.sitemap() }));
  router.get('/seo/:key', async (request, response) => response.json({ seo: await seo.fixed(request.params.key) }));
  router.get('/seo/:place/:slug', async (request, response) => {
    const fields = await seo.item(request.params.place, request.params.slug);
    if (!fields) throw new HttpError(404, 'not-found', 'There is no such Published item.');
    response.json({ seo: fields });
  });
  return router;
}
