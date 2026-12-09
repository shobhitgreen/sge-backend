import { Router } from 'express';
import { commentStatuses } from '../blog/comment-statuses.js';
import { HttpError } from '../http/errors.js';
import { hasPermission } from '../staff/permissions.js';

/** @param {import('../blog/comments.js').BlogComments} comments */
export function customerBlogCommentRoutes(comments) {
  const router = Router();
  router.get('/:slug/comments', async (request, response) => {
    response.json({ comments: await comments.listOwn(response.locals.customer.id, request.params.slug) });
  });
  router.post('/:slug/comments', async (request, response) => {
    const comment = await comments.create(response.locals.customer.id, request.params.slug, request.body?.text);
    response.status(201).json({ comment, message: 'Your Comment is awaiting approval.' });
  });
  router.delete('/comments/:id', async (request, response) => {
    await comments.removeOwn(response.locals.customer.id, request.params.id);
    response.status(204).end();
  });
  return router;
}

/** @param {import('../blog/comments.js').BlogComments} comments */
export function staffBlogCommentRoutes(comments) {
  const router = Router();
  router.use((request, response, next) => {
    if (!hasPermission(response.locals.staff, 'blog', 'edit')) {
      throw new HttpError(403, 'no-permission', "You don't have Permission to moderate Comments.");
    }
    response.set('cache-control', 'no-store');
    next();
  });
  router.get('/', async (request, response) => {
    const { status = 'pending', page = '1' } = request.query;
    const selected = commentStatuses.find((value) => value === status);
    const number = typeof page === 'string' && /^[1-9]\d{0,6}$/.test(page) ? Number(page) : null;
    if (!selected || !number) throw new HttpError(400, 'invalid-input', 'Choose a Comment status and a valid page.');
    response.json(await comments.listForModeration(selected, number));
  });
  router.put('/:id/status', async (request, response) => {
    const status = request.body?.status;
    if (status !== 'approved' && status !== 'rejected') {
      throw new HttpError(400, 'invalid-input', 'Choose Approved or Rejected.');
    }
    response.json({ comment: await comments.setStatus(request.params.id, status) });
  });
  router.post('/:id/replies', async (request, response) => {
    response.status(201).json({ reply: await comments.reply(request.params.id, request.body?.text) });
  });
  router.delete('/:id', async (request, response) => {
    await comments.removeForModeration(request.params.id);
    response.status(204).end();
  });
  return router;
}
