import { and, ne, or, sql } from 'drizzle-orm';
import { maxSlugLength, slugFormProblem, slugFromText } from './slugs.js';

/**
 * Slugs for one publishable content type, unique across every item's Draft and live copies, so publishing can
 * never put two items at one address.
 * @param {import('../db/client.js').Database['db']} db
 * @param {import('./collection.js').PublishableTable} table
 */
export function createUniqueSlugs(db, table) {
  /** @param {string} slug @param {string | undefined} exceptId */
  async function taken(slug, exceptId) {
    const rows = await db.select({ id: table.id }).from(table).where(and(
      exceptId ? ne(table.id, exceptId) : undefined,
      or(sql`${table.draft}->>'slug' = ${slug}`, sql`${table.published}->>'slug' = ${slug}`),
    )).limit(1);
    return rows.length > 0;
  }

  return {
    /**
     * The slug Staff members asked for, or one suggested from the item's name when they left it blank.
     * @param {unknown} requested
     * @param {string} name
     * @param {string | undefined} exceptId the item being edited, which may keep its own slug
     * @returns {Promise<{ slug: string } | { problem: string } | null>} null when there is no name to suggest one from
     */
    async choose(requested, name, exceptId) {
      const wanted = typeof requested === 'string' ? requested.trim() : '';
      if (wanted) {
        const problem = slugFormProblem(wanted);
        if (problem) return { problem };
        if (await taken(wanted, exceptId)) return { problem: 'Another item already uses this slug. Choose a different one.' };
        return { slug: wanted };
      }
      const base = slugFromText(name);
      if (!base) return null;
      for (let number = 1; ; number++) {
        const suffix = `-${number}`;
        const candidate = number === 1 ? base : `${base.slice(0, maxSlugLength - suffix.length).replace(/-+$/, '')}${suffix}`;
        if (!(await taken(candidate, exceptId))) return { slug: candidate };
      }
    },
  };
}
