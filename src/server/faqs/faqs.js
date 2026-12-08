import { eq } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';
import { faqs } from '../db/schema.js';
import { createPublishableCollection } from '../publishing/collection.js';
import { textProblem } from '../validation.js';
import { faqPlaces, maxAnswerLength, maxQuestionLength } from './limits.js';

/**
 * @typedef {keyof typeof faqPlaces} FixedFaqPlace
 * @typedef {{ label: string, page: string, livePages: string[] }} FaqPlaceDetails
 *   `page` is where Staff members will see the list; `livePages` are the website pages showing it now.
 * @typedef {{ find: (id: string) => Promise<FaqPlaceDetails | null>, all: () => Promise<({ id: string } & FaqPlaceDetails)[]> }} ItemPlaces
 *   FAQ places that belong to items of one content type, as `<type>:<id>`.
 * @typedef {{ question: string, answer: string }} FaqContent
 * @typedef {{ id: string, status: import('../publishing/collection.js').PublishStatus, draft: FaqContent, published: FaqContent | null }} Faq
 * @typedef {{ id: string } & FaqContent} PublicFaq
 */

/** @param {unknown} place @returns {place is FixedFaqPlace} */
const isFixedPlace = (place) => typeof place === 'string' && Object.hasOwn(faqPlaces, place);

/** @param {any} input @returns {Promise<{ value: FaqContent } | { problems: Record<string, string> }>} */
async function clean(input) {
  const problems = {};
  const questionProblem = textProblem(input?.question, 'Enter the question.', maxQuestionLength);
  if (questionProblem) problems.question = questionProblem;
  const answerProblem = textProblem(input?.answer, 'Enter the answer.', maxAnswerLength);
  if (answerProblem) problems.answer = answerProblem;
  if (Object.keys(problems).length) return { problems };
  return { value: { question: input.question.trim(), answer: input.answer.trim() } };
}

/**
 * Questions and answers, each kept in one place with its own order, saved as Drafts until published. The places
 * are the Products page, the General FAQs, and each Product and Project.
 * @param {{
 *   database: import('../db/client.js').Database,
 *   website: import('../publishing/website.js').WebsiteNotifier,
 *   itemPlaces: { product: ItemPlaces, project: ItemPlaces },
 * }} dependencies
 */
export function createFaqs({ database: { db }, website, itemPlaces }) {
  /**
   * @param {string} place
   * @param {import('../publishing/collection.js').PagesShowingIt} pagesShowingIt
   */
  function listIn(place, pagesShowingIt) {
    const collection = createPublishableCollection({
      db,
      // Shares every publishable column; `place` is the extra column `within` picks the list by.
      table: /** @type {any} */ (faqs),
      clean,
      pagesShowingIt,
      website,
      within: { key: 'place', value: place },
    });

    /** @param {import('../publishing/collection.js').Row} row @returns {Faq} */
    const toFaq = (row) => ({
      id: row.id,
      status: collection.statusOf(row),
      draft: /** @type {FaqContent} */ (row.draft),
      published: /** @type {FaqContent | null} */ (row.published),
    });

    /** @param {import('../publishing/collection.js').Outcome} outcome */
    function withFaq(outcome) {
      if (outcome.result !== 'done') return outcome;
      const { row, ...rest } = outcome;
      return { ...rest, item: toFaq(row) };
    }

    return {
      list: async () => (await collection.list()).map(toFaq),
      /** @returns {Promise<PublicFaq[]>} */
      listPublished: async () => (await collection.listPublished())
        .map((row) => ({ id: row.id, .../** @type {FaqContent} */ (row.published) })),
      create: async (input) => withFaq(await collection.create(input)),
      /** @param {string} id */
      update: async (id, input) => withFaq(await collection.update(id, input)),
      /** @param {string} id */
      publish: async (id) => withFaq(await collection.publish(id)),
      /** @param {string} id */
      unpublish: async (id) => withFaq(await collection.unpublish(id)),
      /** @param {string} id */
      remove: async (id) => withFaq(await collection.remove(id)),
      reorder: collection.reorder,
      importPublished: collection.importPublished,
    };
  }

  /** @param {string} place @returns {{ type: 'product' | 'project', id: string } | null} */
  function itemPlace(place) {
    const match = /^(product|project):(.+)$/.exec(place);
    return match && isUuid(match[2]) ? { type: /** @type {'product' | 'project'} */ (match[1]), id: match[2] } : null;
  }

  /**
   * The FAQ list for a place, or null when there is no such place.
   * @param {string} place such as `products`, `general`, `product:<id>` or `project:<id>`
   */
  async function find(place) {
    if (isFixedPlace(place)) return listIn(place, [faqPlaces[place].page]);
    const item = itemPlace(place);
    if (!item) return null;
    const places = itemPlaces[item.type];
    if (!(await places.find(item.id))) return null;
    return listIn(place, async () => (await places.find(item.id))?.livePages ?? []);
  }

  return {
    find,

    /**
     * The FAQ list for a place the website shows, or null: a Product's or Project's FAQs are hidden with it.
     * @param {string} place
     */
    async findShown(place) {
      const item = itemPlace(place);
      if (item && !(await itemPlaces[item.type].find(item.id))?.livePages.length) return null;
      return find(place);
    },

    /** Every FAQ place, named for Staff members, with the website page that shows it. */
    async listPlaces() {
      const fixed = Object.entries(faqPlaces).map(([place, { label, page }]) => ({ place, label, page }));
      const items = [];
      for (const type of /** @type {const} */ (['product', 'project'])) {
        for (const { id, label, page } of await itemPlaces[type].all()) items.push({ place: `${type}:${id}`, label, page });
      }
      return [...fixed, ...items];
    },

    /** Deletes every FAQ in a place, for a Product or Project that has been removed. @param {string} place */
    async removePlace(place) {
      await db.delete(faqs).where(eq(faqs.place, place));
    },
  };
}

/** @typedef {ReturnType<typeof createFaqs>} Faqs */
