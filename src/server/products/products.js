import { randomUUID } from 'node:crypto';
import { and, eq, inArray, max, ne, sql } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';
import { HttpError } from '../http/errors.js';
import { featuredProducts, productPackInventory, products } from '../db/schema.js';
import { inventoryFor } from './inventory.js';
import { approvedRatingMap } from './reviews.js';
import { cleanPackOptions, cleanProductFields } from './product-fields.js';
import { currentPackPrice } from './prices.js';
import { cleanDescriptionHtml } from './description.js';
import { createPublishableCollection } from '../publishing/collection.js';
import { createUniqueSlugs } from '../publishing/unique-slugs.js';
import { cleanSeo, describeSeo } from '../seo/fields.js';
import { textProblem } from '../validation.js';
import {
  maxBenefitLength, maxBenefits, maxDescriptionLength, maxLinkLabelLength, maxLinkLength, maxPackSizeLabelLength,
  maxPackSizes, maxPricePaise, maxProductImages, maxProductNameLength, productKinds,
} from './limits.js';

const pagesShowingProducts = ['/products'];
export const minimumFeaturedProducts = 3;

/** @param {PackSize[]} packSizes */
const startingPrice = (packSizes) => packSizes.length ? Math.min(...packSizes.map(({ pricePaise }) => pricePaise)) : null;

/** @param {ProductContent} content */
const imageReferences = ({ imageIds, seo, packSizes }) => [
  ...imageIds, ...packSizes.flatMap((pack) => pack.imageId ? [pack.imageId] : []), ...(seo?.imageId ? [seo.imageId] : []),
];

/**
 * @typedef {import('./limits.js').ProductKind} ProductKind
 * @typedef {{ id: string, label: string, pricePaise: number, outOfStock: boolean, gstRateBps?: number, hsnCode?: string,
 * sku?: string, size?: string, color?: string, weight?: string, imageId?: string, mrpPaise?: number,
 * salePricePaise?: number, saleStartsAt?: string, saleEndsAt?: string }} PackSize
 * @typedef {{ label: string, href: string }} Link
 * @typedef {{
 *   name: string, slug: string, description: string, imageIds: string[], benefits: string[], kind: ProductKind,
 *   quotationLink: boolean, learnMore: Link | null, packSizes: PackSize[],
 *   seo?: import('../seo/fields.js').SeoFields, shortDescription?: string, descriptionHtml?: string, sku?: string, codAvailable?: boolean,
 *   brand?: string, category?: string, tags?: string[], relatedProductIds?: string[],
 * }} ProductContent
 * @typedef {import('../images/images.js').Image} Image
 * @typedef {Omit<ProductContent, 'imageIds'> & { images: Image[] }} ProductDetails
 * @typedef {{
 *   id: string,
 *   archivedAt: Date | null,
 *   status: import('../publishing/collection.js').PublishStatus | 'archived',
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
 * @param {PackSize[]} previous
 * @returns {{ value: PackSize[] } | { problem: string }}
 */
function cleanPackSizes(input, kind, previous) {
  const list = input ?? [];
  if (!Array.isArray(list)) return { problem: 'Send the Pack sizes as a list.' };
  if (kind === 'display-only' && list.length) return { problem: 'Display-only Products have no Pack sizes.' };
  if (list.length > maxPackSizes) return { problem: `Use at most ${maxPackSizes} Pack sizes.` };
  const saved = new Map(previous.filter(({ id }) => typeof id === 'string').map((pack) => [pack.id.toLowerCase(), pack]));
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
    const original = saved.get(id.toLowerCase());
    const gstRateBps = Object.hasOwn(packSize, 'gstRateBps') ? packSize.gstRateBps : original?.gstRateBps;
    const hsnCode = Object.hasOwn(packSize, 'hsnCode') ? packSize.hsnCode : original?.hsnCode;
    if (gstRateBps != null && (!Number.isInteger(gstRateBps) || gstRateBps < 0 || gstRateBps > 10000)) {
      return { problem: `${which}: enter a GST rate between 0% and 100%, in basis points.` };
    }
    if (hsnCode != null && (typeof hsnCode !== 'string' || !/^(?:[0-9]{4}|[0-9]{6}|[0-9]{8})$/.test(hsnCode.trim()))) {
      return { problem: `${which}: enter an HSN code of 4, 6, or 8 digits.` };
    }
    const options = cleanPackOptions(packSize, original, pricePaise, maxPricePaise);
    if ('problem' in options) return { problem: `${which}: ${options.problem}` };
    packSizes.push({
      id, label: packSize.label.trim(), pricePaise, outOfStock, ...options.fields,
      ...(gstRateBps != null && { gstRateBps }), ...(hsnCode != null && { hsnCode: hsnCode.trim() }),
    });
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
  async function clean(input, id, store = db) {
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
    const prior = id ? /** @type {ProductContent | undefined} */ ((await collection.find(id))?.draft) : undefined;
    const html = Object.hasOwn(input ?? {}, 'descriptionHtml')
      ? await cleanDescriptionHtml(input.descriptionHtml, images)
      : { html: prior?.description === input?.description?.trim?.() ? prior?.descriptionHtml : undefined };
    if ('problem' in html) problems.description = html.problem;
    const previous = prior?.packSizes ?? [];
    const packSizes = problems.kind ? { value: [] } : cleanPackSizes(input?.packSizes, kind, previous);
    if ('problem' in packSizes) problems.packSizes = packSizes.problem;
    const extra = cleanProductFields(input, prior, problems);
    if (extra.relatedProductIds?.length) {
      const related = await store.select({ id: products.id }).from(products).where(inArray(products.id, extra.relatedProductIds));
      if (extra.relatedProductIds.includes(id) || related.length !== extra.relatedProductIds.length) problems.relatedProductIds = 'Choose existing Products other than this one.';
    }
    if ('value' in packSizes) {
      const imageIds = packSizes.value.flatMap((pack) => pack.imageId ? [pack.imageId] : []);
      if (imageIds.length && (await images.byIds(imageIds)).size !== new Set(imageIds).size) problems.packSizes = 'Choose variant images from the image library.';
      const skus = [extra.sku, ...packSizes.value.map((pack) => pack.sku)].filter(Boolean).map((sku) => sku.toLowerCase());
      if (new Set(skus).size !== skus.length) problems.sku = 'Use a different SKU for each Product and variant.';
      if (skus.length) {
        const matchesSku = (copy) => sql`lower(${copy}->>'sku') in (${sql.join(skus.map((sku) => sql`${sku}`), sql`, `)})
          or exists (select 1 from jsonb_array_elements(coalesce(${copy}->'packSizes', '[]'::jsonb)) as pack
            where lower(pack->>'sku') in (${sql.join(skus.map((sku) => sql`${sku}`), sql`, `)}))`;
        const [existing] = await store.select({ id: products.id }).from(products)
          .where(and(id ? ne(products.id, id) : undefined, sql`(${matchesSku(products.draft)} or ${matchesSku(products.published)})`)).limit(1);
        if (existing) problems.sku = 'A different Product already uses one of these SKUs.';
      }
    }

    const slug = await createUniqueSlugs(store, /** @type {any} */ (products)).choose(input?.slug, nameProblem ? '' : input.name, id);
    if (slug && 'problem' in slug) problems.slug = slug.problem;
    else if (!slug && !nameProblem) problems.slug = 'Enter a slug.';

    const seo = input?.seo === undefined ? null : await cleanSeo(input.seo, images);
    if (seo && 'problems' in seo) Object.assign(problems, seo.problems);
    if (Object.keys(problems).length) return { problems };
    return {
      value: {
        ...extra,
        name: input.name.trim(),
        slug: /** @type {{ slug: string }} */ (slug).slug,
        description: input.description.trim(),
        ...('html' in html && html.html && { descriptionHtml: html.html }),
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
    pagesShowingIt: (copies) => [...pagesShowingProducts, ...copies.map(({ slug }) => `/products/${slug}`)],
    preserveDraftSeo: true,
    website,
  });

  /** @param {import('../publishing/collection.js').Row[]} rows */
  async function imagesFor(rows) {
    const contents = /** @type {ProductContent[]} */ (rows.flatMap((row) => [row.draft, row.published]).filter(Boolean));
    return images.byIds(contents.flatMap(imageReferences));
  }

  /**
   * Images removed from the library drop out rather than breaking the page.
   * @param {unknown} content
   * @param {Map<string, Image>} found
   * @returns {ProductDetails}
   */
  function details(content, found) {
    const { imageIds, seo, ...rest } = /** @type {ProductContent} */ (content);
    return { ...rest, packSizes: rest.packSizes.map((pack) => ({ ...pack, ...(pack.imageId && { image: found.get(pack.imageId) ?? null }) })),
      ...(seo && { seo: describeSeo(seo, found) }), images: imageIds.map((imageId) => found.get(imageId)).filter(Boolean) };
  }

  /** @param {import('../publishing/collection.js').Row} row @param {Map<string, Image>} found @returns {Product} */
  const toProduct = (row, found) => ({
    id: row.id,
    archivedAt: /** @type {{ archivedAt?: Date }} */ (row).archivedAt ?? null,
    status: /** @type {{ archivedAt?: Date }} */ (row).archivedAt ? 'archived' : collection.statusOf(row),
    draft: details(row.draft, found),
    published: row.published === null ? null : details(row.published, found),
  });

  /** @param {import('../publishing/collection.js').Row} row @returns {import('../faqs/faqs.js').FaqPlaceDetails} */
  const faqPlaceOf = (row) => {
    const draft = /** @type {ProductContent} */ (row.draft);
    const live = /** @type {ProductContent | null} */ (row.published);
    const page = `/products/${(live ?? draft).slug}`;
    return { label: `Product: ${draft.name}`, page, livePages: live ? [page] : [] };
  };

  /** @param {import('../publishing/collection.js').Outcome} outcome */
  async function withProduct(outcome) {
    if (outcome.result !== 'done') return outcome;
    const { row, ...rest } = outcome;
    const [found, stock] = await Promise.all([imagesFor([row]), inventoryFor(db, [row.id])]);
    return { ...rest, item: { ...toProduct(row, found), inventory: [...stock.values()] } };
  }

  /** @param {() => Promise<import('../publishing/collection.js').Outcome>} change */
  async function writeProduct(change) {
    try { return await withProduct(await change()); }
    catch (error) {
      if ((error.cause ?? error).constraint !== 'product_identifiers_unique') throw error;
      return { result: /** @type {const} */ ('invalid'), problems: { slug: 'A different Product already uses this slug or SKU.' } };
    }
  }

  return {
    /** Canonical product validation used by normal forms and bulk import previews. @param {unknown} input */
    validate: (input) => clean(input),
    /**
     * Revalidates and creates a complete import in one transaction.
     * @param {{ product: unknown, packs: { inventory: { quantity: number, lowStockThreshold: number, backorder: boolean } | null }[] }[]} entries
     */
    async createBatch(entries, transaction) {
      try {
        const perform = async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext('sge-product-import'))`);
          const cleaned = [];
          for (const entry of entries) {
            const result = await clean(entry.product, undefined, /** @type {any} */ (tx));
            if ('problems' in result) return { result: /** @type {const} */ ('invalid'), problems: result.problems };
            cleaned.push(result.value);
          }
          const [{ last }] = await tx.select({ last: max(products.position) }).from(products);
          const rows = await tx.insert(products).values(cleaned.map((draft, index) => ({
            draft, position: (last ?? -1) + index + 1,
          }))).returning();
          const inventory = [];
          for (const [productIndex, entry] of entries.entries()) {
            for (const [packIndex, source] of entry.packs.entries()) {
              if (!source.inventory) continue;
              inventory.push({
                productId: rows[productIndex].id,
                packSizeId: cleaned[productIndex].packSizes[packIndex].id,
                quantity: source.inventory.quantity,
                lowStockThreshold: source.inventory.lowStockThreshold,
                backorder: source.inventory.backorder,
              });
            }
          }
          if (inventory.length) await tx.insert(productPackInventory).values(inventory);
          return { result: /** @type {const} */ ('done'), rows };
        };
        const outcome = transaction ? await perform(transaction) : await db.transaction(perform);
        if (outcome.result !== 'done') return outcome;
        if (transaction) return outcome;
        const items = [];
        for (const row of outcome.rows) {
          const detailed = await withProduct({ result: 'done', row });
          if (detailed.result === 'done') items.push(detailed.item);
        }
        return { result: /** @type {const} */ ('done'), items };
      } catch (failure) {
        if ((failure.cause ?? failure).constraint === 'product_identifiers_unique') {
          return { result: /** @type {const} */ ('invalid'), problems: { slug: 'A different Product already uses one of these slugs or SKUs.' } };
        }
        throw failure;
      }
    },
    /** @param {string} id */
    async read(id) {
      const row = await collection.find(id);
      if (!row) return null;
      const outcome = await withProduct({ result: 'done', row });
      return outcome.result === 'done' ? outcome.item : null;
    },
    async list() {
      const rows = await collection.list();
      const found = await imagesFor(rows);
      const stock = await inventoryFor(db, rows.map(({ id }) => id));
      return rows.map((row) => ({ ...toProduct(row, found), inventory: [...stock.values()].filter(({ productId }) => productId === row.id) }));
    },

    async listPublished() {
      const rows = await collection.listPublished();
      const stock = await inventoryFor(db, rows.map(({ id }) => id));
      return rows.map(({ id, published }) => {
        const { name, slug, description, shortDescription, packSizes } = /** @type {ProductContent} */ (published);
        const firstParagraph = shortDescription || description.split(/\r?\n[ \t]*\r?\n/, 1)[0].replace(/\s+/g, ' ').trim();
        const packs = packSizes.map((pack) => livePack(id, pack, stock));
        const characters = Array.from(firstParagraph);
        const summary = characters.length <= 240 ? firstParagraph : characters.slice(0, 239).join('').trimEnd() + '…';
        return {
          id, name, slug, description: summary,
          pricePaise: startingPrice(packs),
          packSizes: packs.map(({ id, label, pricePaise, outOfStock }) => ({ id, label, pricePaise, outOfStock })),
        };
      });
    },

    /**
     * Published catalogue cards. Prices are effective paise from `currentPackPrice`.
     * `pageSize` is internal: the public route always uses the default page of 12.
     * Approved ratings are loaded in one query. A product with no approved reviews has a null average and a count of zero.
     * @param {{ q?: string, category?: string, brand?: string, available?: boolean, minimum?: number, maximum?: number, sort?: string, page?: number, pageSize?: number, ids?: string[], minimumRating?: number }} [filter]
     */
    async catalogue(filter = {}) {
      const rows = await collection.listPublished();
      const [inventory, ratings] = await Promise.all([
        inventoryFor(db, rows.map(({ id }) => id)),
        approvedRatingMap(db, rows.map(({ id }) => id)),
      ]);
      const idOrder = filter.ids ? new Map(filter.ids.map((id, index) => [id.toLowerCase(), index])) : null;
      const all = rows.map(({ id, published }) => {
        const product = /** @type {ProductContent} */ (published);
        const packs = product.packSizes.map((pack) => livePack(id, pack, inventory));
        const pricePaise = startingPrice(packs);
        const lowest = packs.find((pack) => pack.pricePaise === pricePaise);
        return {
          id, slug: product.slug, name: product.name, brand: product.brand, category: product.category, kind: product.kind,
          description: product.shortDescription || product.description.split(/\r?\n\s*\r?\n/, 1)[0].slice(0, 240),
          imageId: product.imageIds[0], pricePaise, mrpPaise: lowest?.mrpPaise, discountPercent: lowest ? lowest.discountPercent : undefined,
          available: product.codAvailable !== false && packs.some((pack) => !pack.outOfStock),
          packSizes: packs.map(({ id: packId, label, pricePaise: packPrice, outOfStock }) => ({ id: packId, label, pricePaise: packPrice, outOfStock })),
          rating: ratings.get(id) ?? { average: null, count: 0 },
          search: [product.name, product.brand, product.category, product.sku, ...(product.tags ?? [])].join(' ').toLowerCase(),
        };
      });
      const categories = [...new Set(all.map((item) => item.category).filter(Boolean))].sort();
      const brands = [...new Set(all.map((item) => item.brand).filter(Boolean))].sort();
      const q = filter.q?.trim().toLowerCase();
      const matches = all.filter((item) => (!idOrder || idOrder.has(item.id.toLowerCase()))
        && (!q || item.search.includes(q)) && (!filter.category || item.category === filter.category)
        && (!filter.brand || item.brand === filter.brand)
        && (filter.available == null || item.available === filter.available)
        && (filter.minimum == null || (item.pricePaise != null && item.pricePaise >= filter.minimum))
        && (filter.maximum == null || (item.pricePaise != null && item.pricePaise <= filter.maximum))
        && !(filter.minimumRating && !(item.rating.count > 0 && item.rating.average >= filter.minimumRating)));
      const byId = (a, b) => a.id.localeCompare(b.id);
      if (idOrder && !filter.sort) matches.sort((a, b) => idOrder.get(a.id.toLowerCase()) - idOrder.get(b.id.toLowerCase()) || byId(a, b));
      if (filter.sort === 'name') matches.sort((a, b) => a.name.localeCompare(b.name) || byId(a, b));
      if (filter.sort === 'price-asc' || filter.sort === 'price-desc') {
        const direction = filter.sort === 'price-asc' ? 1 : -1;
        matches.sort((a, b) => {
          if (a.pricePaise == null && b.pricePaise == null) return byId(a, b);
          if (a.pricePaise == null) return 1;
          if (b.pricePaise == null) return -1;
          return (a.pricePaise - b.pricePaise) * direction || byId(a, b);
        });
      }
      if (filter.sort === 'rating') {
        matches.sort((a, b) => {
          if (a.rating.count === 0 && b.rating.count === 0) return byId(a, b);
          if (a.rating.count === 0) return 1;
          if (b.rating.count === 0) return -1;
          return b.rating.average - a.rating.average || b.rating.count - a.rating.count || byId(a, b);
        });
      }
      const pageSize = filter.pageSize ?? 12;
      const total = matches.length;
      const pages = Math.max(1, Math.ceil(total / pageSize));
      const page = filter.page ?? 1;
      if (!Number.isInteger(page) || page < 1 || page > pages) {
        throw new HttpError(400, 'invalid-input', 'Check the catalogue filters.', { page: 'Choose a page that exists.' });
      }
      const visible = matches.slice((page - 1) * pageSize, page * pageSize);
      const photos = await images.byIds(visible.flatMap(({ imageId }) => imageId ? [imageId] : []));
      return { products: visible.map(({ search, imageId, ...item }) => ({ ...item, image: photos.get(imageId) ?? null })),
        total, page, pages, categories, brands };
    },

    /** Published cards in the staff-selected order, omitting anything unpublished, archived, or removed. @param {string[]} ids */
    async publishedByIds(ids) {
      if (!ids.length) return [];
      const { products: cards } = await this.catalogue({ ids, page: 1, pageSize: ids.length });
      return cards;
    },

    async featuredIds() {
      const selected = await db.select({ productId: featuredProducts.productId }).from(featuredProducts)
        .orderBy(featuredProducts.position);
      return selected.map(({ productId }) => productId);
    },

    /** Replaces the ordered homepage selection. Draft products remain selected but are omitted from the public API until published. */
    async setFeatured(ids) {
      if (!Array.isArray(ids) || ids.length < minimumFeaturedProducts || !ids.every(isUuid) || new Set(ids.map((id) => id.toLowerCase())).size !== ids.length) {
        return { result: /** @type {const} */ ('invalid'), problems: { featuredProductIds: `Choose at least ${minimumFeaturedProducts} different Products.` } };
      }
      if (ids.length) {
        const found = await db.select({ id: products.id }).from(products)
          .where(and(inArray(products.id, ids), sql`${products.archivedAt} is null`));
        if (found.length !== ids.length) {
          return { result: /** @type {const} */ ('invalid'), problems: { featuredProductIds: 'Choose Products that have not been archived.' } };
        }
      }
      await db.transaction(async (tx) => {
        await tx.delete(featuredProducts);
        if (ids.length) await tx.insert(featuredProducts).values(ids.map((productId, position) => ({ productId, position })));
      });
      return {
        result: /** @type {const} */ ('done'),
        ids,
        website: await website.refresh(['/']),
      };
    },

    async listFeaturedPublished() {
      return this.publishedByIds(await this.featuredIds());
    },

    /** @param {string} slug @returns {Promise<(PublicProduct & { pricePaise: number | null }) | null>} */
    async findPublished(slug) {
      const [row] = await db.select().from(products).where(sql`${products.published}->>'slug' = ${slug}`).limit(1);
      if (!row) return null;
      const published = /** @type {ProductContent} */ (row.published);
      const [found, stock] = await Promise.all([images.byIds(imageReferences(published)), inventoryFor(db, [row.id])]);
      const product = details(published, found);
      const packSizes = product.packSizes.map((pack) => livePack(row.id, pack, stock));
      return { id: row.id, ...product, packSizes, pricePaise: startingPrice(packSizes) };
    },

    create: (input) => writeProduct(() => collection.create(input)),
    /** @param {string} id */
    update: (id, input) => writeProduct(() => collection.update(id, input)),
    /** @param {string} id */
    publish: async (id) => withProduct(await collection.publish(id, { archivedAt: null })),
    /** @param {string} id */
    unpublish: async (id) => withProduct(await collection.unpublish(id)),
    /** @param {string} id */
    async archive(id) {
      if (!isUuid(id)) return { result: /** @type {const} */ ('not-found') };
      const [row] = await db.update(products).set({ archivedAt: new Date(), published: null, publishedAt: null, updatedAt: new Date() })
        .where(eq(products.id, id)).returning();
      if (!row) return { result: /** @type {const} */ ('not-found') };
      return withProduct({ result: 'done', row, website: await website.refresh(pagesShowingProducts) });
    },
    /** @param {string} id @param {string} packSizeId @param {any} input */
    async setInventory(id, packSizeId, input) {
      if (!isUuid(id) || !isUuid(packSizeId)) return null;
      const { quantity, lowStockThreshold = 0, backorder = false } = input ?? {};
      if (![quantity, lowStockThreshold].every((n) => Number.isInteger(n) && n >= 0 && n <= 1000000000) || typeof backorder !== 'boolean') return false;
      return db.transaction(async (tx) => {
        const [row] = await tx.select().from(products).where(eq(products.id, id)).for('update');
        if (!row || ![row.draft, row.published].some((content) => /** @type {ProductContent | null} */ (content)?.packSizes.some((pack) => pack.id === packSizeId))) return null;
        const values = { quantity, lowStockThreshold, backorder };
        const [updated] = await tx.insert(productPackInventory).values({ productId: id, packSizeId, ...values })
          .onConflictDoUpdate({ target: [productPackInventory.productId, productPackInventory.packSizeId], set: values }).returning();
        return updated;
      });
    },
    /** @param {string} id @param {string} packSizeId @param {number} pricePaise */
    async setPrice(id, packSizeId, pricePaise) {
      if (!isUuid(id) || !isUuid(packSizeId)) return { result: /** @type {const} */ ('not-found') };
      if (!Number.isInteger(pricePaise) || pricePaise <= 0 || pricePaise > maxPricePaise) {
        return { result: /** @type {const} */ ('invalid'), problems: { price: 'Enter a valid price in rupees.' } };
      }
      const changed = await db.transaction(async (tx) => {
        const [row] = await tx.select().from(products).where(eq(products.id, id)).for('update');
        const draft = /** @type {ProductContent | undefined} */ (row?.draft);
        const live = /** @type {ProductContent | null} */ (row?.published ?? null);
        const packs = [draft, live].flatMap((copy) => copy?.packSizes.filter((pack) => pack.id === packSizeId) ?? []);
        if (!packs.length) return { result: /** @type {const} */ ('not-found') };
        if (packs.some((pack) => (pack.mrpPaise != null && pack.mrpPaise < pricePaise) || (pack.salePricePaise != null && pack.salePricePaise > pricePaise))) {
          return { result: /** @type {const} */ ('invalid'), problems: { price: 'The new price must be between the sale price and MRP. Edit the Product to change those together.' } };
        }
        const applyPrice = (copy) => copy && { ...copy, packSizes: copy.packSizes.map((pack) => pack.id === packSizeId ? { ...pack, pricePaise } : pack) };
        const [updated] = await tx.update(products).set({ draft: applyPrice(draft), published: applyPrice(live), updatedAt: new Date() })
          .where(eq(products.id, id)).returning();
        return { result: /** @type {const} */ ('done'), row: updated };
      });
      if (changed.result !== 'done') return changed;
      const outcome = await withProduct(changed);
      return changed.row.published ? { ...outcome, website: await website.refresh(pagesShowingProducts) } : outcome;
    },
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

/** @param {string} id @param {PackSize} pack @param {Awaited<ReturnType<typeof inventoryFor>>} stock */
function livePack(id, pack, stock) {
  const inventory = stock.get(id + ':' + pack.id);
  return { ...pack, ...currentPackPrice(pack), outOfStock: pack.outOfStock || Boolean(inventory && inventory.quantity <= 0 && !inventory.backorder) };
}

/** @typedef {ReturnType<typeof createProducts>} Products */
