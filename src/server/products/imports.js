import { randomUUID } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { isUuid } from '../db/ids.js';
import { productImportJobs } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { parseProductWorkbook } from './excel.js';

const previewLifetimeMs = 30 * 60 * 1000;
const inventoryLimit = 1_000_000_000;

const error = (sheet, row, column, message) => ({ sheet, row, column, message });
const skusOf = (product) => [product.sku, ...product.packSizes.map(({ sku }) => sku)].filter(Boolean);
const embedded = (value) => typeof value === 'string' && value.startsWith('$embedded:');

function withoutEmbeddedImages(product) {
  const seo = product.seo && {
    ...product.seo,
    ...(embedded(product.seo.imageId) && { imageId: undefined }),
  };
  return {
    ...product,
    imageIds: product.imageIds.filter((id) => !embedded(id)),
    packSizes: product.packSizes.map((pack) => {
      if (!embedded(pack.imageId)) return pack;
      const { imageId, ...withoutImage } = pack;
      return withoutImage;
    }),
    ...(seo && { seo }),
  };
}

function withEmbeddedReferences(cleaned, source) {
  return {
    ...cleaned,
    imageIds: source.imageIds,
    packSizes: cleaned.packSizes.map((pack, index) => (
      embedded(source.packSizes[index]?.imageId) ? { ...pack, imageId: source.packSizes[index].imageId } : pack
    )),
    ...(cleaned.seo && {
      seo: embedded(source.seo?.imageId) ? { ...cleaned.seo, imageId: source.seo.imageId } : cleaned.seo,
    }),
  };
}

function resolveEmbeddedReferences(entries, replacements) {
  const replace = (value) => embedded(value) ? replacements.get(value) : value;
  return entries.map((entry) => ({
    ...entry,
    product: {
      ...entry.product,
      imageIds: entry.product.imageIds.map(replace),
      packSizes: entry.product.packSizes.map((pack) => ({ ...pack, ...(pack.imageId && { imageId: replace(pack.imageId) }) })),
      ...(entry.product.seo && { seo: { ...entry.product.seo, ...(entry.product.seo.imageId && { imageId: replace(entry.product.seo.imageId) }) } }),
    },
  }));
}

function structuralProblems(entries) {
  const errors = [];
  for (const entry of entries) {
    const packKeys = new Set();
    for (const pack of entry.packs) {
      if (!pack.key) errors.push(error('Packs', pack.row, 'Pack key', 'Enter a Pack key.'));
      else if (packKeys.has(pack.key.toLowerCase())) errors.push(error('Packs', pack.row, 'Pack key', 'Use each Pack key once within a Product.'));
      packKeys.add(pack.key.toLowerCase());
      const stock = pack.inventory;
      if (stock && (!Number.isInteger(stock.quantity) || stock.quantity < 0 || stock.quantity > inventoryLimit
        || !Number.isInteger(stock.lowStockThreshold) || stock.lowStockThreshold < 0 || stock.lowStockThreshold > inventoryLimit
        || typeof stock.backorder !== 'boolean')) {
        errors.push(error('Inventory', stock.row, 'Quantity', 'Enter valid whole stock quantities from 0 to 1,000,000,000 and a valid Backorder value.'));
      }
    }
  }
  return errors;
}

function duplicateProblems(entries) {
  const errors = [];
  const slugs = new Map();
  const skus = new Map();
  for (const entry of entries) {
    const slug = entry.product.slug?.toLowerCase();
    if (slug) {
      if (slugs.has(slug)) errors.push(error('Products', entry.row, 'Slug', `This slug is also used on row ${slugs.get(slug)}.`));
      else slugs.set(slug, entry.row);
    }
    for (const sku of skusOf(entry.product)) {
      const normalized = sku.toLowerCase();
      if (skus.has(normalized)) errors.push(error('Products', entry.row, 'Product SKU', `This SKU is also used by a Product on row ${skus.get(normalized)}.`));
      else skus.set(normalized, entry.row);
    }
  }
  return errors;
}

/**
 * Persisted, tamper-resistant previews and atomic confirmation for Product workbooks.
 * @param {{ database: import('../db/client.js').Database, products: import('./products.js').Products, images: import('../images/images.js').Images }} dependencies
 */
export function createProductImports({ database: { db }, products, images }) {
  return {
    /** @param {string} staffId @param {Buffer} workbook */
    async preview(staffId, workbook) {
      const parsed = await parseProductWorkbook(workbook);
      const errors = [...parsed.errors, ...structuralProblems(parsed.products)];
      const normalized = [];
      for (const entry of parsed.products) {
        for (const image of entry.embeddedImages) {
          const outcome = await images.validateUpload({ data: Buffer.from(image.data, 'base64'), alt: image.alt });
          if (outcome.result === 'invalid') {
            for (const message of Object.values(outcome.problems)) errors.push(error('Images', image.row, 'Embedded image', message));
          }
        }
        const cleaned = await products.validate(withoutEmbeddedImages(entry.product));
        if ('problems' in cleaned) {
          for (const [field, message] of Object.entries(cleaned.problems)) {
            errors.push(error('Products', entry.row, field, message));
          }
        } else {
          normalized.push({ ...entry, product: withEmbeddedReferences(cleaned.value, entry.product) });
        }
      }
      errors.push(...duplicateProblems(normalized));
      const report = {
        productCount: parsed.products.length,
        packCount: parsed.products.reduce((total, entry) => total + entry.packs.length, 0),
        inventoryCount: parsed.products.reduce((total, entry) => total + entry.packs.filter(({ inventory }) => inventory).length, 0),
        imageCount: parsed.products.reduce((total, entry) => total + entry.embeddedImages.length, 0),
        errors,
        warnings: [],
      };
      const status = errors.length ? 'invalid' : 'ready';
      const expiresAt = new Date(Date.now() + previewLifetimeMs);
      const [job] = await db.insert(productImportJobs).values({
        id: randomUUID(), staffId, status,
        payload: status === 'ready' ? normalized : [],
        report, expiresAt,
      }).returning();
      return {
        id: job.id, status, expiresAt: job.expiresAt,
        report,
        products: normalized.map(({ key, row, product, packs }) => ({
          key, row, name: product.name, slug: product.slug, kind: product.kind,
          packs: packs.map(({ key: packKey, pack, inventory }) => ({ key: packKey, label: pack.label, sku: pack.sku, inventory })),
        })),
      };
    },

    /** @param {string} staffId @param {string} id */
    async readReady(staffId, id) {
      const [job] = await db.select().from(productImportJobs)
        .where(and(eq(productImportJobs.id, id), eq(productImportJobs.staffId, staffId), gt(productImportJobs.expiresAt, new Date())));
      if (!job) throw new HttpError(404, 'not-found', 'This Product import preview has expired or does not exist.');
      return job;
    },

    /** @param {string} staffId @param {string} id */
    async confirm(staffId, id) {
      if (!isUuid(id)) throw new HttpError(404, 'not-found', 'This Product import preview does not exist.');
      const importedImageIds = new Set();
      let result;
      try {
        result = await db.transaction(async (tx) => {
          const [job] = await tx.select().from(productImportJobs)
            .where(and(eq(productImportJobs.id, id), eq(productImportJobs.staffId, staffId)))
            .for('update');
          if (!job) throw new HttpError(404, 'not-found', 'This Product import preview does not exist.');
          if (job.status === 'completed') return { ids: /** @type {string[]} */ (job.createdProductIds), repeated: true };
          if (job.expiresAt <= new Date()) throw new HttpError(409, 'import-expired', 'This preview has expired. Upload the workbook again.');
          if (job.status !== 'ready') throw new HttpError(409, 'import-not-ready', 'Fix every workbook error and upload it again before importing.');
          const entries = /** @type {any[]} */ (job.payload);
          const replacements = new Map();
          for (const entry of entries) {
            for (const image of entry.embeddedImages) {
              const importKey = `product-workbook:${job.id}:${entry.key}:${image.token}`;
              let uploaded = await images.findImported(importKey);
              if (!uploaded) {
                const outcome = await images.upload({
                  data: Buffer.from(image.data, 'base64'), alt: image.alt, uploadedBy: staffId, importKey,
                });
                if (outcome.result !== 'done') {
                  throw new HttpError(409, 'import-stale', 'An embedded image is no longer valid. Upload the workbook again.');
                }
                uploaded = outcome.image;
              }
              importedImageIds.add(uploaded.id);
              replacements.set(image.token, uploaded.id);
            }
          }
          const completeEntries = resolveEmbeddedReferences(entries, replacements);
          const created = await products.createBatch(/** @type {any} */ (completeEntries), /** @type {any} */ (tx));
          if (created.result !== 'done') {
            throw new HttpError(409, 'import-stale', 'The catalogue changed after preview. Upload the workbook again.', created.problems);
          }
          const ids = created.rows.map(({ id: productId }) => productId);
          await tx.update(productImportJobs).set({
            status: 'completed', createdProductIds: ids, confirmedAt: new Date(),
          }).where(eq(productImportJobs.id, id));
          return { ids, repeated: false };
        });
      } catch (failure) {
        await Promise.allSettled([...importedImageIds].map((imageId) => images.remove(imageId)));
        throw failure;
      }
      const items = [];
      for (const productId of result.ids) {
        const item = await products.read(productId);
        if (item) items.push(item);
      }
      return { products: items, repeated: result.repeated };
    },
  };
}

