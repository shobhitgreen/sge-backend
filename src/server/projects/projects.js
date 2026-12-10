import { sql } from 'drizzle-orm';
import { projects } from '../db/schema.js';
import { createPublishableCollection } from '../publishing/collection.js';
import { createUniqueSlugs } from '../publishing/unique-slugs.js';
import { cleanSeo, describeSeo } from '../seo/fields.js';
import { optionalText, optionalTextProblem, textProblem } from '../validation.js';
import {
  maxCaptionLength, maxDecimals, maxDetailImages, maxFigureLabelLength, maxFigureRows, maxFigureTables, maxKeyFigures,
  maxLocationLength, maxLongTextLength, maxShortTextLength, maxStepTextLength, maxSteps, maxSummaryLength,
  maxTitleLength, maxUnitLength,
} from './limits.js';

/** The website pages showing Projects with these slugs: every page listing Projects, and each Project's own. @param {string[]} slugs */
export const pagesShowingProjects = (slugs) => ['/', '/projects', '/about', '/contact', '/gallery', ...slugs.map((slug) => `/projects/${slug}`)];

/**
 * @typedef {{ label: string, value: number, decimals: number, unit: string }} Figure
 * @typedef {{ title: string, text: string, rows: Figure[], total: Figure | null }} FigureTable
 * @typedef {{ title: string, text: string, noteTitle: string, noteText: string }} Step
 * @typedef {{
 *   title: string, slug: string, status: string, region: string, location: string, summary: string, intro: string, seo?: import('../seo/fields.js').SeoFields,
 *   keyFiguresTitle: string, keyFigures: Figure[], figureTables: FigureTable[], steps: Step[],
 *   galleryTitle: string, galleryText: string,
 *   heroImageId: string | null, coverImageId: string | null, detailImages: { imageId: string, caption: string }[],
 * }} ProjectContent
 * @typedef {import('../images/images.js').Image} Image
 * @typedef {Omit<ProjectContent, 'heroImageId' | 'coverImageId' | 'detailImages'>
 *   & { heroImage: Image | null, coverImage: Image | null, detailImages: { image: Image, caption: string }[] }} ProjectDetails
 * @typedef {{
 *   id: string,
 *   status: import('../publishing/collection.js').PublishStatus,
 *   draft: ProjectDetails,
 *   published: ProjectDetails | null,
 * }} Project
 * @typedef {Pick<ProjectDetails, 'title' | 'slug' | 'status' | 'region' | 'location' | 'summary' | 'coverImage'> & { id: string }} ProjectSummary
 */

/** @param {unknown} input @returns {{ value: Figure } | { problem: string }} */
function cleanFigure(input) {
  const figure = /** @type {any} */ (input);
  const labelProblem = textProblem(figure?.label, 'enter its label', maxFigureLabelLength);
  if (labelProblem) return { problem: labelProblem };
  if (typeof figure.value !== 'number' || !Number.isFinite(figure.value)) return { problem: 'enter its value as a number' };
  const decimals = figure.decimals ?? 0;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > maxDecimals) return { problem: `show 0 to ${maxDecimals} decimal places` };
  const unitProblem = optionalTextProblem(figure.unit, maxUnitLength);
  if (unitProblem) return { problem: `unit: ${unitProblem}` };
  return { value: { label: figure.label.trim(), value: figure.value, decimals, unit: optionalText(figure.unit) } };
}

/**
 * Each item of an optional list through `cleanItem`, naming the item in any problem, such as "Figure 2: …".
 * @template T
 * @param {unknown} input
 * @param {{ name: string, max: number }} limits
 * @param {(item: unknown) => { value: T } | { problem: string }} cleanItem
 * @returns {{ value: T[] } | { problem: string }}
 */
function cleanList(input, { name, max }, cleanItem) {
  const list = input ?? [];
  if (!Array.isArray(list)) return { problem: `Send the ${name.toLowerCase()}s as a list.` };
  if (list.length > max) return { problem: `Use at most ${max}.` };
  const values = [];
  for (const [index, item] of list.entries()) {
    const cleaned = cleanItem(item);
    if ('problem' in cleaned) {
      const problem = cleaned.problem.replace(/\.$/, '');
      return { problem: `${name} ${index + 1}: ${problem.charAt(0).toLowerCase()}${problem.slice(1)}.` };
    }
    values.push(cleaned.value);
  }
  return { value: values };
}

/** @param {unknown} input @returns {{ value: FigureTable } | { problem: string }} */
function cleanFigureTable(input) {
  const table = /** @type {any} */ (input);
  const titleProblem = textProblem(table?.title, 'enter its title', maxShortTextLength);
  if (titleProblem) return { problem: titleProblem };
  const bodyProblem = optionalTextProblem(table.text, maxLongTextLength);
  if (bodyProblem) return { problem: `text: ${bodyProblem}` };
  const rows = cleanList(table.rows, { name: 'Row', max: maxFigureRows }, cleanFigure);
  if ('problem' in rows) return rows;
  const total = table.total == null ? { value: null } : cleanFigure(table.total);
  if ('problem' in total) return { problem: `total: ${total.problem}` };
  return { value: { title: table.title.trim(), text: optionalText(table.text), rows: rows.value, total: total.value } };
}

/** @param {unknown} input @returns {{ value: Step } | { problem: string }} */
function cleanStep(input) {
  const step = /** @type {any} */ (input);
  const problem = textProblem(step?.title, 'enter its title', maxShortTextLength)
    ?? textProblem(step.text, 'enter its text', maxStepTextLength)
    ?? optionalTextProblem(step.noteTitle, maxShortTextLength)
    ?? optionalTextProblem(step.noteText, maxStepTextLength);
  if (problem) return { problem };
  return { value: { title: step.title.trim(), text: step.text.trim(), noteTitle: optionalText(step.noteTitle), noteText: optionalText(step.noteText) } };
}

/**
 * The company's plants and sites, each with its Project Gallery, saved as Drafts until published.
 * @param {{
 *   database: import('../db/client.js').Database,
 *   images: import('../images/images.js').Images,
 *   website: import('../publishing/website.js').WebsiteNotifier,
 *   removeFaqs: (place: string) => Promise<void>,
 * }} dependencies `removeFaqs` deletes a removed Project's FAQs.
 */
export function createProjects({ database: { db }, images, website, removeFaqs }) {
  const slugs = createUniqueSlugs(db, /** @type {any} */ (projects));

  /**
   * @param {any} input
   * @param {string} [id]
   * @returns {Promise<{ value: ProjectContent } | { problems: Record<string, string> }>}
   */
  async function clean(input, id) {
    const problems = {};
    /** @type {Record<string, [string, number]>} */
    const required = {
      title: ['Enter the Project’s title.', maxTitleLength],
      status: ['Enter its status, such as Feeding in progress.', maxShortTextLength],
      location: ['Enter its location.', maxLocationLength],
      summary: ['Summarise the Project.', maxSummaryLength],
    };
    for (const [field, [missing, max]] of Object.entries(required)) {
      const problem = textProblem(input?.[field], missing, max);
      if (problem) problems[field] = problem;
    }
    const optional = { region: maxShortTextLength, intro: maxLongTextLength, keyFiguresTitle: maxShortTextLength, galleryTitle: maxShortTextLength, galleryText: maxLongTextLength };
    for (const [field, max] of Object.entries(optional)) {
      const problem = optionalTextProblem(input?.[field], max);
      if (problem) problems[field] = problem;
    }
    const keyFigures = cleanList(input?.keyFigures, { name: 'Figure', max: maxKeyFigures }, cleanFigure);
    if ('problem' in keyFigures) problems.keyFigures = keyFigures.problem;
    const figureTables = cleanList(input?.figureTables, { name: 'Table', max: maxFigureTables }, cleanFigureTable);
    if ('problem' in figureTables) problems.figureTables = figureTables.problem;
    const steps = cleanList(input?.steps, { name: 'Step', max: maxSteps }, cleanStep);
    if ('problem' in steps) problems.steps = steps.problem;

    const detailImages = cleanList(input?.detailImages, { name: 'Image', max: maxDetailImages }, (item) => {
      const { imageId, caption } = /** @type {any} */ (item) ?? {};
      if (typeof imageId !== 'string') return { problem: 'choose it from the image library' };
      const captionProblem = optionalTextProblem(caption, maxCaptionLength);
      return captionProblem ? { problem: `caption: ${captionProblem}` } : { value: { imageId, caption: optionalText(caption) } };
    });
    const heroImageId = input?.heroImageId ?? null;
    const coverImageId = input?.coverImageId ?? null;
    const wanted = [heroImageId, coverImageId, ...('value' in detailImages ? detailImages.value.map(({ imageId }) => imageId) : [])]
      .filter((imageId) => typeof imageId === 'string');
    const found = await images.byIds(wanted);
    /** @param {unknown} imageId */
    const inLibrary = (imageId) => imageId === null || (typeof imageId === 'string' && found.has(imageId));
    if (!inLibrary(heroImageId)) problems.heroImageId = 'Choose the hero image from the image library.';
    if (!inLibrary(coverImageId)) problems.coverImageId = 'Choose the cover image from the image library.';
    if ('problem' in detailImages) problems.detailImages = detailImages.problem;
    else if (!detailImages.value.every(({ imageId }) => found.has(imageId))) problems.detailImages = 'Choose detail images from the image library.';
    else if (new Set(detailImages.value.map(({ imageId }) => imageId)).size < detailImages.value.length) problems.detailImages = 'Each detail image can appear only once.';

    const titleProblem = problems.title;
    const slug = await slugs.choose(input?.slug, titleProblem ? '' : input.title, id);
    if (slug && 'problem' in slug) problems.slug = slug.problem;
    else if (!slug && !titleProblem) problems.slug = 'Enter a slug.';

    const seo = input?.seo === undefined ? null : await cleanSeo(input.seo, images);
    if (seo && 'problems' in seo) Object.assign(problems, seo.problems);
    if (Object.keys(problems).length) return { problems };
    return {
      value: {
        title: input.title.trim(),
        slug: /** @type {{ slug: string }} */ (slug).slug,
        status: input.status.trim(),
        region: optionalText(input.region),
        location: input.location.trim(),
        summary: input.summary.trim(),
        intro: optionalText(input.intro),
        keyFiguresTitle: optionalText(input.keyFiguresTitle),
        keyFigures: /** @type {{ value: Figure[] }} */ (keyFigures).value,
        figureTables: /** @type {{ value: FigureTable[] }} */ (figureTables).value,
        steps: /** @type {{ value: Step[] }} */ (steps).value,
        galleryTitle: optionalText(input.galleryTitle),
        galleryText: optionalText(input.galleryText),
        heroImageId,
        coverImageId,
        detailImages: /** @type {{ value: ProjectContent['detailImages'] }} */ (detailImages).value,
        ...(seo && 'value' in seo && { seo: seo.value }),
      },
    };
  }

  const collection = createPublishableCollection({
    db,
    table: /** @type {any} */ (projects),
    clean,
    pagesShowingIt: (liveCopies) => pagesShowingProjects(liveCopies.map(({ slug }) => slug)),
    preserveDraftSeo: true,
    website,
  });

  /** @param {import('../publishing/collection.js').Row[]} rows */
  async function imagesFor(rows) {
    const contents = /** @type {ProjectContent[]} */ (rows.flatMap((row) => [row.draft, row.published]).filter(Boolean));
    return images.byIds(contents.flatMap(({ heroImageId, coverImageId, seo, detailImages }) => [
      heroImageId, coverImageId, seo?.imageId, ...detailImages.map(({ imageId }) => imageId),
    ]).filter(Boolean));
  }

  /**
   * Images removed from the library drop out rather than breaking the page.
   * @param {unknown} content
   * @param {Map<string, Image>} found
   * @returns {ProjectDetails}
   */
  function details(content, found) {
    const { heroImageId, coverImageId, detailImages, seo, ...rest } = /** @type {ProjectContent} */ (content);
    return {
      ...rest,
      ...(seo && { seo: describeSeo(seo, found) }),
      heroImage: (heroImageId && found.get(heroImageId)) || null,
      coverImage: (coverImageId && found.get(coverImageId)) || null,
      detailImages: detailImages.filter(({ imageId }) => found.has(imageId)).map(({ imageId, caption }) => ({ image: found.get(imageId), caption })),
    };
  }

  /** @param {import('../publishing/collection.js').Row} row @param {Map<string, Image>} found @returns {Project} */
  const toProject = (row, found) => ({
    id: row.id,
    status: collection.statusOf(row),
    draft: details(row.draft, found),
    published: row.published === null ? null : details(row.published, found),
  });

  /** @param {import('../publishing/collection.js').Row} row @returns {import('../faqs/faqs.js').FaqPlaceDetails} */
  function faqPlaceOf(row) {
    const draft = /** @type {ProjectContent} */ (row.draft);
    const published = /** @type {ProjectContent | null} */ (row.published);
    return { label: `Project: ${draft.title}`, page: `/projects/${draft.slug}`, livePages: published ? [`/projects/${published.slug}`] : [] };
  }

  /** @param {import('../publishing/collection.js').Outcome} outcome */
  async function withProject(outcome) {
    if (outcome.result !== 'done') return outcome;
    const { row, ...rest } = outcome;
    return { ...rest, item: toProject(row, await imagesFor([row])) };
  }

  return {
    async list() {
      const rows = await collection.list();
      const found = await imagesFor(rows);
      return rows.map((row) => toProject(row, found));
    },

    /** @returns {Promise<ProjectSummary[]>} */
    async listPublished() {
      const rows = await collection.listPublished();
      const found = await imagesFor(rows);
      return rows.map((row) => {
        const { title, slug, status, region, location, summary, coverImage } = details(row.published, found);
        return { id: row.id, title, slug, status, region, location, summary, coverImage };
      });
    },

    async listPublishedAlbums() {
      const rows = await collection.listPublished();
      const found = await imagesFor(rows);
      return rows.map(({ id, published }) => {
        const { title, slug, coverImage, heroImage, detailImages } = details(published, found);
        const detailIds = new Set(detailImages.map(({ image }) => image.id));
        /** @type {Map<string, { image: Image, caption: string }>} */
        const photos = new Map();
        for (const image of [coverImage, heroImage]) {
          if (image && !detailIds.has(image.id)) photos.set(image.id, { image, caption: '' });
        }
        return { id, kind: 'project', projectSlug: slug, title, photos: [...photos.values(), ...detailImages] };
      });
    },

    /** @param {string} slug @returns {Promise<({ id: string } & ProjectDetails) | null>} */
    async findPublished(slug) {
      const [row] = await db.select().from(projects).where(sql`${projects.published}->>'slug' = ${slug}`);
      return row ? { id: row.id, ...details(row.published, await imagesFor([row])) } : null;
    },

    /** Each Project's FAQ list, as a place for `createFaqs`. @type {import('../faqs/faqs.js').ItemPlaces} */
    faqPlaces: {
      async find(id) {
        const row = await collection.find(id);
        return row ? faqPlaceOf(row) : null;
      },
      all: async () => (await collection.list()).map((row) => ({ id: row.id, ...faqPlaceOf(row) })),
    },

    create: async (input) => withProject(await collection.create(input)),
    /** @param {string} id */
    update: async (id, input) => withProject(await collection.update(id, input)),
    /** @param {string} id */
    publish: async (id) => withProject(await collection.publish(id)),
    /** @param {string} id */
    unpublish: async (id) => withProject(await collection.unpublish(id)),
    /** @param {string} id */
    async remove(id) {
      const outcome = await collection.remove(id);
      if (outcome.result === 'done') await removeFaqs(`project:${id}`);
      return withProject(outcome);
    },
    /** @param {unknown} ids */
    reorder: (ids) => collection.reorder(ids),
    /** @param {string} importKey @param {ProjectContent} content */
    importPublished: (importKey, content) => collection.importPublished(importKey, content),
    /** @param {string} importKey @returns {Promise<string | undefined>} */
    importedId: async (importKey) => (await collection.findImported(importKey))?.id,
  };
}

/** @typedef {ReturnType<typeof createProjects>} Projects */
