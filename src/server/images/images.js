import { randomUUID } from 'node:crypto';
import { desc, eq, inArray, isNull } from 'drizzle-orm';
import sharp from 'sharp';
import { isUuid } from '../db/ids.js';
import { images } from '../db/schema.js';
import { maxAltLength, maxMegapixels } from './limits.js';

/** @typedef {'small' | 'medium' | 'large'} SizeName */

/** @type {Record<SizeName, number>} */
const sizeWidths = { small: 480, medium: 1024, large: 1920 };
const maxPixels = maxMegapixels * 1_000_000;
/** Each conversion holds a decoded image in memory, so only this many run at once. */
const maxConcurrentConversions = 2;

/**
 * The image type from the file's first bytes; the name and declared type can't be trusted.
 * @param {Buffer} data
 * @returns {'jpeg' | 'png' | 'webp' | null}
 */
function detectImageType(data) {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpeg';
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (data.length >= 12 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** @param {number} limit */
function createQueue(limit) {
  let running = 0;
  const waiting = [];
  /** @template T @param {() => Promise<T>} task @returns {Promise<T>} */
  return async (task) => {
    if (running >= limit) await new Promise((resolve) => waiting.push(resolve));
    running++;
    try {
      return await task();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
}

class UnreadableImage extends Error {}
class TooManyPixels extends Error {}

/**
 * Makes every WebP version, turned upright from camera orientation. The original is decoded once, into the
 * largest version, and the smaller versions are made from that.
 * @param {Buffer} data
 */
async function convert(data) {
  let original;
  try {
    original = await sharp(data, { limitInputPixels: false }).metadata();
  } catch {
    throw new UnreadableImage();
  }
  if (!original.width || !original.height) throw new UnreadableImage();
  if (original.width * original.height > maxPixels) throw new TooManyPixels();

  let largest;
  try {
    largest = await sharp(data, { limitInputPixels: maxPixels })
      .rotate()
      .resize({ width: sizeWidths.large, withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new UnreadableImage();
  }

  const { width, height, channels } = largest.info;
  /** @type {Partial<Record<SizeName, { webp: Buffer, width: number, height: number }>>} */
  const versions = {};
  for (const [size, maxWidth] of Object.entries(sizeWidths)) {
    const { data: webp, info } = await sharp(largest.data, { raw: { width, height, channels } })
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    versions[size] = { webp, width: info.width, height: info.height };
  }
  const sideways = (original.orientation ?? 1) >= 5;
  return {
    width: sideways ? original.height : original.width,
    height: sideways ? original.width : original.height,
    versions,
  };
}

/** @param {unknown} alt */
function altProblem(alt) {
  const text = typeof alt === 'string' ? alt.trim() : '';
  if (!text) return 'Describe the image for people who cannot see it.';
  if (text.length > maxAltLength) return `Use at most ${maxAltLength} characters.`;
  return null;
}

/**
 * @typedef {{ key: string, width: number, height: number }} StoredSize
 * @typedef {{ id: string, alt: string, width: number, height: number, sizes: Record<SizeName, { url: string, width: number, height: number }>, createdAt: Date }} Image
 * @typedef {{ result: 'done', image: Image } | { result: 'invalid', problems: Record<string, string> } | { result: 'not-found' }} Outcome
 */

/**
 * Uploaded images: checked, converted to WebP in several sizes, and stored.
 * @param {{ database: import('../db/client.js').Database, storage: import('./storage.js').ImageStorage }} dependencies
 */
export function createImages({ database: { db }, storage }) {
  const conversions = createQueue(maxConcurrentConversions);

  /** @param {typeof images.$inferSelect} row @returns {Image} */
  const toImage = (row) => ({
    id: row.id,
    alt: row.alt,
    width: row.width,
    height: row.height,
    sizes: /** @type {Image['sizes']} */ (Object.fromEntries(Object.entries(/** @type {Record<SizeName, StoredSize>} */ (row.sizes))
      .map(([size, { key, width, height }]) => [size, { url: storage.publicUrl(key), width, height }]))),
    createdAt: row.createdAt,
  });

  /** @param {{ data: Buffer | undefined, alt: unknown }} upload */
  async function prepare(upload) {
    const problems = {};
    if (!upload.data?.length) problems.file = 'Choose an image to upload.';
    else if (!detectImageType(upload.data)) problems.file = 'Upload a JPEG, PNG or WebP image.';
    const badAlt = altProblem(upload.alt);
    if (badAlt) problems.alt = badAlt;
    if (Object.keys(problems).length) return { result: /** @type {const} */ ('invalid'), problems };
    try {
      const converted = await conversions(() => convert(/** @type {Buffer} */ (upload.data)));
      return { result: /** @type {const} */ ('done'), converted };
    } catch (error) {
      if (error instanceof TooManyPixels) {
        return { result: /** @type {const} */ ('invalid'), problems: { file: `This image has too many pixels. Use one under ${maxMegapixels} megapixels.` } };
      }
      if (error instanceof UnreadableImage) {
        return { result: /** @type {const} */ ('invalid'), problems: { file: 'This image could not be read. Try saving it again or choose another file.' } };
      }
      throw error;
    }
  }

  return {
    /** Validates and decodes an image without saving it. @param {{ data: Buffer | undefined, alt: unknown }} upload */
    async validateUpload(upload) {
      const prepared = await prepare(upload);
      return prepared.result === 'done'
        ? { result: /** @type {const} */ ('done') }
        : prepared;
    },

    /**
     * @param {{ data: Buffer | undefined, alt: unknown, uploadedBy: string | null, uploadedByCustomer?: string | null, importKey?: string }} upload
     * @returns {Promise<Outcome>}
     */
    async upload({ data, alt, uploadedBy, uploadedByCustomer = null, importKey }) {
      const prepared = await prepare({ data, alt });
      if (prepared.result !== 'done') return prepared;
      const { converted } = prepared;

      const id = randomUUID();
      const saved = [];
      try {
        const sizes = {};
        for (const [size, { webp, width, height }] of Object.entries(converted.versions)) {
          const key = `images/${id}/${size}.webp`;
          await storage.save(key, webp, 'image/webp');
          saved.push(key);
          sizes[size] = { key, width, height };
        }
        const [row] = await db.insert(images).values({
          id,
          alt: /** @type {string} */ (alt).trim(),
          width: converted.width,
          height: converted.height,
          sizes,
          uploadedBy,
          uploadedByCustomer,
          importKey,
        }).returning();
        return { result: 'done', image: toImage(row) };
      } catch (error) {
        await Promise.allSettled(saved.map((key) => storage.remove(key)));
        throw error;
      }
    },

    async list() {
      const rows = await db.select().from(images).where(isNull(images.uploadedByCustomer)).orderBy(desc(images.createdAt));
      return rows.map(toImage);
    },

    /**
     * @param {string[]} ids
     * @returns {Promise<Map<string, Image>>}
     */
    async byIds(ids) {
      const wanted = [...new Set(ids)].filter(isUuid);
      if (!wanted.length) return new Map();
      const rows = await db.select().from(images).where(inArray(images.id, wanted));
      return new Map(rows.map((row) => [row.id, toImage(row)]));
    },

    /** @param {string} importKey @returns {Promise<Image | undefined>} */
    async findImported(importKey) {
      const [row] = await db.select().from(images).where(eq(images.importKey, importKey)).limit(1);
      return row && toImage(row);
    },

    /** Removes an image and every stored size. Intended for compensating failed atomic imports. @param {string} id */
    async remove(id) {
      if (!isUuid(id)) return false;
      const [row] = await db.delete(images).where(eq(images.id, id)).returning();
      if (!row) return false;
      const sizes = /** @type {Record<SizeName, StoredSize>} */ (row.sizes);
      await Promise.allSettled(Object.values(sizes).map(({ key }) => storage.remove(key)));
      return true;
    },

    /**
     * @param {string} id
     * @param {unknown} alt
     * @returns {Promise<Outcome>}
     */
    async changeAlt(id, alt) {
      const problem = altProblem(alt);
      if (problem) return { result: 'invalid', problems: { alt: problem } };
      if (!isUuid(id)) return { result: 'not-found' };
      const [row] = await db.update(images)
        .set({ alt: /** @type {string} */ (alt).trim(), updatedAt: new Date() })
        .where(eq(images.id, id))
        .returning();
      return row ? { result: 'done', image: toImage(row) } : { result: 'not-found' };
    },
  };
}

/** @typedef {ReturnType<typeof createImages>} Images */
