import { faqs } from '../db/schema.js';
import { createPublishableCollection } from '../publishing/collection.js';
import { faqPlaces, maxAnswerLength, maxQuestionLength } from './limits.js';

/**
 * @typedef {keyof typeof faqPlaces} FaqPlace
 * @typedef {{ question: string, answer: string }} FaqContent
 * @typedef {{ id: string, status: import('../publishing/collection.js').PublishStatus, draft: FaqContent, published: FaqContent | null }} Faq
 * @typedef {{ id: string } & FaqContent} PublicFaq
 */

/** @param {unknown} place @returns {place is FaqPlace} */
export const isFaqPlace = (place) => typeof place === 'string' && Object.hasOwn(faqPlaces, place);

/**
 * @param {unknown} value
 * @param {string} missing
 * @param {number} maxLength
 */
function textProblem(value, missing, maxLength) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return missing;
  if (text.length > maxLength) return `Use at most ${maxLength} characters.`;
  return null;
}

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
 * Questions and answers, each kept in one place with its own order, saved as Drafts until published.
 * @param {{ database: import('../db/client.js').Database, website: import('../publishing/website.js').WebsiteNotifier }} dependencies
 */
export function createFaqs({ database: { db }, website }) {
  /** @param {FaqPlace} place */
  function listIn(place) {
    const collection = createPublishableCollection({
      db,
      // Shares every publishable column; `place` is the extra column `within` picks the list by.
      table: /** @type {any} */ (faqs),
      clean,
      pagesShowingIt: [faqPlaces[place].page],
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

  const lists = /** @type {Record<FaqPlace, ReturnType<typeof listIn>>} */ (
    Object.fromEntries(Object.keys(faqPlaces).map((place) => [place, listIn(/** @type {FaqPlace} */ (place))])));

  return {
    /** @param {FaqPlace} place */
    in: (place) => lists[place],
  };
}

/** @typedef {ReturnType<typeof createFaqs>} Faqs */
