import { sql } from 'drizzle-orm';
import { isUniqueViolation } from '../db/errors.js';
import { isUuidString } from '../db/ids.js';
import { blogPosts } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { createPublishableCollection } from '../publishing/collection.js';
import { createUniqueSlugs } from '../publishing/unique-slugs.js';
import { slugFormProblem } from '../publishing/slugs.js';
import { cleanSeo, describeSeo } from '../seo/fields.js';
import { blogText, cleanBlogBody } from './blocks.js';
import { createBlogCategories } from './categories.js';

/**
 * @typedef {{ title: string, slug: string, excerpt: string, author: string, publishDate: string, tags: string[],
 *   categoryId: string, coverImageId: string | null, body: import('./blocks.js').BlogBlock[], seo?: import('../seo/fields.js').SeoFields }} PostContent
 * @typedef {import('../publishing/collection.js').Row} Row
 * @typedef {import('../images/images.js').Image} Image
 */

/** @param {string[]} slugs */
export const pagesShowingBlogPosts = (slugs) => ['/learn', ...slugs.map((slug) => `/learn/${slug}`)];

/** @param {string} slug */
export function publishedBlogSlug(slug) {
  return sql`${blogPosts.published}->>'slug' = ${slug}`;
}

/** @param {unknown} value @returns {value is string} */
function validDate(value) {
  if (typeof value !== 'string' || value.length !== 10 || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** @param {{
 *   database: import('../db/client.js').Database,
 *   images: import('../images/images.js').Images,
 *   website: import('../publishing/website.js').WebsiteNotifier,
 * }} dependencies */
export function createBlog({ database, images, website }) {
  const { db } = database;
  const categories = createBlogCategories(database, website);
  const slugs = createUniqueSlugs(db, /** @type {any} */ (blogPosts));

  /** @param {any} input @param {string} [id] @returns {Promise<{value: PostContent} | {problems: Record<string, string>}>} */
  async function clean(input, id) {
    const problems = {};
    const title = typeof input?.title === 'string' ? input.title.trim() : '';
    if (!blogText(title, 160)) problems.title = 'Enter a title of up to 160 characters.';
    if (!blogText(input?.excerpt, 500)) problems.excerpt = 'Enter an excerpt of up to 500 characters.';
    const existing = id ? /** @type {PostContent | undefined} */ ((await collection.find(id))?.draft) : undefined;
    const author = existing?.author ?? input?.author;
    if (!blogText(author, 160)) problems.author = 'Enter the author name.';
    const requestedSlug = input?.slug ?? existing?.slug;
    const slug = await slugs.choose(requestedSlug, title, id);
    if (!slug) problems.slug = 'Enter a slug.';
    else if ('problem' in slug) problems.slug = slug.problem;
    const publishDate = input?.publishDate ?? existing?.publishDate ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
    if (!validDate(publishDate)) problems.publishDate = 'Enter a valid date as YYYY-MM-DD.';
    const category = isUuidString(input?.categoryId) ? await categories.find(input.categoryId) : null;
    if (!category) problems.categoryId = 'Choose a Blog category.';
    const tags = input?.tags ?? [];
    if (!Array.isArray(tags) || tags.length > 15 || !tags.every((tag) => blogText(tag, 50))) {
      problems.tags = 'Enter up to 15 tags of 50 characters each.';
    }
    const body = cleanBlogBody(input?.body);
    if ('problem' in body) problems.body = body.problem;
    const coverImageId = input?.coverImageId ?? null;
    const inlineIds = 'value' in body ? body.value.flatMap((block) => block.type === 'image' ? [block.imageId] : []) : [];
    const coverId = isUuidString(coverImageId) ? coverImageId.toLowerCase() : null;
    const found = await images.byIds([...(coverId ? [coverId] : []), ...inlineIds]);
    if (coverImageId !== null && (!coverId || !found.has(coverId))) problems.coverImageId = 'Choose a cover image from the image library.';
    if (inlineIds.some((imageId) => !found.has(imageId))) problems.body = 'Choose inline images from the image library.';
    const seo = input?.seo === undefined ? null : await cleanSeo(input.seo, images);
    if (seo && 'problems' in seo) Object.assign(problems, seo.problems);
    if (Object.keys(problems).length) return { problems };
    return { value: {
      title, slug: /** @type {{slug:string}} */ (slug).slug, excerpt: input.excerpt.trim(),
      author: author.trim(), publishDate, categoryId: category.id, coverImageId: coverId,
      tags: [...new Set(/** @type {string[]} */ (tags).map((tag) => tag.trim()))],
      body: /** @type {{ value: PostContent['body'] }} */ (body).value,
      ...(seo && 'value' in seo && { seo: seo.value }),
    } };
  }

  const collection = createPublishableCollection({
    db, table: /** @type {any} */ (blogPosts), clean, website,
    pagesShowingIt: (copies) => pagesShowingBlogPosts(copies.map(({ slug }) => slug)),
    preserveDraftSeo: true,
  });

  /** @param {unknown[]} copies @param {boolean} [includeBody] */
  async function loadDetails(copies, includeBody = true) {
    const ids = /** @type {PostContent[]} */ (copies.filter(Boolean)).flatMap((copy) => [
      ...(copy.coverImageId ? [copy.coverImageId] : []),
      ...(copy.seo?.imageId ? [copy.seo.imageId] : []),
      ...(includeBody ? copy.body.flatMap((block) => block.type === 'image' ? [block.imageId] : []) : []),
    ]);
    const [foundImages, foundCategories] = await Promise.all([images.byIds(ids), categories.list()]);
    const byCategory = new Map(foundCategories.map((category) => [category.id, category]));
    return {
      foundCategories,
      /** @param {unknown} copy */
      describe(copy) {
        const { coverImageId, categoryId, body, seo, ...fields } = /** @type {PostContent} */ (copy);
        return {
          ...fields, category: byCategory.get(categoryId), coverImage: coverImageId ? foundImages.get(coverImageId) ?? null : null,
          ...(seo && { seo: describeSeo(seo, foundImages) }),
          ...(includeBody && { body: body.map((block) => block.type === 'image' ? { ...block, image: foundImages.get(block.imageId) ?? null } : block) }),
        };
      },
    };
  }

  /** @param {Row} row @param {Awaited<ReturnType<typeof loadDetails>>['describe']} describe */
  const toPost = (row, describe) => ({
    id: row.id, status: collection.statusOf(row), draft: describe(row.draft), published: row.published ? describe(row.published) : null,
  });

  /** @param {Promise<import('../publishing/collection.js').Outcome>} operation */
  async function withPost(operation) {
    try {
      const outcome = await operation;
      if (outcome.result !== 'done') return outcome;
      const { row, ...rest } = outcome;
      const { describe } = await loadDetails([row.draft, row.published]);
      return { ...rest, item: toPost(row, describe) };
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, 'slug-in-use', 'Another Blog Post uses this slug.', { slug: 'Choose a different slug.' });
      const failure = /** @type {{ code?: string, cause?: { code?: string } }} */ (error);
      if ((failure.cause?.code ?? failure.code) === '23503') throw new HttpError(409, 'category-changed', 'Choose an existing Blog category.');
      throw error;
    }
  }

  return { categories, posts: {
    async list() {
      const rows = await collection.list();
      const { describe } = await loadDetails(rows.flatMap((row) => [row.draft, row.published]));
      return rows.map((row) => toPost(row, describe));
    },
    /** @param {string} categorySlug */
    async listPublished(categorySlug) {
      const rows = await collection.listPublished();
      rows.sort((left, right) => /** @type {PostContent} */ (right.published).publishDate.localeCompare(/** @type {PostContent} */ (left.published).publishDate));
      const used = new Set(rows.map((row) => /** @type {PostContent} */ (row.published).categoryId));
      const { describe, foundCategories } = await loadDetails(rows.map((row) => row.published), false);
      return {
        posts: rows.map((row) => ({ id: row.id, ...describe(row.published) })).filter((post) => !categorySlug || post.category?.slug === categorySlug),
        categories: foundCategories.filter((category) => used.has(category.id)),
      };
    },
    /** @param {string} slug */
    async findPublished(slug) {
      if (slugFormProblem(slug)) return null;
      const [row] = await db.select().from(blogPosts).where(publishedBlogSlug(slug));
      if (!row) return null;
      const { describe } = await loadDetails([row.published]);
      return { id: row.id, ...describe(row.published) };
    },
    create: (input) => withPost(collection.create(input)),
    /** @param {string} id */
    update: (id, input) => withPost(collection.update(id, input)),
    /** @param {string} id */
    publish: (id) => withPost(collection.publish(id)),
    /** @param {string} id */
    unpublish: (id) => withPost(collection.unpublish(id)),
    /** @param {string} id */
    remove: (id) => withPost(collection.remove(id)),
    reorder: collection.reorder,
    importPublished: collection.importPublished,
    wasImported: collection.wasImported,
  } };
}
