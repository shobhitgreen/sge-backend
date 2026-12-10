import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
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

  await superAdmin.post(`/api/admin/products/${created.body.product.id}/publish`);

  const [product] = await publicProducts(app.client);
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

  await superAdmin.post(`/api/admin/products/${id}/unpublish`);

  assert.deepEqual(await publicProducts(app.client), []);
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

  const [displayOnly, orderable] = await publicProducts(app.client);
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

  const [product] = await publicProducts(app.client);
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
