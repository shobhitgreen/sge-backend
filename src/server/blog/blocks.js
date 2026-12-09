import { isUuidString } from '../db/ids.js';

/**
 * Text is stored as text, never HTML. Public clients render the block types and use the server-approved link URLs.
 * @typedef {{ type: 'heading' | 'paragraph' | 'quote', text: string }
 *   | { type: 'list', ordered: boolean, items: string[] }
 *   | { type: 'links', links: { label: string, href: string }[] }
 *   | { type: 'image', imageId: string, caption: string }
 *   | { type: 'table', caption: string, columns: string[], rows: string[][] }} BlogBlock
 */

/** @param {unknown} value @param {number} max @param {boolean} [empty] @returns {value is string} */
export function blogText(value, max, empty = false) {
  return typeof value === 'string' && (empty || Boolean(value.trim()))
    && value.trim().length <= max && !/[\u0000\uD800-\uDFFF]/u.test(value);
}

/** @param {unknown} value @returns {value is string} */
function safeLink(value) {
  if (typeof value !== 'string' || value.length > 2000 || /[\s\\\u0000-\u001f]/u.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  return URL.canParse(value) && ['https:', 'http:'].includes(new URL(value).protocol);
}

/** @param {any} block @returns {BlogBlock | null} */
function cleanBlock(block) {
  const { type, text, items, ordered, links, imageId, caption = '', rows, columns } = block ?? {};
  switch (type) {
    case 'heading':
    case 'paragraph':
    case 'quote':
      return blogText(text, type === 'heading' ? 200 : 6000) ? { type, text: text.trim() } : null;
    case 'list':
      return typeof ordered === 'boolean' && Array.isArray(items) && items.length > 0 && items.length <= 50
        && items.every((item) => blogText(item, 1000))
        ? { type, ordered, items: items.map((item) => item.trim()) } : null;
    case 'links':
      return Array.isArray(links) && links.length > 0 && links.length <= 50
        && links.every((link) => blogText(link?.label, 500) && safeLink(link?.href))
        ? { type, links: links.map(({ label, href }) => ({ label: label.trim(), href })) } : null;
    case 'image':
      return isUuidString(imageId) && blogText(caption, 400, true)
        ? { type, imageId: imageId.toLowerCase(), caption: caption.trim() } : null;
    case 'table':
      return blogText(caption, 400, true) && Array.isArray(columns) && columns.length > 0 && columns.length <= 10
        && columns.every((cell) => blogText(cell, 200, true))
        && Array.isArray(rows) && rows.length > 0 && rows.length <= 80
        && rows.every((row) => Array.isArray(row) && row.length === columns.length && row.every((cell) => blogText(cell, 700, true)))
        ? { type, caption: caption.trim(), columns, rows } : null;
    default:
      return null;
  }
}

/** @param {unknown} input @returns {{ value: BlogBlock[] } | { problem: string }} */
export function cleanBlogBody(input) {
  if (!Array.isArray(input) || !input.length || input.length > 100) return { problem: 'Add 1 to 100 content blocks.' };
  const blocks = [];
  for (const [index, block] of input.entries()) {
    const cleaned = cleanBlock(block);
    if (!cleaned) return { problem: `Check content block ${index + 1} and its required fields.` };
    blocks.push(cleaned);
  }
  return { value: blocks };
}
