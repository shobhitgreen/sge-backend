import ExcelJS from 'exceljs';
import { HttpError } from '../http/errors.js';
import { paiseFromRupees } from './prices.js';

export const excelImportLimits = Object.freeze({
  bytes: 20 * 1024 * 1024,
  products: 100,
  packs: 500,
  images: 100,
  embeddedImages: 20,
  specifications: 1000,
});

const productColumns = [
  'Product key', 'Name', 'Slug', 'Product SKU', 'Brand', 'Category', 'Kind', 'Description',
  'Short description', 'Description HTML', 'Benefits', 'Tags', 'Quotation link', 'Learn more label',
  'Learn more URL', 'COD available', 'Canonical URL', 'Video URL', 'Weight grams', 'Length mm',
  'Width mm', 'Height mm', 'Delivery estimate', 'Related product IDs', 'SEO title',
  'SEO description', 'SEO image ID',
];
const packColumns = [
  'Product key', 'Pack key', 'Label', 'Price rupees', 'Out of stock', 'SKU', 'Size', 'Colour',
  'Weight', 'Image ID', 'MRP rupees', 'Sale price rupees', 'Sale starts at', 'Sale ends at',
  'GST percent', 'HSN code',
];
const inventoryColumns = ['Product key', 'Pack key', 'Quantity', 'Low stock threshold', 'Backorder'];
const legacyImageColumns = ['Product key', 'Image ID', 'Order'];
const imageColumns = [...legacyImageColumns, 'Alt text', 'Pack key', 'SEO image', 'Embedded image'];
const specificationColumns = ['Product key', 'Name', 'Value', 'Order'];
const sheets = Object.freeze({
  Products: productColumns,
  Packs: packColumns,
  Inventory: inventoryColumns,
  Images: imageColumns,
  Specifications: specificationColumns,
});

const list = (value) => typeof value === 'string'
  ? value.split('|').map((item) => item.trim()).filter(Boolean)
  : [];
const optional = (value) => value === '' || value == null ? undefined : value;
const text = (value) => value == null ? '' : String(value).trim();
const integer = (value) => value === '' || value == null ? undefined : Number(value);
const bool = (value) => {
  if (value === '' || value == null) return undefined;
  if (value === true || value === false) return value;
  if (/^(yes|true|1)$/i.test(String(value).trim())) return true;
  if (/^(no|false|0)$/i.test(String(value).trim())) return false;
  return value;
};
const rupees = (value) => value === '' || value == null ? undefined : paiseFromRupees(String(value));

function valueOf(cell, sheet, row, column, errors) {
  if (cell.type === ExcelJS.ValueType.Formula || (cell.value && typeof cell.value === 'object' && 'formula' in cell.value)) {
    errors.push({ sheet, row, column, message: 'Formulas are not allowed.' });
    return '';
  }
  if (cell.value instanceof Date) return cell.value.toISOString();
  if (cell.value && typeof cell.value === 'object') {
    if ('text' in cell.value) return cell.value.text;
    if ('richText' in cell.value) return cell.value.richText.map(({ text: part }) => part).join('');
    if ('result' in cell.value) return cell.value.result;
  }
  return cell.value ?? '';
}

function rowsOf(worksheet, expected, limit, errors) {
  const headers = worksheet.getRow(1).values.slice(1).map(text);
  if (headers.length !== expected.length || headers.some((header, index) => header !== expected[index])) {
    errors.push({ sheet: worksheet.name, row: 1, column: '', message: `Use the template headers exactly: ${expected.join(', ')}.` });
    return [];
  }
  const rows = [];
  worksheet.eachRow((row, number) => {
    if (number === 1) return;
    const record = Object.fromEntries(expected.map((header, index) => [header, valueOf(row.getCell(index + 1), worksheet.name, number, header, errors)]));
    if (Object.values(record).every((value) => text(value) === '')) return;
    rows.push({ number, record });
  });
  if (rows.length > limit) errors.push({ sheet: worksheet.name, row: 0, column: '', message: `Use at most ${limit} data rows.` });
  return rows.slice(0, limit);
}

function imageRowsOf(worksheet, errors) {
  const headers = worksheet.getRow(1).values.slice(1).map(text);
  const expected = headers.length === legacyImageColumns.length ? legacyImageColumns : imageColumns;
  return rowsOf(worksheet, expected, excelImportLimits.images, errors);
}

function embeddedImagesOf(workbook, worksheet, errors) {
  const byRow = new Map();
  for (const drawing of worksheet.getImages()) {
    const row = drawing.range.tl.nativeRow + 1;
    const column = drawing.range.tl.nativeCol + 1;
    if (column !== imageColumns.length || row < 2) {
      errors.push({ sheet: 'Images', row, column: 'Embedded image', message: 'Place embedded images inside the Embedded image cell for their row.' });
      continue;
    }
    if (byRow.has(row)) {
      errors.push({ sheet: 'Images', row, column: 'Embedded image', message: 'Use only one embedded image on each row.' });
      continue;
    }
    const source = workbook.getImage(Number(drawing.imageId));
    const encoded = source?.base64?.replace(/^data:[^;]+;base64,/, '');
    const data = source?.buffer ? Buffer.from(source.buffer) : encoded ? Buffer.from(encoded, 'base64') : null;
    if (!data?.length) {
      errors.push({ sheet: 'Images', row, column: 'Embedded image', message: 'This embedded image could not be read.' });
      continue;
    }
    byRow.set(row, { data: data.toString('base64'), extension: source.extension });
  }
  if (byRow.size > excelImportLimits.embeddedImages) {
    errors.push({
      sheet: 'Images', row: 0, column: 'Embedded image',
      message: `Use at most ${excelImportLimits.embeddedImages} embedded images in one workbook.`,
    });
  }
  return byRow;
}

function grouped(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const value = text(row.record[key]);
    const items = map.get(value) ?? [];
    items.push(row);
    map.set(value, items);
  }
  return map;
}

/** Parse a template workbook into canonical product-shaped inputs plus inventory. */
export async function parseProductWorkbook(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > excelImportLimits.bytes) {
    throw new HttpError(400, 'invalid-input', `Choose an Excel workbook under ${excelImportLimits.bytes / 1024 / 1024} MB.`);
  }
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(/** @type {any} */ (buffer)); }
  catch { throw new HttpError(400, 'invalid-input', 'Choose a valid .xlsx product workbook.'); }
  const errors = [];
  const names = workbook.worksheets.map(({ name }) => name);
  for (const name of names.filter((name) => name !== 'Instructions' && !Object.hasOwn(sheets, name))) {
    errors.push({ sheet: name, row: 0, column: '', message: 'This worksheet is not part of the product import template.' });
  }
  for (const name of Object.keys(sheets)) {
    if (!workbook.getWorksheet(name)) errors.push({ sheet: name, row: 0, column: '', message: 'This required worksheet is missing.' });
  }
  if (errors.length) return { products: [], errors };

  const productRows = rowsOf(workbook.getWorksheet('Products'), productColumns, excelImportLimits.products, errors);
  const packRows = rowsOf(workbook.getWorksheet('Packs'), packColumns, excelImportLimits.packs, errors);
  const inventoryRows = rowsOf(workbook.getWorksheet('Inventory'), inventoryColumns, excelImportLimits.packs, errors);
  const imageWorksheet = workbook.getWorksheet('Images');
  const imageRows = imageRowsOf(imageWorksheet, errors);
  const embeddedByRow = embeddedImagesOf(workbook, imageWorksheet, errors);
  const specificationRows = rowsOf(workbook.getWorksheet('Specifications'), specificationColumns, excelImportLimits.specifications, errors);
  const byProductPacks = grouped(packRows, 'Product key');
  const byProductImages = grouped(imageRows, 'Product key');
  const byProductSpecs = grouped(specificationRows, 'Product key');
  const inventoryByPack = new Map(inventoryRows.map((row) => [`${text(row.record['Product key'])}\0${text(row.record['Pack key'])}`, row]));
  const imageReference = ({ number, record }) => text(record['Image ID']) || (embeddedByRow.has(number) ? `$embedded:${number}` : '');
  const seenKeys = new Set();
  const knownKeys = new Set(productRows.map(({ record }) => text(record['Product key'])));

  for (const { number, record } of productRows) {
    const key = text(record['Product key']);
    if (!key) errors.push({ sheet: 'Products', row: number, column: 'Product key', message: 'Enter a Product key.' });
    else if (seenKeys.has(key.toLowerCase())) errors.push({ sheet: 'Products', row: number, column: 'Product key', message: 'Use each Product key once.' });
    seenKeys.add(key.toLowerCase());
  }
  for (const [sheetName, rows] of [['Packs', packRows], ['Inventory', inventoryRows], ['Images', imageRows], ['Specifications', specificationRows]]) {
    for (const { number, record } of rows) {
      const key = text(record['Product key']);
      if (!knownKeys.has(key)) errors.push({ sheet: sheetName, row: number, column: 'Product key', message: 'Use a Product key from the Products worksheet.' });
    }
  }
  const packKeys = new Set(packRows.map(({ record }) => `${text(record['Product key'])}\0${text(record['Pack key'])}`));
  for (const { number, record } of imageRows) {
    const packKey = text(record['Pack key']);
    if (packKey && !packKeys.has(`${text(record['Product key'])}\0${packKey}`)) {
      errors.push({ sheet: 'Images', row: number, column: 'Pack key', message: 'Use a Pack key from this Product’s Packs rows.' });
    }
    if (record['SEO image'] !== '' && record['SEO image'] != null && typeof bool(record['SEO image']) !== 'boolean') {
      errors.push({ sheet: 'Images', row: number, column: 'SEO image', message: 'Enter Yes or No.' });
    }
  }

  const products = productRows.map(({ number, record }) => {
    const key = text(record['Product key']);
    const productImageRows = byProductImages.get(key) ?? [];
    const packs = (byProductPacks.get(key) ?? []).map(({ number: packRow, record: pack }) => {
      const packKey = text(pack['Pack key']);
      const stock = inventoryByPack.get(`${key}\0${packKey}`);
      const embeddedPackImages = productImageRows.filter(({ record: image }) => text(image['Pack key']) === packKey);
      if (embeddedPackImages.length > 1 || (text(pack['Image ID']) && embeddedPackImages.length)) {
        errors.push({ sheet: 'Images', row: embeddedPackImages[0]?.number ?? packRow, column: 'Pack key', message: 'Choose only one image for each Pack key.' });
      }
      const embeddedPackImage = embeddedPackImages[0] && imageReference(embeddedPackImages[0]);
      return {
        row: packRow,
        key: packKey,
        pack: {
          label: text(pack.Label), pricePaise: rupees(pack['Price rupees']), outOfStock: bool(pack['Out of stock']) ?? false,
          sku: optional(text(pack.SKU)), size: optional(text(pack.Size)), color: optional(text(pack.Colour)),
          weight: optional(text(pack.Weight)), imageId: optional(text(pack['Image ID'])) ?? embeddedPackImage,
          mrpPaise: rupees(pack['MRP rupees']), salePricePaise: rupees(pack['Sale price rupees']),
          saleStartsAt: optional(text(pack['Sale starts at'])), saleEndsAt: optional(text(pack['Sale ends at'])),
          gstRateBps: pack['GST percent'] === '' || pack['GST percent'] == null ? undefined : Math.round(Number(pack['GST percent']) * 100),
          hsnCode: optional(text(pack['HSN code'])),
        },
        inventory: stock ? {
          quantity: integer(stock.record.Quantity),
          lowStockThreshold: integer(stock.record['Low stock threshold']) ?? 0,
          backorder: bool(stock.record.Backorder) ?? false,
          row: stock.number,
        } : null,
      };
    });
    const ordered = (rows, field = 'Order') => [...rows].sort((a, b) => Number(a.record[field] || 0) - Number(b.record[field] || 0));
    const embeddedImages = [];
    const imageIds = ordered(productImageRows).map(({ number: imageRow, record: image }) => {
      const existingId = text(image['Image ID']);
      const embedded = embeddedByRow.get(imageRow);
      if (existingId && embedded) {
        errors.push({ sheet: 'Images', row: imageRow, column: 'Image ID', message: 'Use either an existing Image ID or an embedded image, not both.' });
      } else if (!existingId && !embedded) {
        errors.push({ sheet: 'Images', row: imageRow, column: 'Embedded image', message: 'Insert an image or enter an existing Image ID.' });
      }
      if (embedded) {
        const alt = text(image['Alt text']);
        if (!alt) errors.push({ sheet: 'Images', row: imageRow, column: 'Alt text', message: 'Describe the embedded image for people who cannot see it.' });
        embeddedImages.push({ token: `$embedded:${imageRow}`, row: imageRow, alt, ...embedded });
        return `$embedded:${imageRow}`;
      }
      return existingId;
    }).filter(Boolean);
    const seoImageRows = productImageRows.filter(({ record: image }) => bool(image['SEO image']) === true);
    if (seoImageRows.length > 1 || (text(record['SEO image ID']) && seoImageRows.length)) {
      errors.push({ sheet: 'Images', row: seoImageRows[0]?.number ?? number, column: 'SEO image', message: 'Choose only one SEO image for a Product.' });
    }
    const seoImageId = text(record['SEO image ID']) || (seoImageRows[0] ? imageReference(seoImageRows[0]) : '');
    const specifications = ordered(byProductSpecs.get(key) ?? []).map(({ record: spec }) => ({ key: text(spec.Name), value: text(spec.Value) }));
    const seo = [record['SEO title'], record['SEO description'], seoImageId].some((value) => text(value))
      ? { title: text(record['SEO title']), description: text(record['SEO description']), imageId: optional(seoImageId) }
      : undefined;
    return {
      key, row: number,
      product: {
        name: text(record.Name), slug: text(record.Slug), sku: optional(text(record['Product SKU'])),
        brand: optional(text(record.Brand)), category: optional(text(record.Category)), kind: text(record.Kind),
        description: text(record.Description), shortDescription: optional(text(record['Short description'])),
        ...(text(record['Description HTML']) && { descriptionHtml: text(record['Description HTML']) }),
        benefits: list(record.Benefits), tags: list(record.Tags),
        quotationLink: bool(record['Quotation link']) ?? false,
        learnMore: text(record['Learn more label']) || text(record['Learn more URL'])
          ? { label: text(record['Learn more label']), href: text(record['Learn more URL']) } : null,
        codAvailable: bool(record['COD available']), canonicalUrl: optional(text(record['Canonical URL'])),
        videoUrl: optional(text(record['Video URL'])), weightGrams: integer(record['Weight grams']),
        lengthMm: integer(record['Length mm']), widthMm: integer(record['Width mm']), heightMm: integer(record['Height mm']),
        deliveryEstimate: optional(text(record['Delivery estimate'])), relatedProductIds: list(record['Related product IDs']),
        imageIds, specifications, packSizes: packs.map(({ pack }) => pack), ...(seo && { seo }),
      },
      packs,
      embeddedImages,
    };
  });
  return { products, errors };
}

export async function productWorkbookTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Shobhit Green Energy';
  workbook.created = new Date();
  const instructions = workbook.addWorksheet('Instructions');
  instructions.addRows([
    ['Product import template'],
    ['Keep worksheet names and headers unchanged. Products are created as drafts only.'],
    ['Use Product key to connect rows across worksheets. Use Pack key to connect Inventory to Packs.'],
    ['Separate Benefits, Tags, and Related product IDs with |. New images can be embedded in the Images worksheet.'],
    ['For each new image: fill Product key, Alt text and Order, then insert one JPEG or PNG inside that row’s Embedded image cell.'],
    ['Optionally set Pack key to use it for that Pack and SEO image to Yes. Every Images row is also added to the Product gallery.'],
    ['Prices are rupees. Dates must include a time zone, for example 2027-01-01T09:00:00+05:30.'],
    ['Remove the example rows before importing your own products.'],
  ]);
  instructions.getColumn(1).width = 110;
  for (const [name, columns] of Object.entries(sheets)) {
    const sheet = workbook.addWorksheet(name);
    sheet.addRow(columns);
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    columns.forEach((column, index) => { sheet.getColumn(index + 1).width = Math.min(42, Math.max(14, column.length + 2)); });
  }
  workbook.getWorksheet('Products').addRow([
    'fertilizer-1', 'Dry organic fertilizer', 'dry-organic-fertilizer', 'SGE-DRY', 'Shobhit', 'Fertilizer',
    'orderable', 'Organic fertilizer made from digestate.', 'Dry organic fertilizer.', '', 'Made from digestate|For soil application',
    'organic|fertilizer', false, '', '', true, '', '', 25000, 0, 0, 0, '3–5 working days', '', '', '', '',
  ]);
  workbook.getWorksheet('Packs').addRow(['fertilizer-1', '25kg', '25 kg bag', 450, false, 'SGE-DRY-25', '25 kg', '', '25 kg', '', 500, '', '', '', 5, '3101']);
  workbook.getWorksheet('Inventory').addRow(['fertilizer-1', '25kg', 100, 10, false]);
  const imageSheet = workbook.getWorksheet('Images');
  imageSheet.getColumn(imageColumns.length).width = 28;
  imageSheet.getRow(2).height = 90;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
