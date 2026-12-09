import { albums } from '../db/schema.js';
import { createPublishableCollection } from '../publishing/collection.js';
import { optionalText, optionalTextProblem, textProblem } from '../validation.js';
import { maxAlbumCaptionLength, maxAlbumPhotos, maxAlbumTitleLength } from './limits.js';

/**
 * @typedef {{ title: string, photos: { imageId: string, caption: string }[] }} AlbumContent
 * @typedef {import('../images/images.js').Image} Image
 * @typedef {import('../publishing/collection.js').Row} Row
 */

/** @param {{
 *   database: import('../db/client.js').Database,
 *   images: import('../images/images.js').Images,
 *   website: import('../publishing/website.js').WebsiteNotifier,
 * }} dependencies */
export function createAlbums({ database: { db }, images, website }) {
  /** @param {any} input @returns {Promise<{ value: AlbumContent } | { problems: Record<string, string> }>} */
  async function clean(input) {
    const problems = {};
    const titleProblem = textProblem(input?.title, 'Enter the Album title.', maxAlbumTitleLength);
    if (titleProblem) problems.title = titleProblem;
    const photos = input?.photos === undefined ? [] : input.photos;
    if (!Array.isArray(photos) || photos.length > maxAlbumPhotos) {
      return { problems: { ...problems, photos: `Send a list of up to ${maxAlbumPhotos} photos.` } };
    }
    const photoIds = photos.map((photo) => photo?.imageId);
    if (photoIds.some((id) => typeof id !== 'string')) {
      return { problems: { ...problems, photos: 'Choose each photo from the image library.' } };
    }
    const found = await images.byIds(photoIds);
    if (photoIds.some((id) => !found.has(id))) problems.photos = 'Choose each photo from the image library.';
    else if (found.size !== photoIds.length) problems.photos = 'Each photo can appear only once in an Album.';
    else {
      for (const [index, { caption }] of photos.entries()) {
        const problem = optionalTextProblem(caption, maxAlbumCaptionLength);
        if (problem) {
          problems.photos = `Photo ${index + 1} caption. ${problem}`;
          break;
        }
      }
    }
    if (Object.keys(problems).length) return { problems };
    return {
      value: {
        title: input.title.trim(),
        photos: photos.map(({ imageId, caption }) => ({ imageId, caption: optionalText(caption) })),
      },
    };
  }

  const collection = createPublishableCollection({ db, table: /** @type {any} */ (albums), clean, pagesShowingIt: ['/gallery'], website });

  /** @param {unknown} content @param {Map<string, Image>} found */
  function details(content, found) {
    const { title, photos } = /** @type {AlbumContent} */ (content);
    return {
      title,
      photos: photos.flatMap(({ imageId, caption }) => {
        const image = found.get(imageId);
        return image ? [{ image, caption }] : [];
      }),
    };
  }

  /** @param {unknown[]} copies */
  const imagesFor = (copies) => images.byIds(/** @type {AlbumContent[]} */ (copies.filter(Boolean))
    .flatMap(({ photos }) => photos.map(({ imageId }) => imageId)));

  /** @param {Row} row @param {Map<string, Image>} found */
  const toAlbum = (row, found) => ({
    id: row.id,
    status: collection.statusOf(row),
    draft: details(row.draft, found),
    published: row.published && details(row.published, found),
  });

  /** @param {import('../publishing/collection.js').Outcome} outcome */
  async function withAlbum(outcome) {
    if (outcome.result !== 'done') return outcome;
    const { row, ...rest } = outcome;
    return { ...rest, item: toAlbum(row, await imagesFor([row.draft, row.published])) };
  }

  return {
    async list() {
      const rows = await collection.list();
      const found = await imagesFor(rows.flatMap(({ draft, published }) => [draft, published]));
      return rows.map((row) => toAlbum(row, found));
    },
    async listPublished() {
      const rows = await collection.listPublished();
      const found = await imagesFor(rows.map(({ published }) => published));
      return rows.map(({ id, published }) => ({ id, kind: 'custom', ...details(published, found) }));
    },
    create: async (input) => withAlbum(await collection.create(input)),
    /** @param {string} id */
    update: async (id, input) => withAlbum(await collection.update(id, input)),
    /** @param {string} id */
    publish: async (id) => withAlbum(await collection.publish(id)),
    /** @param {string} id */
    unpublish: async (id) => withAlbum(await collection.unpublish(id)),
    /** @param {string} id */
    remove: async (id) => withAlbum(await collection.remove(id)),
    reorder: collection.reorder,
    importPublished: collection.importPublished,
  };
}
