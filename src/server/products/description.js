import sanitizeHtml from 'sanitize-html';
import { isUuid } from '../db/ids.js';

const tags = ['p', 'br', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'a',
  'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'];

/** @param {unknown} input @param {import('../images/images.js').Images} images */
export async function cleanDescriptionHtml(input, images) {
  if (input === null || input === '') return { html: '' };
  if (typeof input !== 'string' || input.length > 50000) return { problem: 'Keep the formatted description under 50,000 characters.' };
  const ids = new Set();
  sanitizeHtml(input, {
    allowedTags: ['img'],
    allowedAttributes: { img: ['data-image-id'] },
    transformTags: {
      img(tagName, attribs) {
        if (attribs['data-image-id'] && isUuid(attribs['data-image-id'])) ids.add(attribs['data-image-id']);
        return { tagName, attribs };
      },
    },
  });
  if (ids.size > 20) return { problem: 'Use at most 20 images in the description.' };
  const found = await images.byIds([...ids]);
  let invalidImage = false;
  const html = sanitizeHtml(input, {
    allowedTags: tags,
    allowedAttributes: { a: ['href'], img: ['src', 'alt', 'data-image-id'], ol: ['start'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: {
      img(tagName, attrs) {
        const id = attrs['data-image-id'];
        const image = found.get(id);
        if (!image?.alt?.trim()) {
          invalidImage = true;
          return { tagName: 'span', attribs: {} };
        }
        return { tagName, attribs: { src: image.sizes.medium.url, alt: image.alt, 'data-image-id': id } };
      },
    },
  });
  return invalidImage ? { problem: 'Choose each image from the library and add alt text.' } : { html };
}
