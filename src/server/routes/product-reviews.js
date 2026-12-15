import { Router } from 'express';
import { HttpError } from '../http/errors.js';
import { reviewSorts } from '../products/reviews.js';
import { imageOrThrow, readImageUpload } from './images.js';

/** @param {unknown} value @returns {value is 'pending' | 'approved' | 'rejected'} */
const isStatus = (value) => value === 'pending' || value === 'approved' || value === 'rejected';

/** @param {import('express').Request['query']} query */
function reviewListQuery(query) {
  const sort = query.sort === undefined ? 'newest' : query.sort;
  const pageText = query.page === undefined ? '1' : query.page;
  if (typeof sort !== 'string' || !reviewSorts.includes(/** @type {typeof reviewSorts[number]} */ (sort))) {
    throw new HttpError(400, 'invalid-input', 'Check the review list.', { sort: 'Sort by newest, rating, or helpful.' });
  }
  if (typeof pageText !== 'string' || !/^[1-9]\d*$/.test(pageText) || !Number.isSafeInteger(Number(pageText))) {
    throw new HttpError(400, 'invalid-input', 'Check the review list.', { page: 'Enter a page number of 1 or more.' });
  }
  return { sort: /** @type {typeof reviewSorts[number]} */ (sort), page: Number(pageText) };
}

/** A review the customer wrote. Status is included so they can see it is awaiting approval. @param {any} review */
function ownReview(review) {
  return {
    id: review.id,
    productId: review.productId,
    rating: review.rating,
    title: review.title,
    comment: review.comment,
    images: review.images,
    verifiedPurchase: review.verifiedPurchase,
    status: review.status,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

/**
 * Customer review writes. Use after the customer session guard.
 * @param {{ reviews: import('../products/reviews.js').ProductReviews, images: import('../images/images.js').Images }} dependencies
 */
export function customerReviewRoutes({ reviews, images }) {
  const router = Router();

  router.post('/review-images', readImageUpload, async (request, response) => {
    const outcome = await images.upload({
      data: request.file?.buffer,
      alt: request.body?.alt,
      uploadedBy: null,
      uploadedByCustomer: response.locals.customer.id,
    });
    response.status(201).json({ image: imageOrThrow(outcome) });
  });

  router.get('/products/:productId/review', async (request, response) => {
    const review = await reviews.findOwn(response.locals.customer.id, request.params.productId);
    response.json({ review: review && ownReview(review) });
  });

  router.post('/products/:productId/reviews', async (request, response) => {
    const review = await reviews.submit(response.locals.customer.id, request.params.productId, request.body ?? {});
    response.status(201).json({ review: ownReview(review), message: 'Your review is awaiting approval.' });
  });

  router.put('/reviews/:id', async (request, response) => {
    const review = await reviews.edit(response.locals.customer.id, request.params.id, request.body ?? {});
    response.json({ review: ownReview(review), message: 'Your review is awaiting approval.' });
  });

  router.post('/reviews/:id/helpful', async (request, response) => {
    response.json(await reviews.vote(response.locals.customer.id, request.params.id));
  });

  return router;
}

/**
 * Staff moderation. Use after the Products permission guard.
 * @param {{ reviews: import('../products/reviews.js').ProductReviews }} dependencies
 */
export function staffReviewRoutes({ reviews }) {
  const router = Router();

  router.get('/reviews', async (request, response) => {
    const status = request.query.status === undefined ? 'pending' : request.query.status;
    const pageText = request.query.page === undefined ? '1' : request.query.page;
    if (!isStatus(status) || typeof pageText !== 'string' || !/^[1-9]\d*$/.test(pageText) || !Number.isSafeInteger(Number(pageText))) {
      throw new HttpError(400, 'invalid-input', 'Choose a review status and a valid page.');
    }
    response.json(await reviews.listForModeration(status, Number(pageText)));
  });

  router.put('/reviews/:id/status', async (request, response) => {
    const status = request.body?.status;
    if (status !== 'approved' && status !== 'rejected') {
      throw new HttpError(400, 'invalid-input', 'Choose Approved or Rejected.', { status: 'Choose Approved or Rejected.' });
    }
    response.json({ review: await reviews.moderate(request.params.id, status) });
  });

  router.delete('/reviews/:id', async (request, response) => {
    await reviews.remove(request.params.id);
    response.status(204).end();
  });

  return router;
}

export { reviewListQuery };
