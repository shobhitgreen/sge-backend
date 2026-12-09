import { Router } from 'express';
import { HttpError } from '../http/errors.js';

/**
 * Published content for the website. Anyone can read it, so it must never include Drafts.
 * @param {import('../content.js').Content} content
 */
export function publicContentRoutes({ teamMembers, faqs, products, projects, albums }) {
  const router = Router();
  router.use((request, response, next) => {
    response.set('cache-control', 'no-store');
    next();
  });

  /** @param {string} place */
  const publishedFaqsIn = async (place) => (await faqs.find(place))?.listPublished() ?? [];

  router.get('/team-members', async (request, response) => {
    response.json({ teamMembers: await teamMembers.listPublished() });
  });

  router.get('/products', async (request, response) => {
    const published = await products.listPublished();
    response.json({
      products: await Promise.all(published.map(async (product) => ({ ...product, faqs: await publishedFaqsIn(`product:${product.id}`) }))),
    });
  });

  router.get('/projects', async (request, response) => {
    response.json({ projects: await projects.listPublished() });
  });

  router.get('/projects/:slug', async (request, response) => {
    const project = await projects.findPublished(request.params.slug);
    if (!project) throw new HttpError(404, 'not-found', 'There is no such Project.');
    response.json({ project: { ...project, faqs: await publishedFaqsIn(`project:${project.id}`) } });
  });

  router.get('/albums', async (request, response) => {
    const [projectAlbums, customAlbums] = await Promise.all([
      projects.listPublishedAlbums(),
      albums.listPublished(),
    ]);
    response.json({ albums: [...projectAlbums, ...customAlbums] });
  });

  router.get('/faqs/:place', async (request, response) => {
    const list = await faqs.findShown(String(request.params.place));
    if (!list) throw new HttpError(404, 'not-found', 'There is no such FAQ place.');
    response.json({ faqs: await list.listPublished() });
  });

  return router;
}
