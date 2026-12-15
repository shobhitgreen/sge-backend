import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq, isNotNull, max, sql } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';
import { importedContent } from '../db/schema.js';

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
 * @typedef {string[] | ((liveCopies: any[]) => string[] | Promise<string[]>)} PagesShowingIt
 *   The website pages to refresh after a change, or a function giving them from the live copies the change
 *   involved: before and after for one item, none for a new order.
 */

/**
 * The shared Draft/Published mechanism for one content type. Edits only change the Draft; Publish copies the Draft
 * to the live version and asks the website to refresh; unpublishing hides the item but keeps it.
 * @param {{
 *   db: import('../db/client.js').Database['db'],
 *   table: PublishableTable,
 *   clean: (input: any, id?: string) => Promise<{ value: object } | { problems: Record<string, string> }>,
 *   pagesShowingIt: PagesShowingIt,
 *   website: import('./website.js').WebsiteNotifier,
 *   within?: { key: string, value: string },
 *   preserveDraftSeo?: boolean,
 * }} options
 *   `within` names the column and value of one list, for content kept in several separately ordered lists:
 *   items outside it are invisible to this collection, and new items join it.
 *   `clean` checks and tidies a Draft; it is given the id of the item being edited, if any.
 */
export function createPublishableCollection({ db, table, clean, pagesShowingIt, website, within, preserveDraftSeo = false }) {
  const ordered = [asc(table.position), asc(table.createdAt)];
  const withinFilter = within ? eq(table[within.key], within.value) : undefined;
  const withinValues = within ? { [within.key]: within.value } : {};
  /** @param {string} id */
  const thisItem = (id) => and(eq(table.id, id), withinFilter);
  /** @param {string} key */
  async function wasImported(key) {
    const [seen] = await db.select({ key: importedContent.key }).from(importedContent).where(eq(importedContent.key, key));
    return Boolean(seen);
  }
  /** @returns {Promise<number>} */
  async function nextPosition() {
    const [{ last }] = await db.select({ last: max(table.position) }).from(table).where(withinFilter);
    return (last ?? -1) + 1;
  }

  /**
   * Asks the website to refresh the pages showing these live copies, if any; nothing to refresh means no request.
   * @param {unknown[]} liveCopies
   * @returns {Promise<import('./website.js').WebsiteRefresh | undefined>}
   */
  async function refreshPagesShowing(liveCopies) {
    const pages = Array.isArray(pagesShowingIt) ? pagesShowingIt : await pagesShowingIt(liveCopies.filter(Boolean));
    return pages.length ? website.refresh([...new Set(pages)]) : undefined;
  }

  /**
   * After a change the website shows, asks it to refresh and records how that went.
   * @param {Outcome} outcome
   * @param {unknown[]} liveCopies
   * @returns {Promise<Outcome>}
   */
  async function refreshingWebsite(outcome, liveCopies) {
    if (outcome.result !== 'done') return outcome;
    const refresh = await refreshPagesShowing(liveCopies);
    return refresh ? { ...outcome, website: refresh } : outcome;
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

  /**
   * Changes the live copy of one item and refreshes the pages that showed it before or show it now.
   * @param {string} id
   * @param {object} values
   * @returns {Promise<Outcome>}
   */
  async function changeLiveCopy(id, values) {
    if (!isUuid(id)) return { result: 'not-found' };
    const [before] = await db.select({ published: table.published }).from(table).where(thisItem(id));
    const outcome = await changeOne(id, async () => (await db.update(table)
      .set({ ...values, updatedAt: new Date() })
      .where(thisItem(id))
      .returning())[0]);
    return refreshingWebsite(outcome, outcome.result === 'done' ? [before?.published, outcome.row.published] : []);
  }

  return {
    /** @param {Row} row @returns {PublishStatus} */
    statusOf(row) {
      if (row.published === null) return 'draft';
      return isDeepStrictEqual(row.draft, row.published) ? 'published' : 'changed';
    },

    /** @returns {Promise<Row[]>} */
    list: () => db.select().from(table).where(withinFilter).orderBy(...ordered),

    /** @returns {Promise<Row[]>} */
    listPublished: () => db.select().from(table).where(and(isNotNull(table.published), withinFilter)).orderBy(...ordered),

    /** @param {string} id @returns {Promise<Row | undefined>} */
    async find(id) {
      if (!isUuid(id)) return undefined;
      return (await db.select().from(table).where(thisItem(id)))[0];
    },

    /** The item the content import added under this key, unless Staff members have removed it. @param {string} importKey */
    async findImported(importKey) {
      return (await db.select().from(table).where(and(eq(table.importKey, importKey), withinFilter)))[0];
    },

    /** @returns {Promise<Outcome>} */
    async create(input) {
      const cleaned = await clean(input);
      if ('problems' in cleaned) return { result: 'invalid', problems: cleaned.problems };
      const [row] = await db.insert(table).values({ ...withinValues, draft: cleaned.value, position: await nextPosition() }).returning();
      return { result: 'done', row };
    },

    /**
     * Adds an already-published item from the content import, at the end. A key imported before is skipped, even
     * if Staff members have since edited or removed the item, so running the import again never undoes their work.
     * @param {string} importKey
     * @returns {Promise<{ result: 'added' | 'kept' } | { result: 'invalid', problems: Record<string, string> }>}
     */
    async importPublished(importKey, input) {
      if (await wasImported(importKey)) return { result: 'kept' };
      const cleaned = await clean(input);
      if ('problems' in cleaned) return { result: 'invalid', problems: cleaned.problems };
      return db.transaction(async (tx) => {
        const firstTime = await tx.insert(importedContent).values({ key: importKey }).onConflictDoNothing().returning();
        if (!firstTime.length) return { result: 'kept' };
        await tx.insert(table).values({
          ...withinValues,
          draft: cleaned.value,
          published: cleaned.value,
          publishedAt: new Date(),
          position: await nextPosition(),
          importKey,
        });
        return { result: 'added' };
      });
    },
    wasImported,

    /** @param {string} id @returns {Promise<Outcome>} */
    async update(id, input) {
      if (!isUuid(id)) return { result: 'not-found' };
      const cleaned = await clean(input, id);
      if ('problems' in cleaned) return { result: 'invalid', problems: cleaned.problems };
      const draft = preserveDraftSeo && !Object.hasOwn(cleaned.value, 'seo')
        ? sql`case when ${table.draft} ? 'seo' then ${JSON.stringify(cleaned.value)}::jsonb || jsonb_build_object('seo', ${table.draft}->'seo') else ${JSON.stringify(cleaned.value)}::jsonb end`
        : cleaned.value;
      return changeOne(id, async () => (await db.update(table)
        .set({ draft, updatedAt: new Date() })
        .where(thisItem(id))
        .returning())[0]);
    },

    /** @param {string} id @param {object} [fields] @returns {Promise<Outcome>} */
    publish: (id, fields) => changeLiveCopy(id, { ...fields, published: sql`${table.draft}`, publishedAt: new Date() }),

    /** @param {string} id @returns {Promise<Outcome>} */
    unpublish: (id) => changeLiveCopy(id, { published: null, publishedAt: null }),

    /** @param {string} id @returns {Promise<Outcome>} */
    async remove(id) {
      const outcome = await changeOne(id, async () => (await db.delete(table).where(thisItem(id)).returning())[0]);
      return outcome.result === 'done' && outcome.row.published === null ? outcome : refreshingWebsite(outcome, outcome.result === 'done' ? [outcome.row.published] : []);
    },

    /**
     * Puts every item in the given order at once, so the order on the website changes immediately.
     * @param {unknown} ids
     * @returns {Promise<{ result: 'done', website?: import('./website.js').WebsiteRefresh } | { result: 'invalid', problems: Record<string, string> }>}
     */
    async reorder(ids) {
      const existing = await db.select({ id: table.id }).from(table).where(withinFilter);
      const sameItems = Array.isArray(ids)
        && ids.length === existing.length
        && new Set(ids).size === ids.length
        && existing.every(({ id }) => ids.includes(id));
      if (!sameItems) return { result: 'invalid', problems: { ids: 'Send every item exactly once, in the new order.' } };
      const positions = new Map(/** @type {string[]} */ (ids).map((id, position) => [id, position]));
      await db.transaction(async (tx) => {
        // Lock rows in ID order, as Cart merges do for Products.
        for (const id of [...positions.keys()].sort()) {
          await tx.update(table).set({ position: positions.get(id) }).where(eq(table.id, id));
        }
      });
      const refresh = await refreshPagesShowing([]);
      return refresh ? { result: 'done', website: refresh } : { result: 'done' };
    },
  };
}
