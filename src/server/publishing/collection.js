import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq, isNotNull, max, sql } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';

/**
 * `draft` when nothing is live, `published` when the live copy matches the working copy, and `changed` when
 * there are edits that have not been published yet.
 * @typedef {'draft' | 'published' | 'changed'} PublishStatus
 */

/**
 * Every publishable content type's table is made from the same columns, so they all share this shape.
 * @typedef {typeof import('../db/schema.js').teamMembers} PublishableTable
 * @typedef {PublishableTable['$inferSelect']} Row
 * @typedef {{ result: 'done', row: Row, website?: import('./website.js').WebsiteRefresh }
 *   | { result: 'invalid', problems: Record<string, string> }
 *   | { result: 'not-found' }} Outcome
 */

/**
 * The shared Draft/Published mechanism for one content type. Edits only change the Draft; Publish copies the Draft
 * to the live version and asks the website to refresh; unpublishing hides the item but keeps it.
 * @param {{
 *   db: import('../db/client.js').Database['db'],
 *   table: PublishableTable,
 *   clean: (input: any) => Promise<{ value: object } | { problems: Record<string, string> }>,
 *   pagesShowingIt: string[],
 *   website: import('./website.js').WebsiteNotifier,
 *   within?: { key: string, value: string },
 * }} options
 *   `within` names the column and value of one list, for content kept in several separately ordered lists:
 *   items outside it are invisible to this collection, and new items join it.
 */
export function createPublishableCollection({ db, table, clean, pagesShowingIt, website, within }) {
  const ordered = [asc(table.position), asc(table.createdAt)];
  const inList = within ? eq(table[within.key], within.value) : undefined;
  const listValues = within ? { [within.key]: within.value } : {};
  /** @param {string} id */
  const thisItem = (id) => and(eq(table.id, id), inList);
  /** @returns {Promise<number>} */
  async function nextPosition() {
    const [{ last }] = await db.select({ last: max(table.position) }).from(table).where(inList);
    return (last ?? -1) + 1;
  }

  /** After a change the website shows, asks it to refresh and records how that went. @param {Outcome} outcome */
  async function refreshingWebsite(outcome) {
    if (outcome.result !== 'done') return outcome;
    return { ...outcome, website: await website.refresh(pagesShowingIt) };
  }

  /**
   * @param {string} id
   * @param {(id: string) => Promise<Row | undefined>} change
   * @returns {Promise<Outcome>}
   */
  async function changeOne(id, change) {
    if (!isUuid(id)) return { result: 'not-found' };
    const row = await change(id);
    return row ? { result: 'done', row } : { result: 'not-found' };
  }

  return {
    /** @param {Row} row @returns {PublishStatus} */
    statusOf(row) {
      if (row.published === null) return 'draft';
      return isDeepStrictEqual(row.draft, row.published) ? 'published' : 'changed';
    },

    /** @returns {Promise<Row[]>} */
    list: () => db.select().from(table).where(inList).orderBy(...ordered),

    /** @returns {Promise<Row[]>} */
    listPublished: () => db.select().from(table).where(and(isNotNull(table.published), inList)).orderBy(...ordered),

    /** @returns {Promise<Outcome>} */
    async create(input) {
      const cleaned = await clean(input);
      if ('problems' in cleaned) return { result: 'invalid', problems: cleaned.problems };
      const [row] = await db.insert(table).values({ ...listValues, draft: cleaned.value, position: await nextPosition() }).returning();
      return { result: 'done', row };
    },

    /**
     * Adds an already-published item from the content import, at the end. An item imported before is left as it
     * is, so running the import again never duplicates items or undoes Staff members' edits.
     * @param {string} importKey
     * @returns {Promise<{ result: 'added' | 'kept' } | { result: 'invalid', problems: Record<string, string> }>}
     */
    async importPublished(importKey, input) {
      const cleaned = await clean(input);
      if ('problems' in cleaned) return { result: 'invalid', problems: cleaned.problems };
      const added = await db.insert(table)
        .values({ ...listValues, draft: cleaned.value, published: cleaned.value, publishedAt: new Date(), position: await nextPosition(), importKey })
        .onConflictDoNothing({ target: table.importKey })
        .returning({ id: table.id });
      return { result: added.length ? 'added' : 'kept' };
    },

    /** @param {string} id @returns {Promise<Outcome>} */
    async update(id, input) {
      const cleaned = await clean(input);
      if ('problems' in cleaned) return { result: 'invalid', problems: cleaned.problems };
      return changeOne(id, async () => (await db.update(table)
        .set({ draft: cleaned.value, updatedAt: new Date() })
        .where(thisItem(id))
        .returning())[0]);
    },

    /** @param {string} id @returns {Promise<Outcome>} */
    async publish(id) {
      return refreshingWebsite(await changeOne(id, async () => (await db.update(table)
        .set({ published: sql`${table.draft}`, publishedAt: new Date(), updatedAt: new Date() })
        .where(thisItem(id))
        .returning())[0]));
    },

    /** @param {string} id @returns {Promise<Outcome>} */
    async unpublish(id) {
      return refreshingWebsite(await changeOne(id, async () => (await db.update(table)
        .set({ published: null, publishedAt: null, updatedAt: new Date() })
        .where(thisItem(id))
        .returning())[0]));
    },

    /** @param {string} id @returns {Promise<Outcome>} */
    async remove(id) {
      const outcome = await changeOne(id, async () => (await db.delete(table).where(thisItem(id)).returning())[0]);
      return outcome.result === 'done' && outcome.row.published === null ? outcome : refreshingWebsite(outcome);
    },

    /**
     * Puts every item in the given order at once, so the order on the website changes immediately.
     * @param {unknown} ids
     * @returns {Promise<{ result: 'done', website: import('./website.js').WebsiteRefresh } | { result: 'invalid', problems: Record<string, string> }>}
     */
    async reorder(ids) {
      const existing = await db.select({ id: table.id }).from(table).where(inList);
      const sameItems = Array.isArray(ids)
        && ids.length === existing.length
        && new Set(ids).size === ids.length
        && existing.every(({ id }) => ids.includes(id));
      if (!sameItems) return { result: 'invalid', problems: { ids: 'Send every item exactly once, in the new order.' } };
      await db.transaction(async (tx) => {
        for (const [position, id] of /** @type {string[]} */ (ids).entries()) {
          await tx.update(table).set({ position }).where(eq(table.id, id));
        }
      });
      return { result: 'done', website: await website.refresh(pagesShowingIt) };
    },
  };
}
