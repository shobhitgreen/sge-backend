import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';
import { products } from '../db/schema.js';
import { createPublishableCollection } from '../publishing/collection.js';
import { createUniqueSlugs } from '../publishing/unique-slugs.js';
import { cleanSeo, describeSeo } from '../seo/fields.js';
import { textProblem } from '../validation.js';
import {
  maxBenefitLength, maxBenefits, maxDescriptionLength, maxLinkLabelLength, maxLinkLength, maxPackSizeLabelLength,
  maxPackSizes, maxPricePaise, maxProductImages, maxProductNameLength, productKinds,
} from './limits.js';

const pagesShowingProducts = ['/products'];

/**
 * @typedef {import('./limits.js').ProductKind} ProductKind
 * @typedef {{ id: string, label: string, pricePaise: number, outOfStock: boolean }} PackSize
 * @typedef {{ label: string, href: string }} Link
 * @typedef {{
 *   name: string, slug: string, description: string, imageIds: string[], benefits: string[], kind: ProductKind,
 *   quotationLink: boolean, learnMore: Link | null, packSizes: PackSize[],
 *   seo?: import('../seo/fields.js').SeoFields,
 * }} ProductContent
 * @typedef {import('../images/images.js').Image} Image
 * @typedef {Omit<ProductContent, 'imageIds'> & { images: Image[] }} ProductDetails
 * @typedef {{
 *   id: string,
 *   status: import('../publishing/collection.js').PublishStatus,
 *   draft: ProductDetails,
 *   published: ProductDetails | null,
 * }} Product
 * @typedef {{ id: string } & ProductDetails} PublicProduct
 */

/** @param {unknown} href */
const isSafeLink = (href) => typeof href === 'string'
  && href.length <= maxLinkLength
  && (/^\/(?!\/)/.test(href) || /^https?:\/\/[^\s]+$/.test(href));

/**
 * @param {unknown} input
 * @returns {{ value: Link | null } | { problem: string }}
 */
function cleanLink(input) {
  if (input === null || input === undefined) return { value: null };
  const { label, href } = /** @type {any} */ (input);
  const labelProblem = textProblem(label, 'Enter the link text.', maxLinkLabelLength);
  if (labelProblem) return { problem: labelProblem };
  if (!isSafeLink(typeof href === 'string' ? href.trim() : href)) {
    return { problem: 'Enter a website address starting with / or https://.' };
  }
  return { value: { label: label.trim(), href: href.trim() } };
}

/**
 * @param {unknown} input
 * @param {ProductKind} kind
 * @returns {{ value: PackSize[] } | { problem: string }}
 */
function cleanPackSizes(input, kind) {
  const list = input ?? [];
  if (!Array.isArray(list)) return { problem: 'Send the Pack sizes as a list.' };
  if (kind === 'display-only' && list.length) return { problem: 'Display-only Products have no Pack sizes.' };
  if (list.length > maxPackSizes) return { problem: `Use at most ${maxPackSizes} Pack sizes.` };
  const packSizes = [];
  for (const [index, packSize] of list.entries()) {
    const which = `Pack size ${index + 1}`;
    const labelProblem = textProblem(packSize?.label, 'enter its label.', maxPackSizeLabelLength);
    if (labelProblem) return { problem: `${which}: ${labelProblem.charAt(0).toLowerCase()}${labelProblem.slice(1)}` };
    const { pricePaise } = packSize;
    if (!Number.isInteger(pricePaise) || pricePaise <= 0 || pricePaise > maxPricePaise) {
      return { problem: `${which}: enter a price above zero, in whole paise, of at most ₹1 crore.` };
    }
    const outOfStock = packSize.outOfStock ?? false;
    if (typeof outOfStock !== 'boolean') return { problem: `${which}: say whether it is Out of stock.` };
    const id = typeof packSize.id === 'string' && packSize.id.length === 36 && isUuid(packSize.id) ? packSize.id : randomUUID();
    packSizes.push({ id, label: packSize.label.trim(), pricePaise, outOfStock });
  }
  const labels = new Set(packSizes.map(({ label }) => label.toLowerCase()));
  if (labels.size < packSizes.length) return { problem: 'Give each Pack size a different label.' };
  if (new Set(packSizes.map(({ id }) => id.toLowerCase())).size < packSizes.length) return { problem: 'Each Pack size can appear only once.' };
  return { value: packSizes };
}

/** @param {unknown} input @returns {{ value: string[] } | { problem: string }} */
function cleanBenefits(input) {
  const list = input ?? [];
  if (!Array.isArray(list) || !list.every((benefit) => typeof benefit === 'string')) return { problem: 'Send the benefits as a list of text.' };
  const benefits = list.map((benefit) => benefit.trim()).filter(Boolean);
  if (benefits.length > maxBenefits) return { problem: `Use at most ${maxBenefits} benefits and specifications.` };
  if (benefits.some((benefit) => benefit.length > maxBenefitLength)) return { problem: `Keep each one to at most ${maxBenefitLength} characters.` };
  return { value: benefits };
}

/**
 * The Products page's items: Orderable ones with their Pack sizes, and Display-only ones shown for information.
 * @param {{
 *   database: import('../db/client.js').Database,
 *   images: import('../images/images.js').Images,
 *   website: import('../publishing/website.js').WebsiteNotifier,
 *   removeFaqs: (place: string) => Promise<void>,
 * }} dependencies `removeFaqs` deletes a removed Product's FAQs.
 */
export function createProducts({ database: { db }, images, website, removeFaqs }) {
  const slugs = createUniqueSlugs(db, /** @type {any} */ (products));

  /** @param {unknown} input @returns {Promise<{ value: string[] } | { problem: string }>} */
  async function cleanImageIds(input) {
    const ids = input ?? [];
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) return { problem: 'Choose images from the image library.' };
    if (ids.length > maxProductImages) return { problem: `Use at most ${maxProductImages} images.` };
    if (new Set(ids).size < ids.length) return { problem: 'Each image can appear only once.' };
    const found = await images.byIds(ids);
    if (!ids.every((id) => found.has(id))) return { problem: 'Choose images from the image library.' };
    return { value: ids };
  }

  /**
   * @param {any} input
   * @param {string} [id]
   * @returns {Promise<{ value: ProductContent } | { problems: Record<string, string> }>}
   */
  async function clean(input, id) {
    const problems = {};
    const nameProblem = textProblem(input?.name, 'Enter the Product’s name.', maxProductNameLength);
    if (nameProblem) problems.name = nameProblem;
    const descriptionProblem = textProblem(input?.description, 'Describe the Product.', maxDescriptionLength);
    if (descriptionProblem) problems.description = descriptionProblem;
    const kind = input?.kind;
    if (!Object.hasOwn(productKinds, kind)) problems.kind = 'Choose whether the Product is Orderable or Display-only.';
    const quotationLink = input?.quotationLink ?? false;
    if (typeof quotationLink !== 'boolean') problems.quotationLink = 'Say whether to show the quotation link.';

    const imageIds = await cleanImageIds(input?.imageIds);
    if ('problem' in imageIds) problems.imageIds = imageIds.problem;
    const benefits = cleanBenefits(input?.benefits);
    if ('problem' in benefits) problems.benefits = benefits.problem;
    const learnMore = cleanLink(input?.learnMore);
    if ('problem' in learnMore) problems.learnMore = learnMore.problem;
    const packSizes = problems.kind ? { value: [] } : cleanPackSizes(input?.packSizes, kind);
    if ('problem' in packSizes) problems.packSizes = packSizes.problem;

    const slug = await slugs.choose(input?.slug, nameProblem ? '' : input.name, id);
    if (slug && 'problem' in slug) problems.slug = slug.problem;
    else if (!slug && !nameProblem) problems.slug = 'Enter a slug.';

    const seo = input?.seo === undefined ? null : await cleanSeo(input.seo, images);
    if (seo && 'problems' in seo) Object.assign(problems, seo.problems);
    if (Object.keys(problems).length) return { problems };
    return {
      value: {
        name: input.name.trim(),
        slug: /** @type {{ slug: string }} */ (slug).slug,
        description: input.description.trim(),
        imageIds: /** @type {{ value: string[] }} */ (imageIds).value,
        benefits: /** @type {{ value: string[] }} */ (benefits).value,
        kind,
        quotationLink: kind === 'display-only' && quotationLink,
        learnMore: /** @type {{ value: Link | null }} */ (learnMore).value,
        packSizes: /** @type {{ value: PackSize[] }} */ (packSizes).value,
        ...(seo && 'value' in seo && { seo: seo.value }),
      },
    };
  }

  const collection = createPublishableCollection({
    db,
    table: /** @type {any} */ (products),
    clean,
    pagesShowingIt: (copies) => [...pagesShowingProducts, ...copies.filter(({ seo }) => seo).map(({ slug }) => `/products/${slug}`)],
    preserveDraftSeo: true,
    website,
  });

  /** @param {import('../publishing/collection.js').Row[]} rows */
  async function imagesFor(rows) {
    const contents = /** @type {ProductContent[]} */ (rows.flatMap((row) => [row.draft, row.published]).filter(Boolean));
    return images.byIds(contents.flatMap(({ imageIds, seo }) => seo?.imageId ? [...imageIds, seo.imageId] : imageIds));
  }

  /**
   * Images removed from the library drop out rather than breaking the page.
   * @param {unknown} content
   * @param {Map<string, Image>} found
   * @returns {ProductDetails}
   */
  function details(content, found) {
    const { imageIds, seo, ...rest } = /** @type {ProductContent} */ (content);
    return { ...rest, ...(seo && { seo: describeSeo(seo, found) }), images: imageIds.map((imageId) => found.get(imageId)).filter(Boolean) };
  }

  /** @param {import('../publishing/collection.js').Row} row @param {Map<string, Image>} found @returns {Product} */
  const toProduct = (row, found) => ({
    id: row.id,
    status: collection.statusOf(row),
    draft: details(row.draft, found),
    published: row.published === null ? null : details(row.published, found),
  });

  /** @param {import('../publishing/collection.js').Row} row @returns {import('../faqs/faqs.js').FaqPlaceDetails} */
  const faqPlaceOf = (row) => ({
    label: `Product: ${/** @type {ProductContent} */ (row.draft).name}`,
    page: '/products',
    livePages: row.published ? pagesShowingProducts : [],
  });

  /** @param {import('../publishing/collection.js').Outcome} outcome */
  async function withProduct(outcome) {
    if (outcome.result !== 'done') return outcome;
    const { row, ...rest } = outcome;
    return { ...rest, item: toProduct(row, await imagesFor([row])) };
  }

  return {
    async list() {
      const rows = await collection.list();
      const found = await imagesFor(rows);
      return rows.map((row) => toProduct(row, found));
    },

    /** @returns {Promise<PublicProduct[]>} */
    async listPublished() {
      const rows = await collection.listPublished();
      const found = await imagesFor(rows);
      return rows.map((row) => ({ id: row.id, ...details(row.published, found) }));
    },

    create: async (input) => withProduct(await collection.create(input)),
    /** @param {string} id */
    update: async (id, input) => withProduct(await collection.update(id, input)),
    /** @param {string} id */
    publish: async (id) => withProduct(await collection.publish(id)),
    /** @param {string} id */
    unpublish: async (id) => withProduct(await collection.unpublish(id)),
    /** @param {string} id */
    async remove(id) {
      const outcome = await collection.remove(id);
      if (outcome.result === 'done') await removeFaqs(`product:${id}`);
      return withProduct(outcome);
    },

    /** Each Product's FAQ list, as a place for `createFaqs`. @type {import('../faqs/faqs.js').ItemPlaces} */
    faqPlaces: {
      async find(id) {
        const row = await collection.find(id);
        return row ? faqPlaceOf(row) : null;
      },
      all: async () => (await collection.list()).map((row) => ({ id: row.id, ...faqPlaceOf(row) })),
    },
    /** @param {unknown} ids */
    reorder: (ids) => collection.reorder(ids),
    /** @param {string} importKey @param {ProductContent} content */
    importPublished: (importKey, content) => collection.importPublished(importKey, content),

    /**
     * Marks a Pack size Out of stock or back in stock in both the Draft and the live copy, so availability changes
     * on the website at once without publishing other edits.
     * @param {string} id
     * @param {string} packSizeId
     * @param {unknown} outOfStock
     */
    async setOutOfStock(id, packSizeId, outOfStock) {
      if (typeof outOfStock !== 'boolean') {
        return { result: /** @type {const} */ ('invalid'), problems: { outOfStock: 'Say whether the Pack size is Out of stock.' } };
      }
      if (!isUuid(id) || !isUuid(packSizeId)) return { result: /** @type {const} */ ('not-found') };
      const changed = await db.transaction(async (tx) => {
        const [row] = await tx.select().from(products).where(eq(products.id, id)).for('update');
        /** @param {unknown} content */
        const has = (content) => /** @type {ProductContent | null} */ (content)?.packSizes.some((packSize) => packSize.id === packSizeId);
        if (!row || !(has(row.draft) || has(row.published))) return null;
        /** @param {unknown} content */
        const marked = (content) => content && {
          .../** @type {ProductContent} */ (content),
          packSizes: /** @type {ProductContent} */ (content).packSizes
            .map((packSize) => (packSize.id === packSizeId ? { ...packSize, outOfStock } : packSize)),
        };
        const [updated] = await tx.update(products)
          .set({ draft: marked(row.draft), published: marked(row.published), updatedAt: new Date() })
          .where(eq(products.id, id))
          .returning();
        return { updated, live: has(row.published) };
      });
      if (!changed) return { result: /** @type {const} */ ('not-found') };
      const outcome = await withProduct({ result: 'done', row: changed.updated });
      return changed.live ? { ...outcome, website: await website.refresh(pagesShowingProducts) } : outcome;
    },
  };
}

/** @typedef {ReturnType<typeof createProducts>} Products */
