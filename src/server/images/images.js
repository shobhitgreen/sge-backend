import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { images } from '../db/schema.js';

export const maxUploadMegabytes = 10;

/** Widths of the WebP versions every upload gets; smaller originals are never enlarged. */
const sizeWidths = { small: 480, medium: 1024, large: 1920 };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/**
 * Makes every WebP version, turned upright from camera orientation; throws if the file can't be decoded.
 * @param {Buffer} data
 */
async function convert(data) {
  const original = await sharp(data).metadata();
  const sideways = (original.orientation ?? 1) >= 5;
  const versions = {};
  for (const [size, width] of Object.entries(sizeWidths)) {
    const { data: webp, info } = await sharp(data)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    versions[size] = { webp, width: info.width, height: info.height };
  }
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
  if (text.length > 300) return 'Use at most 300 characters.';
  return null;
}

/**
 * @typedef {{ key: string, width: number, height: number }} StoredSize
 * @typedef {{ id: string, alt: string, width: number, height: number, sizes: Record<string, { url: string, width: number, height: number }>, createdAt: Date }} Image
 * @typedef {{ result: 'done', image: Image } | { result: 'invalid', problems: Record<string, string> } | { result: 'not-found' }} Outcome
 */

/**
 * Uploaded images: checked, converted to WebP in several sizes, and stored.
 * @param {{ database: import('../db/client.js').Database, storage: import('./storage.js').ImageStorage }} dependencies
 */
export function createImages({ database: { db }, storage }) {
  /** @param {typeof images.$inferSelect} row @returns {Image} */
  const toImage = (row) => ({
    id: row.id,
    alt: row.alt,
    width: row.width,
    height: row.height,
    sizes: Object.fromEntries(Object.entries(/** @type {Record<string, StoredSize>} */ (row.sizes))
      .map(([size, { key, width, height }]) => [size, { url: storage.publicUrl(key), width, height }])),
    createdAt: row.createdAt,
  });

  return {
    /**
     * @param {{ data: Buffer | undefined, alt: unknown, uploadedBy: string }} upload
     * @returns {Promise<Outcome>}
     */
    async upload({ data, alt, uploadedBy }) {
      const problems = {};
      if (!data?.length) problems.file = 'Choose an image to upload.';
      else if (!detectImageType(data)) problems.file = 'Upload a JPEG, PNG or WebP image.';
      const badAlt = altProblem(alt);
      if (badAlt) problems.alt = badAlt;
      if (Object.keys(problems).length) return { result: 'invalid', problems };

      let converted;
      try {
        converted = await convert(/** @type {Buffer} */ (data));
      } catch {
        return { result: 'invalid', problems: { file: 'This image could not be read. Try saving it again or choose another file.' } };
      }

      const id = randomUUID();
      const sizes = {};
      for (const [size, { webp, width, height }] of Object.entries(converted.versions)) {
        const key = `images/${id}/${size}.webp`;
        await storage.save(key, webp, 'image/webp');
        sizes[size] = { key, width, height };
      }
      const [row] = await db.insert(images).values({
        id,
        alt: /** @type {string} */ (alt).trim(),
        width: converted.width,
        height: converted.height,
        sizes,
        uploadedBy,
      }).returning();
      return { result: 'done', image: toImage(row) };
    },

    /** Every image, newest first, for the admin image picker. */
    async list() {
      const rows = await db.select().from(images).orderBy(desc(images.createdAt));
      return rows.map(toImage);
    },

    /**
     * @param {string} id
     * @param {unknown} alt
     * @returns {Promise<Outcome>}
     */
    async changeAlt(id, alt) {
      const problem = altProblem(alt);
      if (problem) return { result: 'invalid', problems: { alt: problem } };
      if (!uuidPattern.test(id)) return { result: 'not-found' };
      const [row] = await db.update(images)
        .set({ alt: /** @type {string} */ (alt).trim(), updatedAt: new Date() })
        .where(eq(images.id, id))
        .returning();
      return row ? { result: 'done', image: toImage(row) } : { result: 'not-found' };
    },
  };
}

/** @typedef {ReturnType<typeof createImages>} Images */
