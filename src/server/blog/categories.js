import { asc, eq, sql } from 'drizzle-orm';
import { isUniqueViolation } from '../db/errors.js';
import { isUuidString } from '../db/ids.js';
import { blogCategories, blogPosts } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { slugFromText } from '../publishing/slugs.js';
import { blogText } from './blocks.js';

/** @param {unknown} input */
function categoryName(input) {
  if (!blogText(input, 100)) throw new HttpError(400, 'invalid-input', 'Enter a category name of up to 100 characters.');
  return input.trim();
}

const categoryConflict = () => new HttpError(409, 'category-exists', 'A category with this name or slug already exists.');

/** @param {import('../db/client.js').Database} database @param {import('../publishing/website.js').WebsiteNotifier} website */
export function createBlogCategories({ db }, website) {
  return {
    list: () => db.select().from(blogCategories).orderBy(asc(blogCategories.name)),

    /** @param {string} id */
    async find(id) {
      if (!isUuidString(id)) return null;
      const [category] = await db.select().from(blogCategories).where(eq(blogCategories.id, id));
      return category ?? null;
    },

    /** @param {unknown} input */
    async create(input) {
      const name = categoryName(input);
      const slug = slugFromText(name);
      if (!slug) throw new HttpError(400, 'invalid-input', 'Use a category name that can form a slug.');
      try {
        const [category] = await db.insert(blogCategories).values({ name, slug }).returning();
        return category;
      } catch (error) {
        if (isUniqueViolation(error)) throw categoryConflict();
        throw error;
      }
    },

    /** @param {string} id @param {unknown} input */
    async rename(id, input) {
      if (!isUuidString(id)) return null;
      const name = categoryName(input);
      try {
        const [category] = await db.update(blogCategories).set({ name }).where(eq(blogCategories.id, id)).returning();
        if (category) {
          const posts = await db.select({ slug: sql`${blogPosts.published}->>'slug'` }).from(blogPosts)
            .where(eq(blogPosts.publishedCategoryId, id));
          await website.refresh(['/learn', ...posts.map(({ slug }) => `/learn/${slug}`)]);
        }
        return category ?? null;
      } catch (error) {
        if (isUniqueViolation(error)) throw categoryConflict();
        throw error;
      }
    },

    /** @param {string} id */
    async remove(id) {
      if (!isUuidString(id)) return false;
      try {
        const removed = await db.delete(blogCategories).where(eq(blogCategories.id, id)).returning({ id: blogCategories.id });
        return removed.length > 0;
      } catch (error) {
        const failure = /** @type {{ code?: string, cause?: { code?: string } }} */ (error);
        if (['23001', '23503'].includes(failure.cause?.code ?? failure.code)) {
          throw new HttpError(409, 'category-in-use', 'Move its Draft and Published Blog Posts before removing this category.');
        }
        throw error;
      }
    },

    /** @param {string} name */
    async importCategory(name) {
      const slug = slugFromText(name);
      await db.insert(blogCategories).values({ name, slug }).onConflictDoNothing();
      const [category] = await db.select().from(blogCategories).where(eq(blogCategories.slug, slug));
      if (category) return category;
      const [sameName] = await db.select().from(blogCategories).where(sql`lower(${blogCategories.name}) = lower(${name})`);
      if (!sameName) throw new Error(`Could not import Blog category ${name}.`);
      return sameName;
    },
  };
}
