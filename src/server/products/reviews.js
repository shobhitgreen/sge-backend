import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';
import { images, orders, productReviewVotes, productReviews, products } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { textProblem } from '../validation.js';

export const maxReviewTitleLength = 120;
export const maxReviewCommentLength = 2000;
export const maxReviewImages = 4;
export const reviewPageSize = 10;
export const reviewSorts = /** @type {const} */ (['newest', 'rating', 'helpful']);

/** @typedef {typeof reviewSorts[number]} ReviewSort */
/** @typedef {{ average: number | null, count: number }} RatingCard */
/** @typedef {{ average: number | null, count: number, distribution: Record<1 | 2 | 3 | 4 | 5, number> }} ReviewSummary */

const helpfulCount = sql`(select count(*)::int from product_review_votes where review_id = ${productReviews.id})`;

/** No approved reviews. `average` is null so nothing is shown as a rating. @returns {ReviewSummary} */
export function emptyReviewSummary() {
  return { average: null, count: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
}

/**
 * Approved rating for each product, in one query.
 * @param {import('../db/client.js').Database['db']} db
 * @param {string[]} productIds
 * @returns {Promise<Map<string, RatingCard>>}
 */
export async function approvedRatingMap(db, productIds) {
  const ids = [...new Set(productIds)].filter(isUuid);
  if (!ids.length) return new Map();
  const rows = await db.select({
    productId: productReviews.productId,
    count: sql`count(*)::int`,
    total: sql`coalesce(sum(${productReviews.rating}), 0)::int`,
  }).from(productReviews)
    .where(and(eq(productReviews.status, 'approved'), inArray(productReviews.productId, ids)))
    .groupBy(productReviews.productId);
  return new Map(rows.map((row) => {
    const count = Number(row.count);
    const total = Number(row.total);
    return [row.productId, { average: count ? Math.round((total / count) * 10) / 10 : null, count }];
  }));
}

/**
 * @param {{ database: import('../db/client.js').Database, images: import('../images/images.js').Images }} dependencies
 */
export function createProductReviews({ database: { db }, images: imageLibrary }) {
  /** @param {string} productId */
  async function publishedId(productId) {
    if (!isUuid(productId)) return null;
    const [row] = await db.select({ id: products.id, published: products.published, archivedAt: products.archivedAt })
      .from(products).where(eq(products.id, productId));
    return row?.published && !row.archivedAt ? row.id : null;
  }

  /** @param {string} customerId @param {string} productId */
  async function hasDelivered(customerId, productId) {
    const [row] = await db.select({ id: orders.id }).from(orders).where(and(
      eq(orders.customerId, customerId),
      eq(orders.status, 'delivered'),
      sql`exists (select 1 from jsonb_array_elements(${orders.lines}) as line where line->>'productId' = ${productId})`,
    )).limit(1);
    return Boolean(row);
  }

  /**
   * @param {string} customerId
   * @param {unknown} input
   * @returns {Promise<{ rating: number, title: string, comment: string, imageIds: string[] }>}
   */
  async function clean(customerId, input) {
    const body = /** @type {{ rating?: unknown, title?: unknown, comment?: unknown, imageIds?: unknown }} */ (input && typeof input === 'object' ? input : {});
    /** @type {Record<string, string>} */
    const fields = {};
    const rating = body.rating;
    if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) fields.rating = 'Choose a rating from 1 to 5.';
    const titleProblem = textProblem(body.title, 'Enter a title.', maxReviewTitleLength);
    const commentProblem = textProblem(body.comment, 'Enter a comment.', maxReviewCommentLength);
    if (titleProblem) fields.title = titleProblem;
    if (commentProblem) fields.comment = commentProblem;
    if (typeof body.title === 'string' && body.title.includes('\0')) fields.title = 'Enter a title.';
    if (typeof body.comment === 'string' && body.comment.includes('\0')) fields.comment = 'Enter a comment.';
    const imageIds = body.imageIds ?? [];
    if (!Array.isArray(imageIds) || imageIds.length > maxReviewImages || imageIds.some((id) => typeof id !== 'string' || !isUuid(id))) {
      fields.imageIds = `Choose up to ${maxReviewImages} photos you uploaded.`;
    }
    if (Object.keys(fields).length) throw new HttpError(400, 'invalid-input', 'Check the review.', fields);
    const ids = [...new Set(/** @type {string[]} */ (imageIds).map((id) => id.toLowerCase()))];
    if (ids.length) {
      const owned = await db.select({ id: images.id }).from(images)
        .where(and(inArray(images.id, ids), eq(images.uploadedByCustomer, customerId)));
      if (owned.length !== ids.length) {
        throw new HttpError(400, 'invalid-input', 'Check the review.', { imageIds: 'Choose photos from your own uploads.' });
      }
    }
    return {
      rating: /** @type {number} */ (rating),
      title: /** @type {string} */ (body.title).trim(),
      comment: /** @type {string} */ (body.comment).trim(),
      imageIds: ids,
    };
  }

  /** @param {string[]} imageIds */
  async function photosFor(imageIds) {
    const found = await imageLibrary.byIds(imageIds);
    return imageIds.map((id) => found.get(id)).filter(Boolean);
  }

  /**
   * @param {{ id: string, rating: number, title: string, comment: string, imageIds: unknown, verifiedPurchase: boolean, createdAt: Date, helpfulCount?: unknown }} row
   */
  async function toPublic(row) {
    const imageIds = /** @type {string[]} */ (Array.isArray(row.imageIds) ? row.imageIds : []);
    return {
      id: row.id,
      rating: row.rating,
      title: row.title,
      comment: row.comment,
      images: await photosFor(imageIds),
      verifiedPurchase: row.verifiedPurchase,
      helpfulCount: Number(row.helpfulCount ?? 0),
      createdAt: row.createdAt,
    };
  }

  /** @param {string} productId @returns {Promise<ReviewSummary>} */
  async function summary(productId) {
    const [row] = await db.select({
      count: sql`count(*)::int`,
      total: sql`coalesce(sum(${productReviews.rating}), 0)::int`,
      star1: sql`count(*) filter (where ${productReviews.rating} = 1)::int`,
      star2: sql`count(*) filter (where ${productReviews.rating} = 2)::int`,
      star3: sql`count(*) filter (where ${productReviews.rating} = 3)::int`,
      star4: sql`count(*) filter (where ${productReviews.rating} = 4)::int`,
      star5: sql`count(*) filter (where ${productReviews.rating} = 5)::int`,
    }).from(productReviews).where(and(eq(productReviews.productId, productId), eq(productReviews.status, 'approved')));
    const count = Number(row?.count ?? 0);
    if (!count) return emptyReviewSummary();
    return {
      average: Math.round((Number(row.total) / count) * 10) / 10,
      count,
      distribution: { 1: Number(row.star1), 2: Number(row.star2), 3: Number(row.star3), 4: Number(row.star4), 5: Number(row.star5) },
    };
  }

  return {
    summary,

    /**
     * @param {string} productId
     * @param {{ sort?: ReviewSort, page?: number }} [query]
     */
    async listPublic(productId, { sort = 'newest', page = 1 } = {}) {
      if (!await publishedId(productId)) throw new HttpError(404, 'not-found', 'There is no such Product.');
      const reviewSummary = await summary(productId);
      const pages = Math.max(1, Math.ceil(reviewSummary.count / reviewPageSize));
      if (!Number.isInteger(page) || page < 1 || page > pages) {
        throw new HttpError(400, 'invalid-input', 'Check the review list.', { page: 'Choose a page that exists.' });
      }
      const order = sort === 'rating'
        ? [desc(productReviews.rating), desc(productReviews.createdAt), desc(productReviews.id)]
        : sort === 'helpful'
          ? [desc(helpfulCount), desc(productReviews.createdAt), desc(productReviews.id)]
          : [desc(productReviews.createdAt), desc(productReviews.id)];
      const rows = await db.select({
        id: productReviews.id,
        rating: productReviews.rating,
        title: productReviews.title,
        comment: productReviews.comment,
        imageIds: productReviews.imageIds,
        verifiedPurchase: productReviews.verifiedPurchase,
        createdAt: productReviews.createdAt,
        helpfulCount: sql`${helpfulCount}::int`,
      }).from(productReviews)
        .where(and(eq(productReviews.productId, productId), eq(productReviews.status, 'approved')))
        .orderBy(...order)
        .limit(reviewPageSize)
        .offset((page - 1) * reviewPageSize);
      return {
        reviews: await Promise.all(rows.map((row) => toPublic(row))),
        reviewSummary,
        page,
        pages,
      };
    },

    /**
     * The customer's own review of a published product, in any status, or null.
     * @param {string} customerId @param {string} productId
     */
    async findOwn(customerId, productId) {
      if (!await publishedId(productId)) throw new HttpError(404, 'not-found', 'There is no such Product.');
      const [row] = await db.select().from(productReviews)
        .where(and(eq(productReviews.productId, productId), eq(productReviews.customerId, customerId)));
      return row ? { ...row, images: await photosFor(/** @type {string[]} */ (row.imageIds)) } : null;
    },

    /** @param {string} customerId @param {string} productId @param {unknown} input */
    async submit(customerId, productId, input) {
      if (!await publishedId(productId)) throw new HttpError(404, 'not-found', 'There is no such Product.');
      const value = await clean(customerId, input);
      const verifiedPurchase = await hasDelivered(customerId, productId);
      try {
        const [row] = await db.insert(productReviews).values({
          productId, customerId, ...value, verifiedPurchase, status: 'pending',
        }).returning();
        return { ...row, images: await photosFor(value.imageIds) };
      } catch (error) {
        if ((error.cause ?? error).code !== '23505') throw error;
        throw new HttpError(409, 'review-exists', 'You have already reviewed this Product.');
      }
    },

    /** @param {string} customerId @param {string} reviewId @param {unknown} input */
    async edit(customerId, reviewId, input) {
      if (!isUuid(reviewId)) throw new HttpError(404, 'not-found', 'There is no such review.');
      const [current] = await db.select().from(productReviews)
        .where(and(eq(productReviews.id, reviewId), eq(productReviews.customerId, customerId)));
      if (!current) throw new HttpError(404, 'not-found', 'There is no such review.');
      if (!await publishedId(current.productId)) throw new HttpError(404, 'not-found', 'There is no such Product.');
      const value = await clean(customerId, input);
      const verifiedPurchase = await hasDelivered(customerId, current.productId);
      const [row] = await db.update(productReviews).set({
        ...value, verifiedPurchase, status: 'pending', updatedAt: new Date(),
      }).where(eq(productReviews.id, current.id)).returning();
      return { ...row, images: await photosFor(value.imageIds) };
    },

    /** @param {string} customerId @param {string} reviewId */
    async vote(customerId, reviewId) {
      if (!isUuid(reviewId)) throw new HttpError(404, 'not-found', 'There is no such review.');
      return db.transaction(async (tx) => {
        const [review] = await tx.select({ id: productReviews.id, productId: productReviews.productId, status: productReviews.status })
          .from(productReviews).where(eq(productReviews.id, reviewId));
        if (!review || review.status !== 'approved' || !await publishedId(review.productId)) {
          throw new HttpError(404, 'not-found', 'There is no such review.');
        }
        await tx.insert(productReviewVotes).values({ reviewId, customerId }).onConflictDoNothing();
        const [count] = await tx.select({ helpfulCount: sql`count(*)::int` }).from(productReviewVotes)
          .where(eq(productReviewVotes.reviewId, reviewId));
        return { helpfulCount: Number(count.helpfulCount) };
      });
    },

    /** @param {'pending' | 'approved' | 'rejected'} status @param {number} page */
    async listForModeration(status, page) {
      const [{ count: rawCount }] = await db.select({ count: sql`count(*)::int` }).from(productReviews).where(eq(productReviews.status, status));
      const count = Number(rawCount);
      const pages = Math.max(1, Math.ceil(count / reviewPageSize));
      if (page > pages) throw new HttpError(400, 'invalid-input', 'Choose a page that exists.', { page: 'Choose a page that exists.' });
      const rows = await db.select().from(productReviews)
        .where(eq(productReviews.status, status))
        .orderBy(asc(productReviews.createdAt), asc(productReviews.id))
        .limit(reviewPageSize)
        .offset((page - 1) * reviewPageSize);
      const reviews = await Promise.all(rows.map(async (row) => ({
        id: row.id,
        productId: row.productId,
        customerId: row.customerId,
        rating: row.rating,
        title: row.title,
        comment: row.comment,
        images: await photosFor(/** @type {string[]} */ (row.imageIds)),
        verifiedPurchase: row.verifiedPurchase,
        status: row.status,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })));
      return { reviews, total: count, page, pages };
    },

    /** @param {string} id @param {'approved' | 'rejected'} status */
    async moderate(id, status) {
      if (!isUuid(id)) throw new HttpError(404, 'not-found', 'There is no such review.');
      const [row] = await db.update(productReviews).set({ status, updatedAt: new Date() })
        .where(eq(productReviews.id, id)).returning();
      if (!row) throw new HttpError(404, 'not-found', 'There is no such review.');
      return {
        id: row.id, productId: row.productId, customerId: row.customerId, rating: row.rating, title: row.title,
        comment: row.comment, verifiedPurchase: row.verifiedPurchase, status: row.status, updatedAt: row.updatedAt,
      };
    },

    /** @param {string} id */
    async remove(id) {
      if (!isUuid(id)) throw new HttpError(404, 'not-found', 'There is no such review.');
      const [row] = await db.delete(productReviews).where(eq(productReviews.id, id)).returning({ id: productReviews.id });
      if (!row) throw new HttpError(404, 'not-found', 'There is no such review.');
    },
  };
}

/** @typedef {ReturnType<typeof createProductReviews>} ProductReviews */
