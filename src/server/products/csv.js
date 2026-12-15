import { HttpError } from '../http/errors.js';
import { paiseFromRupees } from './prices.js';

/** Supports quoted multiline cells and escaped quotes. @param {string} csv */
function cells(csv) {
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  for (let index = 0; index < csv.length; index++) {
    const char = csv[index];
    if (quoted) {
      if (char !== '"') field += char;
      else if (csv[index + 1] === '"') { field += '"'; index++; }
      else { quoted = false; closed = true; }
      continue;
    }
    if (char === ',' || char === '\n' || char === '\r') {
      row.push(field);
      field = '';
      closed = false;
      if (char === ',') continue;
      rows.push(row);
      row = [];
      if (char === '\r' && csv[index + 1] === '\n') index++;
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (closed || char === '"') throw new HttpError(400, 'invalid-csv', 'Check the quoting in the CSV file.');
    else field += char;
  }
  if (quoted) throw new HttpError(400, 'invalid-csv', 'The CSV ends inside a quoted cell.');
  return [...rows, [...row, field]].filter((entry) => entry.some((value) => value.trim()));
}

/** @param {unknown} input */
export function parseProductCsv(input) {
  if (typeof input !== 'string' || Buffer.byteLength(input) > 70000) throw new HttpError(400, 'invalid-csv', 'Choose a CSV file under 70 KB.');
  const [head = [], ...rows] = cells(input.replace(/^\uFEFF/, ''));
  const headers = head.map((name) => name.trim().toLowerCase().replace(/[^a-z]/g, ''));
  if (!headers.includes('name') || !headers.includes('description') || new Set(headers).size !== headers.length || rows.length > 100) {
    throw new HttpError(400, 'invalid-csv', 'Include unique Name and Description columns and up to 100 product rows.');
  }
  return rows.map((row, index) => {
    const record = Object.fromEntries(headers.map((key, i) => [key, row[i]?.trim() ?? '']));
    const kind = (record.kind || record.type || 'orderable').toLowerCase();
    const pack = record.packsize;
    const packSizes = pack || record.price ? [{ label: pack, pricePaise: paiseFromRupees(record.price ?? '') }] : [];
    return { row: index + 2, invalidColumns: row.length !== headers.length, product: {
      name: record.name, slug: record.slug, description: record.description,
      shortDescription: record.shortdescription, sku: record.sku, brand: record.brand, category: record.category, kind, packSizes,
    } };
  });
}
