import { isUuidString } from '../db/ids.js';

export const seoTitleLimit = 180;
export const seoDescriptionLimit = 500;
/** @typedef {{ title: string, description: string, imageId: string | null }} SeoFields */
/** @typedef {import('../images/images.js').Image} Image */
export const emptySeo = /** @type {SeoFields} */ ({ title: '', description: '', imageId: null });

/** @param {unknown} input @param {import('../images/images.js').Images} images @param {boolean} [required] */
export async function cleanSeo(input, images, required = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { problems: { seoTitle: 'Send a title, description and an optional image.' } };
  }
  const fields = /** @type {Record<string, unknown>} */ (input);
  const problems = {};
  const value = { ...emptySeo };
  for (const [key, limit, field] of /** @type {const} */ ([
    ['title', seoTitleLimit, 'seoTitle'], ['description', seoDescriptionLimit, 'seoDescription'],
  ])) {
    const raw = fields[key] ?? '';
    if (typeof raw !== 'string' || /[\u0000\uD800-\uDFFF]/u.test(raw)) problems[field] = 'Enter valid text.';
    else if (raw.trim().length > limit) problems[field] = `Use at most ${limit} characters.`;
    else if (required && !raw.trim()) problems[field] = `Enter a default ${key}.`;
    else value[key] = raw.trim();
  }
  const rawId = fields.imageId;
  if (rawId != null) {
    const id = isUuidString(rawId) ? rawId.toLowerCase() : null;
    if (!id || !(await images.byIds([id])).has(id)) problems.seoImage = 'Choose an image from the image library.';
    else value.imageId = id;
  }
  return Object.keys(problems).length ? { problems } : { value };
}

/** @param {SeoFields | undefined} fields @param {Map<string, Image>} images */
export function describeSeo(fields, images) {
  if (!fields) return undefined;
  return { ...fields, image: images.get(fields.imageId) ?? null };
}
