import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { isUuidString } from '../db/ids.js';
import { blogCommentReplies, blogComments, blogPosts, customers } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { slugFormProblem } from '../publishing/slugs.js';
import { blogText } from './blocks.js';
import { publishedBlogSlug } from './posts.js';

const commentFields = {
  id: blogComments.id,
  text: blogComments.text,
  createdAt: blogComments.createdAt,
};
const ownFields = { ...commentFields, status: blogComments.status };
const replyFields = {
  id: blogCommentReplies.id,
  text: blogCommentReplies.text,
  createdAt: blogCommentReplies.createdAt,
};
const companyName = 'Shobhit Green Energy';
const pageSize = 25;

const postNotFound = () => new HttpError(404, 'not-found', 'There is no such Blog Post.');
const commentNotFound = () => new HttpError(404, 'not-found', 'There is no such Comment.');

/** @param {unknown} value @param {string} label */
function cleanText(value, label) {
  if (blogText(value, 2000)) return value.trim();
  const message = `Enter ${label} of up to 2,000 characters.`;
  throw new HttpError(400, 'invalid-input', message, { text: message });
}

/** @param {import('../db/client.js').Database} database */
export function createBlogComments({ db }) {
  /** @template {{ id: string }} T @param {T[]} comments @param {Pick<typeof db, 'select'>} [reader] */
  async function withReplies(comments, reader = db) {
    if (!comments.length) return [];
    const rows = await reader.select({ ...replyFields, commentId: blogCommentReplies.commentId }).from(blogCommentReplies)
      .where(inArray(blogCommentReplies.commentId, comments.map(({ id }) => id)))
      .orderBy(asc(blogCommentReplies.createdAt), asc(blogCommentReplies.id));
    /** @type {Map<string, (Omit<typeof rows[number], 'commentId'> & { author: string })[]>} */
    const byComment = new Map();
    for (const { commentId, ...reply } of rows) {
      if (!byComment.has(commentId)) byComment.set(commentId, []);
      byComment.get(commentId).push({ ...reply, author: companyName });
    }
    return comments.map((comment) => ({ ...comment, replies: byComment.get(comment.id) ?? [] }));
  }

  /** @param {string} id @param {import('drizzle-orm').SQL} [scope] */
  async function remove(id, scope) {
    if (!isUuidString(id)) throw commentNotFound();
    const [removed] = await db.delete(blogComments).where(and(eq(blogComments.id, id), scope)).returning({ id: blogComments.id });
    if (!removed) throw commentNotFound();
  }

  return {
    /** @param {string} postId @param {string} slug */
    async listPublic(postId, slug) {
      // Use the same database snapshot for visibility and replies during moderation.
      return db.transaction(async (tx) => {
        const comments = await tx.select({ ...commentFields, author: customers.name }).from(blogComments)
          .innerJoin(customers, eq(blogComments.customerId, customers.id))
          .innerJoin(blogPosts, eq(blogComments.postId, blogPosts.id))
          .where(and(eq(blogComments.postId, postId), publishedBlogSlug(slug), eq(blogComments.status, 'approved'), isNull(customers.deactivatedAt)))
          .orderBy(asc(blogComments.createdAt), asc(blogComments.id));
        return withReplies(comments, tx);
      }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    },
    /** @param {string} customerId @param {string} slug */
    async listOwn(customerId, slug) {
      if (slugFormProblem(slug)) throw postNotFound();
      const rows = await db.select({ comment: ownFields }).from(blogPosts)
        .leftJoin(blogComments, and(eq(blogComments.postId, blogPosts.id), eq(blogComments.customerId, customerId)))
        .where(publishedBlogSlug(slug)).orderBy(desc(blogComments.createdAt), desc(blogComments.id));
      if (!rows.length) throw postNotFound();
      return rows.flatMap(({ comment }) => comment ? [comment] : []);
    },
    /** @param {string} customerId @param {string} slug @param {unknown} input */
    async create(customerId, slug, input) {
      if (slugFormProblem(slug)) throw postNotFound();
      const text = cleanText(input, 'a Comment');
      return db.transaction(async (tx) => {
        const [customer] = await tx.select({ id: customers.id }).from(customers)
          .where(and(eq(customers.id, customerId), isNull(customers.deactivatedAt))).for('share');
        if (!customer) throw new HttpError(401, 'not-signed-in', 'Log in to continue.');
        const [post] = await tx.select({ id: blogPosts.id }).from(blogPosts).where(publishedBlogSlug(slug)).for('share');
        if (!post) throw postNotFound();
        const [comment] = await tx.insert(blogComments).values({ customerId, postId: post.id, text }).returning(ownFields);
        return comment;
      });
    },
    /** @param {string} customerId @param {string} id */
    removeOwn(customerId, id) {
      return remove(id, eq(blogComments.customerId, customerId));
    },
    /** @param {string} id */
    removeForModeration(id) {
      return remove(id);
    },
    /** @param {typeof import('./comment-statuses.js').commentStatuses[number]} status @param {number} page */
    async listForModeration(status, page) {
      const rows = await db.select({
        ...ownFields,
        author: customers.name,
        deactivatedAt: customers.deactivatedAt,
        post: {
          id: blogPosts.id,
          title: sql`coalesce(${blogPosts.published}->>'title', ${blogPosts.draft}->>'title')`,
        },
      }).from(blogComments)
        .innerJoin(customers, eq(blogComments.customerId, customers.id))
        .innerJoin(blogPosts, eq(blogComments.postId, blogPosts.id))
        .where(eq(blogComments.status, status)).orderBy(desc(blogComments.createdAt), desc(blogComments.id))
        .limit(pageSize + 1).offset((page - 1) * pageSize);
      return { comments: await withReplies(rows.slice(0, pageSize)), hasNext: rows.length > pageSize };
    },
    /** @param {string} id @param {'approved' | 'rejected'} status */
    async setStatus(id, status) {
      if (!isUuidString(id)) throw commentNotFound();
      const [comment] = await db.update(blogComments).set({ status }).where(eq(blogComments.id, id)).returning(ownFields);
      if (!comment) throw commentNotFound();
      return comment;
    },
    /** @param {string} id @param {unknown} input */
    async reply(id, input) {
      if (!isUuidString(id)) throw commentNotFound();
      const text = cleanText(input, 'a reply');
      return db.transaction(async (tx) => {
        const [comment] = await tx.select({ id: blogComments.id }).from(blogComments).where(eq(blogComments.id, id)).for('key share');
        if (!comment) throw commentNotFound();
        const [reply] = await tx.insert(blogCommentReplies).values({ commentId: id, text }).returning(replyFields);
        return { ...reply, author: companyName };
      });
    },
  };
}

/** @typedef {ReturnType<typeof createBlogComments>} BlogComments */
