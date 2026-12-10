import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import { seedSeo } from '../../../content/seed/seo.js';
import { blogPosts, products, projects, siteSeo } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { slugFormProblem } from '../publishing/slugs.js';
import { cleanSeo, describeSeo, emptySeo } from './fields.js';

export const fixedSeoPages = {
  home: '/', about: '/about', products: '/products', projects: '/projects', gallery: '/gallery',
  learn: '/learn', contact: '/contact', faq: '/faq',
};
const itemTables = { products, projects, learn: blogPosts };
/** @typedef {import('./fields.js').SeoFields} SeoFields */
/** @typedef {typeof siteSeo.$inferSelect} SeoRow */

/** @param {string} key */
function checkKey(key) {
  if (key !== 'defaults' && !Object.hasOwn(fixedSeoPages, key)) {
    throw new HttpError(404, 'not-found', 'There is no such SEO page.');
  }
}

/** @param {import('../db/client.js').Database} database
 *  @param {import('../images/images.js').Images} images
 *  @param {import('../publishing/website.js').WebsiteNotifier} website */
export function createSeo({ db }, images, website) {
  async function sitemap() {
    const itemPaths = await Promise.all(Object.entries(itemTables).map(async ([place, table]) => {
      const slug = sql`${table.published}->>'slug'`;
      const rows = await db.select({ slug }).from(table).where(isNotNull(table.published)).orderBy(slug);
      return rows.flatMap(({ slug }) => typeof slug === 'string' && !slugFormProblem(slug) ? [`/${place}/${slug}`] : []);
    }));
    return [...Object.values(fixedSeoPages), ...itemPaths.flat()];
  }

  async function refreshAllPages() {
    const paths = await sitemap();
    // Match the website revalidation endpoint's maximum request size.
    const batchSize = 50;
    for (let start = 0; start < paths.length; start += batchSize) {
      const status = await website.refresh(paths.slice(start, start + batchSize));
      if (status !== 'refreshed') return status;
    }
    return 'refreshed';
  }

  /** @param {{published: unknown, key: string}[]} rows @param {SeoFields | null} selected */
  async function resolve(rows, selected) {
    const defaults = /** @type {SeoFields | undefined} */ (rows.find(({ key }) => key === 'defaults')?.published) ?? { ...emptySeo, ...seedSeo.defaults };
    const found = await images.byIds([selected?.imageId, defaults.imageId].filter(Boolean));
    return {
      title: selected?.title || defaults.title,
      description: selected?.description || defaults.description,
      image: found.get(selected?.imageId) ?? found.get(defaults.imageId) ?? null,
    };
  }

  /** @param {SeoRow[]} rows @param {string[]} keys */
  async function describeRows(rows, keys) {
    const raw = (value) => /** @type {SeoFields | undefined} */ (value ?? undefined);
    const ids = rows.flatMap(({ draft, published }) => [raw(draft)?.imageId, raw(published)?.imageId]).filter(Boolean);
    const found = await images.byIds(ids);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    return keys.map((key) => {
      const row = byKey.get(key);
      const values = row?.draft ?? (key === 'defaults' ? { ...emptySeo, ...seedSeo.defaults } : emptySeo);
      return {
        key, path: fixedSeoPages[key] ?? null, hasDraft: Boolean(row),
        draft: describeSeo(raw(values), found),
        published: describeSeo(raw(row?.published), found) ?? null,
        status: !row?.published ? 'draft' : isDeepStrictEqual(row.draft, row.published) ? 'published' : 'changed',
      };
    });
  }

  return {
    sitemap,
    async list() {
      return describeRows(await db.select().from(siteSeo), ['defaults', ...Object.keys(fixedSeoPages)]);
    },
    /** @param {string} key @param {unknown} input */
    async save(key, input) {
      checkKey(key);
      const clean = await cleanSeo(input, images, key === 'defaults');
      if ('problems' in clean) throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', clean.problems);
      const [row] = await db.insert(siteSeo).values({ key, draft: clean.value })
        .onConflictDoUpdate({ target: siteSeo.key, set: { draft: clean.value } }).returning();
      return (await describeRows([row], [key]))[0];
    },
    /** @param {string} key */
    async publish(key) {
      checkKey(key);
      const [row] = await db.update(siteSeo).set({ published: sql`${siteSeo.draft}` }).where(eq(siteSeo.key, key)).returning();
      if (!row) throw new HttpError(409, 'no-draft', 'Save the SEO Draft before publishing.');
      return {
        page: (await describeRows([row], [key]))[0],
        website: key === 'defaults' ? await refreshAllPages() : await website.refresh([fixedSeoPages[key]]),
      };
    },
    /** @param {string} key */
    async fixed(key) {
      checkKey(key);
      const rows = await db.select().from(siteSeo);
      return resolve(rows, /** @type {SeoFields | null} */ (rows.find((row) => row.key === key)?.published ?? null));
    },
    /** @param {string} place @param {string} slug */
    async item(place, slug) {
      if (!Object.hasOwn(itemTables, place) || slugFormProblem(slug)) return null;
      const table = itemTables[place];
      const [row] = await db.select({ seo: sql`${table.published}->'seo'` }).from(table)
        .where(sql`${table.published}->>'slug' = ${slug}`);
      return row ? resolve(await db.select().from(siteSeo), /** @type {SeoFields | null} */ (row.seo)) : null;
    },
    async importFixed() {
      const rows = await db.insert(siteSeo).values(Object.entries(seedSeo).map(([key, text]) => {
        const values = { ...emptySeo, ...text };
        return { key, draft: values, published: values };
      })).onConflictDoUpdate({
        target: siteSeo.key,
        set: { published: sql`excluded.published` },
        setWhere: isNull(siteSeo.published),
      }).returning({ key: siteSeo.key });
      return rows.map(({ key }) => key === 'defaults' ? null : fixedSeoPages[key]).filter(Boolean);
    },
    /** @param {'projects' | 'learn'} place @param {string} importKey @param {Pick<SeoFields, 'title' | 'description'>} text */
    async importItem(place, importKey, text) {
      const table = itemTables[place];
      const metadata = JSON.stringify({ ...emptySeo, ...text });
      const [row] = await db.update(table).set({
        draft: sql`case when ${table.draft} ? 'seo' then ${table.draft} else jsonb_set(${table.draft}, '{seo}', ${metadata}::jsonb) end`,
        published: sql`case when ${table.published} is null or ${table.published} ? 'seo' then ${table.published} else jsonb_set(${table.published}, '{seo}', ${metadata}::jsonb) end`,
      }).where(and(eq(table.importKey, importKey), sql`(not (${table.draft} ? 'seo') or (${table.published} is not null and not (${table.published} ? 'seo')))`))
        .returning({ slug: sql`${table.published}->>'slug'` });
      return typeof row?.slug === 'string' ? `/${place}/${row.slug}` : null;
    },
  };
}
