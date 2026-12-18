import assert from 'node:assert/strict';
import { test } from 'node:test';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import { excelImportLimits, productWorkbookTemplate } from '../src/server/products/excel.js';
import { startApp, startFakeWebsite } from './harness.js';

const dryFertilizer = {
  name: 'Dry organic fertilizer',
  slug: 'dry-fertilizer',
  description: 'The dry product comes from the solid fraction of digestate.\n\nOrder the dry form for your crop.',
  imageIds: [],
  benefits: ['Made from digestate'],
  kind: 'orderable',
  quotationLink: false,
  learnMore: { label: 'Myths and facts about slurry fertilizer', href: '/learn/slurry-myth-and-fact' },
  packSizes: [
    { label: '25 kg bag', pricePaise: 45000, outOfStock: false },
    { label: '50 kg bag', pricePaise: 85000, outOfStock: false },
  ],
};

const biogas = {
  name: 'Compressed biogas',
  slug: 'cbg',
  description: 'Supplied only to pump stations.',
  imageIds: [],
  benefits: [],
  kind: 'display-only',
  quotationLink: false,
  learnMore: null,
  packSizes: [],
};

/** @param {import('./harness.js').Client} client */
const publicProducts = async (client) => (await client.get('/api/public/products')).body.products;

/** @param {import('./harness.js').Client} client @param {string} slug */
const publicProduct = async (client, slug) => (await client.get(`/api/public/productDetails/${slug}`)).body.product;

const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function addWorkbookRow(sheet, record) {
  const headers = sheet.getRow(1).values.slice(1);
  sheet.addRow(headers.map((header) => record[header] ?? ''));
}

async function productWorkbook(products) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(/** @type {any} */ (await productWorkbookTemplate()));
  for (const name of ['Products', 'Packs', 'Inventory', 'Images', 'Specifications']) {
    const sheet = workbook.getWorksheet(name);
    if (sheet.rowCount > 1) sheet.spliceRows(2, sheet.rowCount - 1);
  }
  for (const [index, product] of products.entries()) {
    const key = `product-${index + 1}`;
    addWorkbookRow(workbook.getWorksheet('Products'), {
      'Product key': key,
      Name: product.name,
      Slug: product.slug,
      'Product SKU': product.sku ?? '',
      Kind: product.kind ?? 'orderable',
      Description: product.description ?? 'Imported from a tested workbook.',
      Benefits: product.benefits ?? '',
      Tags: product.tags ?? '',
      'Quotation link': false,
      'COD available': true,
      'SEO title': product.embeddedImage ? `${product.name} SEO` : '',
      'SEO description': product.embeddedImage ? `Learn about ${product.name}.` : '',
    });
    for (const [packIndex, pack] of (product.packs ?? [{ label: '25 kg bag', price: 450, quantity: 10 }]).entries()) {
      const packKey = `pack-${packIndex + 1}`;
      addWorkbookRow(workbook.getWorksheet('Packs'), {
        'Product key': key,
        'Pack key': packKey,
        Label: pack.label,
        'Price rupees': pack.price,
        'Out of stock': false,
        SKU: pack.sku ?? '',
      });
      addWorkbookRow(workbook.getWorksheet('Inventory'), {
        'Product key': key,
        'Pack key': packKey,
        Quantity: pack.quantity,
        'Low stock threshold': 2,
        Backorder: false,
      });
    }
    if (product.embeddedImage) {
      const sheet = workbook.getWorksheet('Images');
      const row = sheet.rowCount + 1;
      addWorkbookRow(sheet, {
        'Product key': key,
        Order: 1,
        'Alt text': product.imageAlt ?? `${product.name} product`,
        'Pack key': 'pack-1',
        'SEO image': true,
      });
      const imageId = workbook.addImage({ buffer: product.embeddedImage, extension: 'png' });
      sheet.addImage(imageId, { tl: { col: 6, row: row - 1 }, ext: { width: 120, height: 80 } });
      sheet.getRow(row).height = 65;
    }
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function uploadWorkbook(client, data, { filename = 'products.xlsx', type = workbookType } = {}) {
  const form = new FormData();
  form.set('workbook', new Blob([new Uint8Array(data)], { type }), filename);
  return client.request('POST', '/api/admin/products/import/preview', { form });
}

test('Staff curate ordered featured products and the public API returns only published selections', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const first = (await staff.post('/api/admin/products', dryFertilizer)).body.product;
  const second = (await staff.post('/api/admin/products', biogas)).body.product;
  const third = (await staff.post('/api/admin/products', { ...biogas, name: 'Third featured product', slug: 'third-featured' })).body.product;
  const fourth = (await staff.post('/api/admin/products', { ...biogas, name: 'Fourth featured product', slug: 'fourth-featured' })).body.product;
  await staff.post(`/api/admin/products/${first.id}/publish`);

  const selection = [second.id, first.id, third.id, fourth.id];
  const saved = await staff.put('/api/admin/products/featured', { ids: selection });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.featuredProductIds, selection);
  assert.deepEqual((await staff.get('/api/admin/products/featured')).body, {
    featuredProductIds: selection,
    minimum: 3,
  });
  assert.deepEqual((await app.client.get('/api/public/featured-products')).body.products.map(({ id }) => id), [first.id]);

  await staff.post(`/api/admin/products/${second.id}/publish`);
  assert.deepEqual((await app.client.get('/api/public/featured-products')).body.products.map(({ id }) => id), [second.id, first.id]);

  const tooFew = await staff.put('/api/admin/products/featured', { ids: [first.id, second.id] });
  assert.equal(tooFew.status, 400);
  const duplicate = await staff.put('/api/admin/products/featured', { ids: [first.id, first.id, third.id] });
  assert.equal(duplicate.status, 400);
  assert.ok(duplicate.body.error.fields.featuredProductIds);
});

test('formatted descriptions strip pasted styling and unsafe content while retaining the plain summary', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const created = await staff.post('/api/admin/products', {
    ...dryFertilizer, shortDescription: 'A plain summary.',
    descriptionHtml: '<h2 style="color: red">Application</h2><script>alert(1)</script><p><strong>Apply</strong> <a href="javascript:alert(1)">here</a></p>',
  });
  assert.equal(created.status, 201);
  const { product } = created.body;
  assert.equal(product.draft.descriptionHtml, '<h2>Application</h2><p><strong>Apply</strong> <a>here</a></p>');
  assert.equal((await staff.post(`/api/admin/products/${product.id}/publish`)).status, 200);
  assert.equal((await publicProducts(app.client))[0].description, 'A plain summary.');
  const detail = await publicProduct(app.client, 'dry-fertilizer');
  assert.equal(detail.longDescription, dryFertilizer.description);
  assert.equal(detail.descriptionHtml, product.draft.descriptionHtml);
  const invalid = await staff.put(`/api/admin/products/${product.id}`, {
    ...dryFertilizer, descriptionHtml: '<p>Example</p><img src="https://example.com/image.png" alt="External">',
  });
  assert.equal(invalid.status, 400);
  assert.ok(invalid.body.error.fields.description);
});

test('CSV import creates valid drafts, reports bad rows and archive preserves the Product', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const result = await staff.post('/api/admin/products/import', { csv: [
    'Name,Description,Slug,Category,Pack size,Price',
    'Imported Product,"First line, with comma\nSecond line",imported-product,Fertilizer,25 kg,450.50',
    'Broken,,broken,Fertilizer,25 kg,450.50',
  ].join('\n') });
  assert.equal(result.status, 200);
  assert.equal(result.body.products.length, 1);
  assert.equal(result.body.errors[0].row, 3);
  const [item] = result.body.products;
  assert.equal(item.draft.packSizes[0].pricePaise, 45050);
  const path = `/api/admin/products/${item.id}`;
  const price = await staff.put(`${path}/pack-sizes/${item.draft.packSizes[0].id}/price`, { pricePaise: 12000 });
  assert.equal(price.status, 200);
  assert.equal(price.body.product.draft.packSizes[0].pricePaise, 12000);
  assert.equal((await staff.post(`${path}/publish`)).status, 200);
  assert.equal((await staff.post(`${path}/archive`)).body.product.status, 'archived');
  assert.equal((await app.client.get('/api/public/productDetails/imported-product')).status, 404);
  assert.equal((await staff.post(`${path}/publish`)).body.product.status, 'published');
});

test('Excel import previews and atomically creates inventory-backed drafts exactly once', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const template = await staff.binary('/api/admin/products/import/template');
  assert.equal(template.status, 200);
  assert.match(template.headers.get('content-type'), /spreadsheetml/);
  assert.match(template.headers.get('content-disposition'), /sge-product-import-template\.xlsx/);

  const embeddedImage = await sharp({ create: { width: 160, height: 100, channels: 3, background: '#2f6f4e' } }).png().toBuffer();
  const workbook = await productWorkbook([{
    name: 'Workbook fertilizer',
    slug: 'workbook-fertilizer',
    sku: 'SGE-WORKBOOK',
    benefits: 'Easy application|Organic input',
    tags: 'soil|organic',
    packs: [
      { label: '25 kg bag', price: 450.5, quantity: 18, sku: 'SGE-WORKBOOK-25' },
      { label: '50 kg bag', price: 825, quantity: 7, sku: 'SGE-WORKBOOK-50' },
    ],
    embeddedImage,
    imageAlt: 'Green bag of workbook fertilizer',
  }]);
  const preview = await uploadWorkbook(staff, workbook);
  assert.equal(preview.status, 201, JSON.stringify(preview.body));
  assert.equal(preview.body.import.status, 'ready');
  assert.deepEqual(
    { products: preview.body.import.report.productCount, packs: preview.body.import.report.packCount, inventory: preview.body.import.report.inventoryCount },
    { products: 1, packs: 2, inventory: 2 },
  );
  assert.equal(preview.body.import.report.imageCount, 1);
  assert.deepEqual(preview.body.import.report.errors, []);

  const path = `/api/admin/products/import/${preview.body.import.id}/confirm`;
  const [first, repeated] = await Promise.all([staff.post(path), staff.post(path)]);
  assert.deepEqual([first.status, repeated.status], [200, 200]);
  const responses = [first.body, repeated.body];
  assert.deepEqual(responses.map(({ repeated: retry }) => retry).sort(), [false, true]);
  const product = responses[0].products[0];
  assert.equal(product.status, 'draft');
  assert.equal(product.draft.slug, 'workbook-fertilizer');
  assert.equal(product.draft.packSizes[0].pricePaise, 45050);
  assert.equal(product.draft.images.length, 1);
  const imageId = product.draft.images[0].id;
  assert.equal(product.draft.packSizes[0].image.id, imageId);
  assert.equal(product.draft.seo.image.id, imageId);
  assert.equal((await staff.get('/api/admin/images')).body.images.some(({ id }) => id === imageId), true);
  assert.deepEqual(product.inventory.map(({ quantity }) => quantity).sort((a, b) => a - b), [7, 18]);
  assert.equal((await app.client.get('/api/public/productDetails/workbook-fertilizer')).status, 404);
  assert.equal((await staff.get('/api/admin/products')).body.products.filter(({ draft }) => draft.slug === 'workbook-fertilizer').length, 1);
});

test('Excel import rejects malformed, unsafe and internally duplicate workbooks', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  assert.equal((await uploadWorkbook(staff, Buffer.from('not an xlsx'))).status, 400);
  assert.equal((await uploadWorkbook(staff, Buffer.from('text'), { type: 'text/plain' })).status, 400);
  assert.equal((await uploadWorkbook(staff, Buffer.alloc(excelImportLimits.bytes + 1))).status, 400);

  const duplicate = await productWorkbook([
    { name: 'First duplicate', slug: 'same-workbook-slug', sku: 'DUPLICATE-SKU' },
    { name: 'Second duplicate', slug: 'same-workbook-slug', sku: 'DUPLICATE-SKU' },
  ]);
  const preview = await uploadWorkbook(staff, duplicate);
  assert.equal(preview.status, 201);
  assert.equal(preview.body.import.status, 'invalid');
  assert.ok(preview.body.import.report.errors.some(({ column }) => column === 'Slug'));
  assert.ok(preview.body.import.report.errors.some(({ column }) => column === 'Product SKU'));
  assert.equal((await staff.post(`/api/admin/products/import/${preview.body.import.id}/confirm`)).status, 409);

  const formula = new ExcelJS.Workbook();
  await formula.xlsx.load(/** @type {any} */ (await productWorkbook([{ name: 'Formula product', slug: 'formula-product' }])));
  formula.getWorksheet('Products').getCell('B2').value = { formula: '"Unsafe"', result: 'Unsafe' };
  const formulaPreview = await uploadWorkbook(staff, Buffer.from(await formula.xlsx.writeBuffer()));
  assert.equal(formulaPreview.body.import.status, 'invalid');
  assert.ok(formulaPreview.body.import.report.errors.some(({ message }) => /Formulas are not allowed/.test(message)));
});

test('Excel confirmation rolls back the full batch when catalogue uniqueness changes after preview', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const embeddedImage = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#604020' } }).png().toBuffer();
  const workbook = await productWorkbook([
    { name: 'First atomic product', slug: 'first-atomic-product', embeddedImage },
    { name: 'Second atomic product', slug: 'second-atomic-product' },
  ]);
  const preview = await uploadWorkbook(staff, workbook);
  assert.equal(preview.body.import.status, 'ready', JSON.stringify(preview.body));
  const imagesBefore = (await staff.get('/api/admin/images')).body.images.length;
  assert.equal((await staff.post('/api/admin/products', { ...dryFertilizer, name: 'New conflict', slug: 'second-atomic-product' })).status, 201);
  const confirmed = await staff.post(`/api/admin/products/import/${preview.body.import.id}/confirm`);
  assert.equal(confirmed.status, 409);
  assert.equal(confirmed.body.error.code, 'import-stale');
  const products = (await staff.get('/api/admin/products')).body.products;
  assert.equal(products.some(({ draft }) => draft.slug === 'first-atomic-product'), false);
  assert.equal(products.filter(({ draft }) => draft.slug === 'second-atomic-product').length, 1);
  assert.equal((await staff.get('/api/admin/images')).body.images.length, imagesBefore);
});

test('Excel Product import requires edit permission and preview ownership', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const workbook = await productWorkbook([{ name: 'Permission import', slug: 'permission-import' }]);
  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { products: 'view' } });
  assert.equal((await staff.binary('/api/admin/products/import/template')).status, 403);
  assert.equal((await uploadWorkbook(staff, workbook)).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { products: 'edit' } });
  assert.equal((await staff.binary('/api/admin/products/import/template')).status, 200);
  const preview = await uploadWorkbook(staff, workbook);
  assert.equal(preview.status, 201);
  assert.equal((await superAdmin.post(`/api/admin/products/import/${preview.body.import.id}/confirm`)).status, 404);
  assert.equal((await staff.post(`/api/admin/products/import/${preview.body.import.id}/confirm`)).status, 200);
});

test('deleting a product frees its slug and SKU so the same row can be imported again', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const csv = [
    'Name,Description,Slug,SKU,Pack size,Price',
    'Imported fertilizer,A dry soil input.,imported-fertilizer,SGE-IMPORT,25 kg,450.50',
  ].join('\n');
  const first = await staff.post('/api/admin/products/import', { csv });
  assert.equal(first.status, 200);
  assert.equal(first.body.products.length, 1);
  const blocked = await staff.post('/api/admin/products/import', { csv });
  assert.equal(blocked.body.products.length, 0);
  assert.match(blocked.body.errors[0].message, /slug/);
  const id = first.body.products[0].id;
  assert.equal((await staff.post(`/api/admin/products/${id}/publish`)).status, 200);
  assert.equal((await staff.delete(`/api/admin/products/${id}`)).status, 200);
  assert.equal((await app.client.get('/api/public/productDetails/imported-fertilizer')).status, 404);
  assert.equal((await staff.get('/api/admin/products')).body.products.some((product) => product.id === id), false);
  const again = await staff.post('/api/admin/products/import', { csv });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.errors.length, 0);
  assert.equal(again.body.products[0].draft.slug, 'imported-fertilizer');
  assert.equal(again.body.products[0].draft.sku, 'SGE-IMPORT');
});

/** @param {import('./harness.js').Client} staff @param {object} details */
async function publishedProduct(staff, details) {
  const created = await staff.post('/api/admin/products', details);
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  await staff.post(`/api/admin/products/${created.body.product.id}/publish`);
  return created.body.product;
}

test('a new Product is a Draft that the public cannot see until it is published', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const created = await superAdmin.post('/api/admin/products', dryFertilizer);

  assert.equal(created.status, 201);
  assert.equal(created.body.product.status, 'draft');
  assert.equal(created.body.product.draft.name, dryFertilizer.name);
  assert.deepEqual(await publicProducts(app.client), []);
  assert.equal((await app.client.get('/api/public/productDetails/dry-fertilizer')).status, 404);

  await superAdmin.post(`/api/admin/products/${created.body.product.id}/publish`);

  const [summary] = await publicProducts(app.client);
  assert.deepEqual(Object.keys(summary).sort(), ['description', 'id', 'name', 'packSizes', 'pricePaise', 'slug']);
  assert.equal(summary.description, dryFertilizer.description.split('\n\n')[0]);
  assert.equal(summary.pricePaise, 45000);
  const product = await publicProduct(app.client, summary.slug);
  assert.equal(product.longDescription, dryFertilizer.description);
  assert.deepEqual(product.reviews, []);
  assert.equal(product.name, dryFertilizer.name);
  assert.equal(product.slug, 'dry-fertilizer');
  assert.equal(product.kind, 'orderable');
  assert.deepEqual(product.benefits, dryFertilizer.benefits);
  assert.deepEqual(product.learnMore, dryFertilizer.learnMore);
  assert.deepEqual(product.packSizes.map(({ label, pricePaise, outOfStock }) => ({ label, pricePaise, outOfStock })), dryFertilizer.packSizes);
});

test('editing a published Product changes only the Draft; unpublishing hides it without losing it', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const { id } = await publishedProduct(superAdmin, dryFertilizer);

  const edited = await superAdmin.put(`/api/admin/products/${id}`, { ...dryFertilizer, name: 'Dry fertilizer' });

  assert.equal(edited.body.product.status, 'changed');
  assert.equal((await publicProducts(app.client))[0].name, dryFertilizer.name);
  assert.equal((await publicProduct(app.client, 'dry-fertilizer')).name, dryFertilizer.name);

  await superAdmin.post(`/api/admin/products/${id}/unpublish`);

  assert.deepEqual(await publicProducts(app.client), []);
  assert.equal((await app.client.get('/api/public/productDetails/dry-fertilizer')).status, 404);
  const [kept] = (await superAdmin.get('/api/admin/products')).body.products;
  assert.equal(kept.draft.name, 'Dry fertilizer');
  assert.equal(kept.draft.packSizes.length, 2);
});

test('Display-only Products have no Pack sizes, and may offer a quotation link', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const withPackSizes = await superAdmin.post('/api/admin/products', { ...biogas, packSizes: dryFertilizer.packSizes });

  assert.equal(withPackSizes.status, 400);
  assert.ok(withPackSizes.body.error.fields.packSizes);

  await publishedProduct(superAdmin, { ...biogas, quotationLink: true });
  await publishedProduct(superAdmin, { ...dryFertilizer, quotationLink: true, packSizes: [] });

  const [displayOnly, orderable] = await Promise.all(['cbg', 'dry-fertilizer'].map((slug) => publicProduct(app.client, slug)));
  assert.equal(displayOnly.pricePaise, null);
  assert.equal(displayOnly.kind, 'display-only');
  assert.equal(displayOnly.quotationLink, true);
  assert.deepEqual(displayOnly.packSizes, []);
  assert.equal(orderable.kind, 'orderable');
  assert.equal(orderable.quotationLink, false, 'only Display-only Products offer a quotation');
  assert.deepEqual(orderable.packSizes, [], 'an Orderable Product may have no Pack sizes yet');
});

test('Pack sizes keep the order Staff members give them, and keep their ids when edited', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const created = (await superAdmin.post('/api/admin/products', dryFertilizer)).body.product;
  const [small, large] = created.draft.packSizes;
  assert.ok(small.id && large.id && small.id !== large.id);

  const edited = await superAdmin.put(`/api/admin/products/${created.id}`, {
    ...dryFertilizer,
    packSizes: [
      { ...large, pricePaise: 90000 },
      { label: '5 kg bag', pricePaise: 12000, outOfStock: false },
      small,
    ],
  });

  assert.equal(edited.status, 200);
  const packSizes = edited.body.product.draft.packSizes;
  assert.deepEqual(packSizes.map(({ label, pricePaise }) => [label, pricePaise]), [['50 kg bag', 90000], ['5 kg bag', 12000], ['25 kg bag', 45000]]);
  assert.equal(packSizes[0].id, large.id);
  assert.equal(packSizes[2].id, small.id);
  assert.ok(packSizes[1].id && ![small.id, large.id].includes(packSizes[1].id));

  const removed = await superAdmin.put(`/api/admin/products/${created.id}`, { ...dryFertilizer, packSizes: [packSizes[0]] });

  assert.deepEqual(removed.body.product.draft.packSizes.map(({ id }) => id), [large.id]);
});

test('Pack size prices are whole paise above zero, and labels are needed and distinct', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  for (const packSize of [
    { label: '25 kg bag', pricePaise: 450.5, outOfStock: false },
    { label: '25 kg bag', pricePaise: '45000', outOfStock: false },
    { label: '25 kg bag', pricePaise: 0, outOfStock: false },
    { label: ' ', pricePaise: 45000, outOfStock: false },
  ]) {
    const response = await superAdmin.post('/api/admin/products', { ...dryFertilizer, packSizes: [packSize] });
    assert.equal(response.status, 400, JSON.stringify(packSize));
    assert.ok(response.body.error.fields.packSizes);
  }
  const twice = await superAdmin.post('/api/admin/products', { ...dryFertilizer, packSizes: [dryFertilizer.packSizes[0], dryFertilizer.packSizes[0]] });
  assert.equal(twice.status, 400);
});

test('marking a Pack size Out of stock takes effect on the website at once, and can be undone', async () => {
  const website = await startFakeWebsite();
  const app = await startApp({ config: { website: website.config } });
  const superAdmin = await app.signedInSuperAdmin();
  const product = await publishedProduct(superAdmin, dryFertilizer);
  const [small] = product.draft.packSizes;
  website.requests.length = 0;

  const marked = await superAdmin.put(`/api/admin/products/${product.id}/pack-sizes/${small.id}/stock`, { outOfStock: true });

  assert.equal(marked.status, 200);
  assert.equal(marked.body.website, 'refreshed');
  assert.equal(marked.body.product.status, 'published', 'availability is not an edit waiting to be published');
  assert.deepEqual(website.requests.map(({ body }) => body), [{ paths: ['/products'] }]);
  assert.deepEqual((await publicProducts(app.client))[0].packSizes.map(({ outOfStock }) => outOfStock), [true, false]);

  await superAdmin.put(`/api/admin/products/${product.id}/pack-sizes/${small.id}/stock`, { outOfStock: false });

  assert.deepEqual((await publicProducts(app.client))[0].packSizes.map(({ outOfStock }) => outOfStock), [false, false]);
  assert.equal((await superAdmin.put(`/api/admin/products/${product.id}/pack-sizes/${crypto.randomUUID()}/stock`, { outOfStock: true })).status, 404);
  assert.equal((await superAdmin.put(`/api/admin/products/${product.id}/pack-sizes/${small.id}/stock`, { outOfStock: 'yes' })).status, 400);
});

test('slugs are suggested from the name and never shared by two Products', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const first = await superAdmin.post('/api/admin/products', { ...dryFertilizer, slug: '' });
  const second = await superAdmin.post('/api/admin/products', { ...dryFertilizer, slug: '' });

  assert.equal(first.body.product.draft.slug, 'dry-organic-fertilizer');
  assert.equal(second.body.product.draft.slug, 'dry-organic-fertilizer-2');

  const taken = await superAdmin.post('/api/admin/products', { ...biogas, slug: 'dry-organic-fertilizer' });
  assert.equal(taken.status, 400);
  assert.ok(taken.body.error.fields.slug);
  const badFormat = await superAdmin.post('/api/admin/products', { ...biogas, slug: 'Compressed Biogas!' });
  assert.equal(badFormat.status, 400);
  assert.ok(badFormat.body.error.fields.slug);

  const keptOwn = await superAdmin.put(`/api/admin/products/${first.body.product.id}`, { ...dryFertilizer, slug: 'dry-organic-fertilizer' });
  assert.equal(keptOwn.status, 200, 'a Product keeps its own slug when edited');
});

test('Products appear in the order Staff members set', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const fertilizer = await publishedProduct(superAdmin, dryFertilizer);
  const gas = await publishedProduct(superAdmin, biogas);

  assert.deepEqual((await publicProducts(app.client)).map(({ slug }) => slug), ['dry-fertilizer', 'cbg']);

  const reordered = await superAdmin.put('/api/admin/products/order', { ids: [gas.id, fertilizer.id] });

  assert.equal(reordered.status, 200);
  assert.deepEqual((await publicProducts(app.client)).map(({ slug }) => slug), ['cbg', 'dry-fertilizer']);
});

test('a Product needs a name, a description and a kind, and its images must come from the image library', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const empty = await superAdmin.post('/api/admin/products', { name: ' ', kind: 'free', imageIds: [crypto.randomUUID()] });

  assert.equal(empty.status, 400);
  assert.deepEqual(Object.keys(empty.body.error.fields).sort(), ['description', 'imageIds', 'kind', 'name']);
  const badLink = await superAdmin.post('/api/admin/products', { ...biogas, learnMore: { label: 'Read', href: 'javascript:alert(1)' } });
  assert.equal(badLink.status, 400);
  assert.ok(badLink.body.error.fields.learnMore);
});

test('a published Product shows its images in order, with their sizes and descriptions', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const upload = async (alt) => {
    const data = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#795548' } }).png().toBuffer();
    return (await superAdmin.uploadImage({ data, alt })).body.image;
  };
  const pile = await upload('A pile of dry fertilizer');
  const bag = await upload('A bag of dry fertilizer');

  await publishedProduct(superAdmin, { ...dryFertilizer, imageIds: [bag.id, pile.id] });

  const product = await publicProduct(app.client, 'dry-fertilizer');
  assert.deepEqual(product.images.map(({ alt }) => alt), ['A bag of dry fertilizer', 'A pile of dry fertilizer']);
  assert.deepEqual(product.images[0].sizes.small, bag.sizes.small);
});

test('Products need the Products Permission: view to see them, edit to change them', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const product = await publishedProduct(superAdmin, dryFertilizer);
  const [small] = product.draft.packSizes;

  assert.equal((await staff.get('/api/admin/products')).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { products: 'view' } });

  assert.equal((await staff.get('/api/admin/products')).status, 200);
  assert.equal((await staff.post('/api/admin/products', biogas)).status, 403);
  assert.equal((await staff.put(`/api/admin/products/${product.id}`, dryFertilizer)).status, 403);
  assert.equal((await staff.post(`/api/admin/products/${product.id}/unpublish`)).status, 403);
  assert.equal((await staff.put('/api/admin/products/order', { ids: [product.id] })).status, 403);
  assert.equal((await staff.put(`/api/admin/products/${product.id}/pack-sizes/${small.id}/stock`, { outOfStock: true })).status, 403);
  assert.equal((await staff.delete(`/api/admin/products/${product.id}`)).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { products: 'edit' } });

  assert.equal((await staff.post('/api/admin/products', biogas)).status, 201);
  assert.equal((await staff.post(`/api/admin/products/${product.id}/unpublish`)).status, 200);
});

test('publishing a Product refreshes the Products page and Product detail SEO', async () => {
  const website = await startFakeWebsite();
  const app = await startApp({ config: { website: website.config } });
  const superAdmin = await app.signedInSuperAdmin();

  await publishedProduct(superAdmin, dryFertilizer);

  assert.deepEqual(website.requests.map(({ body }) => body), [{ paths: ['/products', '/products/dry-fertilizer'] }]);
});

test('the public catalogue shows published products only, with shared prices and ordered related cards', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const upload = async (alt) => {
    const data = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#795548' } }).png().toBuffer();
    return (await staff.uploadImage({ data, alt })).body.image;
  };
  const bag = await upload('A bag of dry fertilizer');
  const pile = await upload('A pile of dry fertilizer');
  const draft = await staff.post('/api/admin/products', { ...dryFertilizer, name: 'Draft fertilizer', slug: 'draft-fertilizer' });
  const archived = await publishedProduct(staff, { ...dryFertilizer, name: 'Old fertilizer', slug: 'old-fertilizer' });
  await staff.post(`/api/admin/products/${archived.id}/archive`);
  const later = await publishedProduct(staff, { ...dryFertilizer, name: 'Liquid organic fertilizer', slug: 'liquid-fertilizer', category: 'Fertilizer' });
  const gas = await publishedProduct(staff, biogas);
  const hour = 60 * 60 * 1000;
  const salePack = (start, end) => ({
    label: '25 kg bag', pricePaise: 50000, mrpPaise: 60000, salePricePaise: 40000, outOfStock: false,
    saleStartsAt: new Date(start).toISOString(), saleEndsAt: new Date(end).toISOString(),
  });
  const now = Date.now();
  await publishedProduct(staff, { ...dryFertilizer, name: 'Sale now', slug: 'sale-now', packSizes: [salePack(now - hour, now + hour)] });
  await publishedProduct(staff, { ...dryFertilizer, name: 'Sale later', slug: 'sale-later', packSizes: [salePack(now + hour, now + 2 * hour)] });
  await publishedProduct(staff, { ...dryFertilizer, name: 'Sale ended', slug: 'sale-ended', packSizes: [salePack(now - 2 * hour, now - hour)] });
  const manual = await publishedProduct(staff, {
    ...dryFertilizer, name: 'Manual out of stock', slug: 'manual-oos', packSizes: [{ label: '25 kg bag', pricePaise: 30000, outOfStock: true }],
  });
  const tracked = await publishedProduct(staff, {
    ...dryFertilizer, name: 'Tracked empty', slug: 'stock-zero', packSizes: [{ label: '25 kg bag', pricePaise: 30000, outOfStock: false }],
  });
  assert.equal((await staff.put(`/api/admin/products/${tracked.id}/pack-sizes/${tracked.draft.packSizes[0].id}/inventory`, { quantity: 0, lowStockThreshold: 0, backorder: false })).status, 200);
  const backorder = await publishedProduct(staff, {
    ...dryFertilizer, name: 'Backordered', slug: 'backorder', packSizes: [{ label: '25 kg bag', pricePaise: 30000, outOfStock: false }],
  });
  assert.equal((await staff.put(`/api/admin/products/${backorder.id}/pack-sizes/${backorder.draft.packSizes[0].id}/inventory`, { quantity: 0, lowStockThreshold: 0, backorder: true })).status, 200);
  await publishedProduct(staff, { ...dryFertilizer, name: 'No cash on delivery', slug: 'no-cod', codAvailable: false });

  const main = await publishedProduct(staff, {
    ...dryFertilizer, imageIds: [bag.id, pile.id], brand: 'Shobhit', category: 'Fertilizer', shortDescription: 'A plain summary.',
    descriptionHtml: '<p><strong>Apply</strong> to the soil.</p>',
    relatedProductIds: [later.id, gas.id, draft.body.product.id, archived.id],
  });
  await staff.put(`/api/admin/products/${main.id}`, {
    ...dryFertilizer, name: 'Unpublished rename', imageIds: [bag.id, pile.id], brand: 'Shobhit', category: 'Fertilizer',
    shortDescription: 'A plain summary.', descriptionHtml: '<p>Not published.</p>',
    relatedProductIds: [later.id, gas.id, draft.body.product.id, archived.id],
  });

  assert.equal((await app.client.get('/api/public/productDetails/draft-fertilizer')).status, 404);
  assert.equal((await app.client.get('/api/public/productDetails/old-fertilizer')).status, 404);
  assert.equal((await app.client.get('/api/public/productDetails/missing-product')).status, 404);

  const slim = await publicProducts(app.client);
  assert.equal(slim.some(({ slug }) => slug === 'draft-fertilizer' || slug === 'old-fertilizer'), false);
  const slimDry = slim.find(({ slug }) => slug === 'dry-fertilizer');
  assert.equal(slimDry.name, dryFertilizer.name);
  assert.equal(slimDry.pricePaise, 45000);
  assert.equal('image' in slimDry, false);
  assert.equal(slim.find(({ slug }) => slug === 'cbg').pricePaise, null);
  assert.equal(slim.find(({ slug }) => slug === 'sale-now').pricePaise, 40000);
  assert.equal(slim.find(({ slug }) => slug === 'sale-later').pricePaise, 50000);
  assert.equal(slim.find(({ slug }) => slug === 'sale-ended').pricePaise, 50000);

  const catalogue = async (query = '') => (await app.client.get(`/api/public/catalogue${query}`)).body;
  const cards = await catalogue();
  const dry = cards.products.find(({ slug }) => slug === 'dry-fertilizer');
  assert.equal(dry.name, dryFertilizer.name);
  assert.equal(dry.description, 'A plain summary.');
  assert.equal(dry.pricePaise, slimDry.pricePaise);
  assert.equal(dry.image.alt, bag.alt);
  assert.equal('descriptionHtml' in dry, false);
  assert.equal('faqs' in dry, false);
  assert.deepEqual(dry.rating, { average: null, count: 0 });
  assert.deepEqual(dry.packSizes.map(({ pricePaise }) => pricePaise), [45000, 85000]);
  const sale = cards.products.find(({ slug }) => slug === 'sale-now');
  assert.equal(sale.pricePaise, 40000);
  assert.equal(sale.mrpPaise, 60000);
  assert.equal(sale.discountPercent, 33);
  assert.equal(cards.products.find(({ slug }) => slug === 'sale-later').pricePaise, 50000);
  assert.equal(cards.products.find(({ slug }) => slug === 'sale-ended').pricePaise, 50000);
  assert.equal(cards.products.find(({ slug }) => slug === 'cbg').available, false);
  assert.equal(cards.products.find(({ slug }) => slug === 'manual-oos').available, false);
  assert.equal(cards.products.find(({ slug }) => slug === 'manual-oos').packSizes[0].outOfStock, true);
  assert.equal(cards.products.find(({ slug }) => slug === 'stock-zero').packSizes[0].outOfStock, true);
  assert.equal(cards.products.find(({ slug }) => slug === 'backorder').available, true);
  assert.equal(cards.products.find(({ slug }) => slug === 'backorder').packSizes[0].outOfStock, false);
  assert.equal(cards.products.find(({ slug }) => slug === 'no-cod').available, false);
  assert.deepEqual((await catalogue('?available=0')).products.map(({ slug }) => slug).sort(), ['cbg', 'manual-oos', 'no-cod', 'stock-zero']);
  assert.deepEqual((await catalogue('?category=Fertilizer&brand=Shobhit&available=1&min=45000&max=85000&q=Dry')).products.map(({ slug }) => slug), ['dry-fertilizer']);
  assert.deepEqual((await catalogue('?min=40000&max=40000')).products.map(({ slug }) => slug), ['sale-now']);
  assert.equal((await catalogue('?min=40001')).products.some(({ slug }) => slug === 'sale-now'), false);
  assert.equal((await catalogue('?max=39999')).products.some(({ slug }) => slug === 'sale-now'), false);
  const empty = await catalogue('?q=zzzz-no-such-product');
  assert.deepEqual(empty.products, []);
  assert.equal(empty.total, 0);
  assert.equal(empty.page, 1);
  assert.equal(empty.pages, 1);

  const detail = await publicProduct(app.client, 'dry-fertilizer');
  assert.equal(detail.name, dryFertilizer.name);
  assert.equal(detail.longDescription, dryFertilizer.description);
  assert.equal(detail.descriptionHtml, '<p><strong>Apply</strong> to the soil.</p>');
  assert.deepEqual(detail.images.map(({ alt }) => alt), [bag.alt, pile.alt]);
  assert.equal(detail.pricePaise, 45000);
  assert.deepEqual(detail.packSizes.map(({ pricePaise }) => pricePaise), dry.packSizes.map(({ pricePaise }) => pricePaise));
  assert.deepEqual(detail.relatedProducts.map(({ slug }) => slug), ['liquid-fertilizer', 'cbg']);
  assert.deepEqual(detail.reviews, []);
  const trackedDetail = await publicProduct(app.client, 'stock-zero');
  assert.equal(trackedDetail.packSizes[0].outOfStock, true);
  assert.equal(manual.draft.packSizes[0].outOfStock, true);
});

test('catalogue pages with equal prices stay in product ID order', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  for (let index = 0; index < 13; index += 1) {
    await publishedProduct(staff, {
      ...dryFertilizer, name: `Sample ${index}`, slug: `sample-${index}`,
      packSizes: [{ label: '25 kg bag', pricePaise: 10000, outOfStock: false }],
    });
  }
  const page = async (number) => app.client.get(`/api/public/catalogue?sort=price-asc&page=${number}`);
  const first = await page(1);
  const again = await page(1);
  assert.equal(first.status, 200);
  assert.equal(first.body.total, 13);
  assert.equal(first.body.pages, 2);
  assert.deepEqual(first.body.products.map(({ id }) => id), again.body.products.map(({ id }) => id));
  const second = await page(2);
  const ids = [...first.body.products, ...second.body.products].map(({ id }) => id);
  assert.equal(ids.length, 13);
  assert.deepEqual(ids, [...ids].sort((left, right) => left.localeCompare(right)));
  const missing = await page(3);
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error.code, 'invalid-input');
  assert.ok(missing.body.error.fields.page);
});

test('catalogue queries reject malformed filters without trimming a product ID list', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  await publishedProduct(staff, dryFertilizer);
  const read = (query) => app.client.get(`/api/public/catalogue?${query}`);
  const fieldsOf = async (query) => (await read(query)).body.error.fields;
  for (const query of ['page=0', 'page=-1', 'page=1.5', 'page=abc', 'page=2']) {
    const response = await read(query);
    assert.equal(response.status, 400, query);
    assert.ok(response.body.error.fields.page, query);
  }
  assert.ok((await fieldsOf('page=1&page=2')).page);
  assert.ok((await fieldsOf('min=500&max=100')).min);
  assert.ok((await fieldsOf('min=-1')).min);
  assert.ok((await fieldsOf('min=12.5')).min);
  assert.ok((await fieldsOf('max=nope')).max);
  assert.equal((await read('sort=rating')).status, 200);
  assert.equal((await read('rating=4')).status, 200);
  assert.equal((await read('rating=4')).body.total, 0);
  assert.ok((await fieldsOf('sort=newest')).sort);
  assert.ok((await fieldsOf('rating=9')).rating);
  assert.ok((await fieldsOf('rating=0')).rating);
  assert.ok((await fieldsOf('q=bag&q=bag')).q);
  assert.ok((await fieldsOf('available=yes')).available);
  assert.ok((await fieldsOf('ids=not-a-uuid')).ids);
  const repeated = crypto.randomUUID();
  assert.ok((await fieldsOf(`ids=${repeated},${repeated}`)).ids);
  const tooMany = Array.from({ length: 51 }, () => crypto.randomUUID()).join(',');
  assert.ok((await fieldsOf(`ids=${tooMany}`)).ids);
  const seven = Array.from({ length: 7 }, () => crypto.randomUUID()).join(',');
  assert.ok(seven.length > 240);
  const accepted = await read(`ids=${seven}`);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.total, 0);
});
