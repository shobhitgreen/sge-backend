import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp, startFakeWebsite } from './harness.js';

const project = {
  title: 'Meerut', slug: 'meerut', status: 'Feeding in progress', region: 'Uttar Pradesh', location: 'Sardhana, Meerut.',
  summary: 'A compressed biogas plant.', intro: '', keyFiguresTitle: '', keyFigures: [], figureTables: [], steps: [],
  galleryTitle: '', galleryText: '', heroImageId: null, coverImageId: null, detailImages: [],
};
const product = {
  name: 'Dry organic fertilizer', slug: 'dry-fertilizer', description: 'From digestate.', imageIds: [], benefits: [],
  kind: 'orderable', quotationLink: false, learnMore: null, packSizes: [],
};
const where = { question: 'Where is the project?', answer: 'Sardhana, Meerut district.' };
const stage = { question: 'What stage is the plant at?', answer: 'Feeding in progress.' };
const bags = { question: 'What bag sizes are there?', answer: '25 kg and 50 kg.' };

/** @param {import('./harness.js').Client} staff @param {string} path @param {object} details @param {string} name */
async function published(staff, path, details, name) {
  const created = await staff.post(path, details);
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  await staff.post(`${path}/${created.body[name].id}/publish`);
  return created.body[name].id;
}

test('each Project has its own FAQs, in their own order, shown on the Project page', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const projectId = await published(superAdmin, '/api/admin/projects', project, 'project');
  const otherId = await published(superAdmin, '/api/admin/projects', { ...project, title: 'Sitapur', slug: 'sitapur' }, 'project');
  const place = `project:${projectId}`;

  const whereId = await published(superAdmin, `/api/admin/faqs/${place}`, where, 'faq');
  const stageId = await published(superAdmin, `/api/admin/faqs/${place}`, stage, 'faq');
  await superAdmin.post(`/api/admin/faqs/${place}`, bags);
  await published(superAdmin, `/api/admin/faqs/project:${otherId}`, bags, 'faq');

  const questions = async () => (await app.client.get('/api/public/projects/meerut')).body.project.faqs.map(({ question }) => question);
  assert.deepEqual(await questions(), [where.question, stage.question], 'Drafts and other Projects’ FAQs are not shown');

  await superAdmin.put(`/api/admin/faqs/${place}/order`, { ids: [stageId, whereId, (await superAdmin.get(`/api/admin/faqs/${place}`)).body.faqs[2].id] });

  assert.deepEqual(await questions(), [stage.question, where.question]);
});

test('each Product has its own FAQs, shown with it on the Products page', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const productId = await published(superAdmin, '/api/admin/products', product, 'product');
  await published(superAdmin, '/api/admin/products', { ...product, name: 'Liquid organic fertilizer', slug: 'liquid-fertilizer' }, 'product');

  await published(superAdmin, `/api/admin/faqs/product:${productId}`, bags, 'faq');
  await superAdmin.post(`/api/admin/faqs/product:${productId}`, where);

  const [dry, liquid] = await Promise.all(['dry-fertilizer', 'liquid-fertilizer'].map(async (slug) =>
    (await app.client.get(`/api/public/productDetails/${slug}`)).body.product));
  assert.deepEqual(dry.faqs.map(({ question, answer }) => ({ question, answer })), [bags]);
  assert.deepEqual(liquid.faqs, []);
  assert.deepEqual((await app.client.get('/api/public/faqs/products')).body.faqs, [], 'the Products page list is separate');
});

test('only existing Products and Projects are FAQ places', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  for (const place of [`project:${crypto.randomUUID()}`, `product:${crypto.randomUUID()}`, 'project:not-an-id', 'team:x']) {
    assert.equal((await superAdmin.get(`/api/admin/faqs/${place}`)).status, 404, place);
    assert.equal((await superAdmin.post(`/api/admin/faqs/${place}`, where)).status, 404, place);
  }
  assert.equal((await app.client.get(`/api/public/faqs/project:${crypto.randomUUID()}`)).status, 404);
});

test('the FAQs of a Project or Product that is not on the website are not public', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const projectId = await published(superAdmin, '/api/admin/projects', project, 'project');
  const productId = (await superAdmin.post('/api/admin/products', product)).body.product.id;
  await published(superAdmin, `/api/admin/faqs/project:${projectId}`, where, 'faq');
  await published(superAdmin, `/api/admin/faqs/product:${productId}`, bags, 'faq');
  assert.equal((await app.client.get(`/api/public/faqs/project:${projectId}`)).body.faqs[0].question, where.question);

  await superAdmin.post(`/api/admin/projects/${projectId}/unpublish`);

  assert.equal((await app.client.get(`/api/public/faqs/project:${projectId}`)).status, 404);
  assert.equal((await app.client.get(`/api/public/faqs/product:${productId}`)).status, 404, 'a Draft Product');
});

test('Project and Product FAQs need the FAQs Permission, not the Projects or Products one', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const projectId = await published(superAdmin, '/api/admin/projects', project, 'project');
  const productId = await published(superAdmin, '/api/admin/products', product, 'product');
  const places = [`project:${projectId}`, `product:${productId}`];

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { projects: 'edit', products: 'edit' } });
  for (const place of places) {
    assert.equal((await staff.get(`/api/admin/faqs/${place}`)).status, 403, place);
    assert.equal((await staff.post(`/api/admin/faqs/${place}`, where)).status, 403, place);
  }

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { faqs: 'view' } });
  for (const place of places) {
    assert.equal((await staff.get(`/api/admin/faqs/${place}`)).status, 200, place);
    assert.equal((await staff.post(`/api/admin/faqs/${place}`, where)).status, 403, place);
  }
});

test('removing a Project or a Product removes its FAQs', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const projectId = await published(superAdmin, '/api/admin/projects', project, 'project');
  const productId = await published(superAdmin, '/api/admin/products', product, 'product');
  await published(superAdmin, `/api/admin/faqs/project:${projectId}`, where, 'faq');
  await published(superAdmin, `/api/admin/faqs/product:${productId}`, bags, 'faq');

  await superAdmin.delete(`/api/admin/projects/${projectId}`);
  await superAdmin.delete(`/api/admin/products/${productId}`);

  const again = await published(superAdmin, '/api/admin/projects', project, 'project');
  assert.deepEqual((await superAdmin.get(`/api/admin/faqs/project:${again}`)).body.faqs, []);
  assert.equal((await superAdmin.get(`/api/admin/faqs/project:${projectId}`)).status, 404);
});

test('Staff members with the FAQs Permission see every FAQ place, named', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const projectId = await published(superAdmin, '/api/admin/projects', project, 'project');
  const productId = (await superAdmin.post('/api/admin/products', product)).body.product.id;

  assert.equal((await staff.get('/api/admin/faqs/places')).status, 403);
  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { faqs: 'view' } });

  const { places } = (await staff.get('/api/admin/faqs/places')).body;
  assert.deepEqual(places.map(({ place, label, page }) => [place, label, page]), [
    ['products', 'Products page', '/products'],
    ['general', 'General', '/faq'],
    [`product:${productId}`, 'Product: Dry organic fertilizer', '/products/dry-fertilizer'],
    [`project:${projectId}`, 'Project: Meerut', '/projects/meerut'],
  ]);
});

test('publishing scoped FAQs refreshes their published detail pages', async () => {
  const website = await startFakeWebsite();
  const app = await startApp({ config: { website: website.config } });
  const superAdmin = await app.signedInSuperAdmin();
  const projectId = await published(superAdmin, '/api/admin/projects', project, 'project');
  const productId = await published(superAdmin, '/api/admin/products', product, 'product');
  const edited = await superAdmin.put(`/api/admin/products/${productId}`, { ...product, slug: 'fertilizer-draft' });
  assert.equal(edited.status, 200);
  website.requests.length = 0;

  await published(superAdmin, `/api/admin/faqs/project:${projectId}`, where, 'faq');
  await published(superAdmin, `/api/admin/faqs/product:${productId}`, bags, 'faq');

  assert.deepEqual(website.requests.map(({ body }) => body), [{ paths: ['/projects/meerut'] }, { paths: ['/products/dry-fertilizer'] }]);
  const { places } = (await superAdmin.get('/api/admin/faqs/places')).body;
  assert.equal(places.find(({ place }) => place === `product:${productId}`).page, '/products/dry-fertilizer');
});
