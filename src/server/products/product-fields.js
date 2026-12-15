import { isUuid } from '../db/ids.js';

const textFields = { sku: 64, brand: 100, category: 100, shortDescription: 240, deliveryEstimate: 120 };
const numericFields = ['weightGrams', 'lengthMm', 'widthMm', 'heightMm'];

export function absoluteWebUrl(value) {
  try {
    return typeof value === 'string' && value.length <= 500 && /^https?:$/.test(new URL(value).protocol);
  } catch { return false; }
}

/** @param {any} input @param {any} prior @param {Record<string, string>} problems */
export function cleanProductFields(input, prior, problems) {
  const result = {};
  for (const [key, limit] of Object.entries(textFields)) {
    const raw = Object.hasOwn(input ?? {}, key) ? input[key] : prior?.[key];
    if (raw == null || raw === '') continue;
    if (typeof raw !== 'string' || raw.trim().length > limit || raw.includes('\0')) problems[key] = `Use at most ${limit} characters.`;
    else if (raw.trim()) result[key] = raw.trim();
  }
  for (const key of numericFields) {
    const n = Object.hasOwn(input ?? {}, key) ? input[key] : prior?.[key];
    if (n == null) continue;
    if (!Number.isInteger(n) || n <= 0 || n > 1000000) problems[key] = 'Enter a positive whole number up to 1,000,000.';
    else result[key] = n;
  }
  for (const key of ['canonicalUrl', 'videoUrl']) {
    const raw = Object.hasOwn(input ?? {}, key) ? input[key] : prior?.[key];
    if (raw == null || raw === '') continue;
    if (!absoluteWebUrl(raw)) problems[key] = 'Enter a complete HTTP or HTTPS address.';
    else result[key] = raw;
  }
  const cod = input?.codAvailable ?? prior?.codAvailable;
  if (cod !== undefined) {
    if (typeof cod !== 'boolean') problems.codAvailable = 'Choose whether cash on delivery is available.';
    else result.codAvailable = cod;
  }
  const tags = input?.tags ?? prior?.tags;
  if (tags !== undefined) {
    if (!Array.isArray(tags) || tags.length > 30 || tags.some((tag) => typeof tag !== 'string' || !tag.trim() || tag.length > 60 || tag.includes('\0'))) problems.tags = 'Enter up to 30 tags of at most 60 characters.';
    else result.tags = [...new Set(tags.map((tag) => tag.trim()))];
  }
  const related = input?.relatedProductIds ?? prior?.relatedProductIds;
  if (related !== undefined) {
    if (!Array.isArray(related) || related.length > 12 || related.some((id) => typeof id !== 'string' || !isUuid(id))) problems.relatedProductIds = 'Choose up to 12 related Products.';
    else result.relatedProductIds = [...new Set(related.map((id) => id.toLowerCase()))];
  }
  const specs = input?.specifications ?? prior?.specifications;
  if (specs !== undefined) {
    if (!Array.isArray(specs) || specs.length > 40 || specs.some((row) => typeof row?.key !== 'string' || typeof row?.value !== 'string'
       || !row.key.trim() || !row.value.trim() || /\0/.test(row.key + row.value) || row.key.length > 80 || row.value.length > 300)) {
      problems.specifications = 'Enter up to 40 specifications, each with a name and value.';
    } else result.specifications = specs.map(({ key, value }) => ({ key: key.trim(), value: value.trim() }));
  }
  return result;
}

/** @param {any} candidate @param {any} original @param {number} pricePaise @param {number} limit */
export function cleanPackOptions(candidate, original, pricePaise, limit) {
  const fields = {};
  for (const key of ['sku', 'size', 'color', 'weight']) {
    const raw = Object.hasOwn(candidate, key) ? candidate[key] : original?.[key];
    if (raw == null || raw === '') continue;
    if (typeof raw !== 'string' || raw.length > 64 || raw.includes('\0')) return { problem: 'use at most 64 characters for each variant option.' };
    if (raw.trim()) fields[key] = raw.trim();
  }
  const imageId = Object.hasOwn(candidate, 'imageId') ? candidate.imageId : original?.imageId;
  if (imageId != null) {
    if (typeof imageId !== 'string' || !isUuid(imageId)) return { problem: 'choose a variant image from the library.' };
    fields.imageId = imageId;
  }
  const read = (field) => Object.hasOwn(candidate, field) ? candidate[field] : original?.[field];
  const mrp = read('mrpPaise');
  const sale = read('salePricePaise');
  const start = read('saleStartsAt');
  const end = read('saleEndsAt');
  if (mrp != null && (!Number.isInteger(mrp) || mrp < pricePaise || mrp > limit)) return { problem: 'enter an MRP at least as high as the regular price.' };
  if (sale != null && (!Number.isInteger(sale) || sale <= 0 || sale > pricePaise)) return { problem: 'enter a sale price at or below the regular price.' };
  const timestamp = (value) => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
  if ((start != null && !timestamp(start)) || (end != null && !timestamp(end)) || (start && end && Date.parse(start) >= Date.parse(end))) return { problem: 'enter a valid sale period with a time zone.' };
  if (sale == null && (start || end)) return { problem: 'enter a sale price to schedule a sale.' };
  if (mrp != null) fields.mrpPaise = mrp;
  if (sale != null) fields.salePricePaise = sale;
  if (start) fields.saleStartsAt = new Date(start).toISOString();
  if (end) fields.saleEndsAt = new Date(end).toISOString();
  return { fields };
}
