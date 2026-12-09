import { Router } from 'express';
import { HttpError } from '../http/errors.js';
import { publishableRoutes } from './publishable.js';

/** @param {ReturnType<typeof import('../blog/posts.js').createBlog>} blog */
export function blogRoutes({ categories, posts }) {
  const router = Router();
  const notFound = () => new HttpError(404, 'not-found', 'There is no such Blog category.');
  router.use((request, response, next) => { response.set('cache-control', 'no-store'); next(); });

  router.get('/categories', async (request, response) => {
    response.json({ categories: await categories.list() });
  });
  router.post('/categories', async (request, response) => {
    response.status(201).json({ category: await categories.create(request.body?.name) });
  });
  router.put('/categories/:id', async (request, response) => {
    const category = await categories.rename(request.params.id, request.body?.name);
    if (!category) throw notFound();
    response.json({ category });
  });
  router.delete('/categories/:id', async (request, response) => {
    if (!await categories.remove(request.params.id)) throw notFound();
    response.status(204).end();
  });

  router.use('/posts', publishableRoutes({
    listFor: (request, response) => ({
      ...posts,
      create: (input) => posts.create({ .../** @type {object} */ (input), author: response.locals.staff.name }),
    }),
    itemName: 'post', listName: 'posts', notFound: 'There is no such Blog Post.',
  }));
  return router;
}
