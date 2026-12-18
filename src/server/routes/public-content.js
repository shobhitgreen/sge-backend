import { Router } from 'express';
import { isUuid } from '../db/ids.js';
import { HttpError } from '../http/errors.js';
import { maxCatalogueIds, maxPricePaise } from '../products/limits.js';
import { slugFormProblem } from '../publishing/slugs.js';
import { reviewListQuery } from './product-reviews.js';

const catalogueSorts = new Set(['name', 'price-asc', 'price-desc', 'rating']);

/** @param {Record<string, string>} fields */
function catalogueProblem(fields) {
  throw new HttpError(400, 'invalid-input', 'Check the catalogue filters.', fields);
}

/** @param {Record<string, unknown>} query @param {string} key @param {Record<string, string>} fields */
function oneValue(query, key, fields) {
  if (!Object.hasOwn(query, key)) return undefined;
  const value = query[key];
  if (typeof value !== 'string') {
    fields[key] = 'Send this filter once.';
    return undefined;
  }
  return value;
}

/**
 * Reads the catalogue query from the raw URL so a repeated key stays a list.
 * The default query parser keeps only the last value.
 * @param {string} originalUrl
 * @returns {Record<string, unknown>}
 */
function catalogueParameters(originalUrl) {
  const search = originalUrl.includes('?') ? originalUrl.slice(originalUrl.indexOf('?') + 1) : '';
  const params = new URLSearchParams(search);
  /** @type {Record<string, unknown>} */
  const query = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    query[key] = values.length > 1 ? values : values[0];
  }
  return query;
}

/**
 * Search, category, brand, availability, price in paise, sort, and page.
 * `ids` is a separate list of at most {@link maxCatalogueIds} complete product IDs.
 * `rating` is the minimum approved average, from 1 to 5. Products with no approved reviews are excluded.
 * @param {Record<string, unknown>} query
 */
export function catalogueQuery(query) {
  /** @type {Record<string, string>} */
  const fields = {};
  const text = (key, max) => {
    const value = oneValue(query, key, fields);
    if (value === undefined) return undefined;
    if (value.length > max) fields[key] = `Keep this to ${max} characters.`;
    return value;
  };
  const q = text('q', 240)?.trim();
  const category = text('category', 100)?.trim();
  const brand = text('brand', 100)?.trim();
  if (category === '') fields.category = 'Enter a category.';
  if (brand === '') fields.brand = 'Enter a brand.';
  const availableText = oneValue(query, 'available', fields);
  if (availableText !== undefined && availableText !== '0' && availableText !== '1') {
    fields.available = 'Use 1 for available products or 0 for unavailable products.';
  }
  const paise = (key) => {
    const value = oneValue(query, key, fields);
    if (value === undefined) return undefined;
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > maxPricePaise) {
      fields[key] = 'Enter a whole number of paise.';
      return undefined;
    }
    return Number(value);
  };
  const minimum = paise('min');
  const maximum = paise('max');
  if (minimum != null && maximum != null && minimum > maximum) {
    fields.min = 'The minimum price cannot be above the maximum.';
    fields.max = 'The maximum price cannot be below the minimum.';
  }
  const sort = text('sort', 32);
  if (sort !== undefined && !catalogueSorts.has(sort)) fields.sort = 'Sort by name, price-asc, price-desc, or rating.';
  const ratingText = oneValue(query, 'rating', fields);
  /** @type {number | undefined} */
  let minimumRating;
  if (ratingText !== undefined && !/^[1-5]$/.test(ratingText)) fields.rating = 'Choose a minimum rating from 1 to 5.';
  else if (ratingText !== undefined) minimumRating = Number(ratingText);
  const pageText = oneValue(query, 'page', fields);
  let page = 1;
  if (pageText !== undefined && !/^[1-9]\d*$/.test(pageText)) fields.page = 'Enter a page number of 1 or more.';
  else if (pageText !== undefined) {
    page = Number(pageText);
    if (!Number.isSafeInteger(page)) fields.page = 'Enter a page number of 1 or more.';
  }
  const idsText = oneValue(query, 'ids', fields);
  /** @type {string[] | undefined} */
  let ids;
  if (typeof idsText === 'string') {
    const parts = idsText.split(',');
    if (parts.length > maxCatalogueIds) fields.ids = `Send at most ${maxCatalogueIds} product IDs.`;
    else {
      const parsed = parts.map((part) => part.trim().toLowerCase());
      if (parsed.some((id) => !isUuid(id))) fields.ids = 'Send complete product IDs separated by commas.';
      else if (new Set(parsed).size !== parsed.length) fields.ids = 'Each product ID can appear only once.';
      else ids = parsed;
    }
  }
  if (Object.keys(fields).length) catalogueProblem(fields);
  return {
    ...(q && { q }), ...(category && { category }), ...(brand && { brand }),
    ...(availableText === '1' ? { available: true } : availableText === '0' ? { available: false } : {}),
    ...(minimum != null && { minimum }), ...(maximum != null && { maximum }),
    ...(sort && { sort }), ...(minimumRating && { minimumRating }), page, ...(ids && { ids }),
  };
}

/**
 * Published content for the website. Anyone can read it, so it must never include Drafts.
 * @param {import('../content.js').Content} content
 * @param {import('../blog/comments.js').BlogComments} blogComments
 * @param {import('../products/reviews.js').ProductReviews} reviews
 */
export function publicContentRoutes({ teamMembers, faqs, products, projects, albums, blog }, blogComments, reviews) {
  const router = Router();
  router.use((request, response, next) => {
    response.set('cache-control', 'no-store');
    next();
  });

  /** @param {string} place */
  const publishedFaqsIn = async (place) => (await faqs.find(place))?.listPublished() ?? [];

  router.get('/team-members', async (request, response) => {
    response.json({ teamMembers: await teamMembers.listPublished() });
  });

  router.get('/products', async (request, response) => {
    response.json({ products: await products.listPublished() });
  });

  router.get('/featured-products', async (request, response) => {
    response.json({ products: await products.listFeaturedPublished() });
  });

  router.get('/catalogue', async (request, response) => {
    response.json(await products.catalogue(catalogueQuery(catalogueParameters(request.originalUrl))));
  });

  router.get('/productDetails/:slug', async (request, response) => {
    const { slug } = request.params;
    const product = slugFormProblem(slug) ? null : await products.findPublished(slug);
    if (!product) throw new HttpError(404, 'not-found', 'There is no such Product.');
    const listed = reviewListQuery({ sort: request.query.reviewSort, page: request.query.reviewPage });
    const [faqs, relatedProducts, reviewPage] = await Promise.all([
      publishedFaqsIn(`product:${product.id}`),
      products.publishedByIds(product.relatedProductIds ?? []),
      reviews.listPublic(product.id, listed),
    ]);
    response.json({
      product: {
        ...product, longDescription: product.description, faqs, relatedProducts,
        reviews: reviewPage.reviews, reviewSummary: reviewPage.reviewSummary,
      },
    });
  });

  router.get('/projects', async (request, response) => {
    response.json({ projects: await projects.listPublished() });
  });

  router.get('/projects/:slug', async (request, response) => {
    const project = await projects.findPublished(request.params.slug);
    if (!project) throw new HttpError(404, 'not-found', 'There is no such Project.');
    response.json({ project: { ...project, faqs: await publishedFaqsIn(`project:${project.id}`) } });
  });

  router.get('/albums', async (request, response) => {
    const [projectAlbums, customAlbums] = await Promise.all([
      projects.listPublishedAlbums(),
      albums.listPublished(),
    ]);
    response.json({ albums: [...projectAlbums, ...customAlbums] });
  });

  router.get('/faqs/:place', async (request, response) => {
    const list = await faqs.findShown(String(request.params.place));
    if (!list) throw new HttpError(404, 'not-found', 'There is no such FAQ place.');
    response.json({ faqs: await list.listPublished() });
  });

  router.get('/blog', async (request, response) => {
    const { category = '' } = request.query;
    if (typeof category !== 'string' || (category && slugFormProblem(category))) {
      throw new HttpError(400, 'invalid-input', 'Choose a Blog category slug.');
    }
    response.json(await blog.posts.listPublished(category));
  });
  router.get('/blog/:slug', async (request, response) => {
    const post = await blog.posts.findPublished(request.params.slug);
    if (!post) throw new HttpError(404, 'not-found', 'There is no such Blog Post.');
    response.json({ post: { ...post, comments: await blogComments.listPublic(post.id, post.slug) } });
  });

  return router;
}
