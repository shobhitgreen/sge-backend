import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { startApp, startFakeWebsite } from './harness.js';

const admin = '/api/admin/seo';
const published = '/api/public/seo';
const sitemap = '/api/public/sitemap';

function expect(response, status) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
}

test('fixed SEO and defaults have separate Draft and Published values and require SEO permission', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const grant = (level) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { seo: level } });
  expect(await app.client.get(admin), 401);
  expect(await staff.get(admin), 403);
  expect(await grant('view'), 200);
  expect(await staff.get(admin), 200);
  expect(await staff.put(`${admin}/home`, { title: 'Denied' }), 403);
  expect(await staff.post(`${admin}/home/publish`), 403);
  expect(await grant('edit'), 200);
  const before = expect(await app.client.get(`${published}/home`), 200).seo;
  assert.ok(before.title && before.description);
  expect(await staff.put(`${admin}/defaults`, { title: 'Company title', description: 'Company description' }), 200);
  assert.deepEqual(expect(await app.client.get(`${published}/home`), 200).seo, before);
  expect(await staff.post(`${admin}/defaults/publish`), 200);
  expect(await staff.put(`${admin}/home`, { title: 'A new home title', description: '' }), 200);
  assert.equal(expect(await app.client.get(`${published}/home`), 200).seo.title, 'Company title');
  expect(await staff.post(`${admin}/home/publish`), 200);
  assert.deepEqual(expect(await app.client.get(`${published}/home`), 200).seo,
    { title: 'A new home title', description: 'Company description', image: null });
  expect(await staff.put(`${admin}/defaults`, { title: '', description: '' }), 400);
  expect(await app.client.get(`${published}/unknown`), 404);
  assert.deepEqual(expect(await app.client.get(sitemap), 200).paths, ['/', '/about', '/products', '/projects', '/gallery', '/learn', '/contact', '/faq']);
});

test('Published Products, Projects and Blog Posts resolve SEO and appear in the sitemap', async () => {
  const website = await startFakeWebsite();
  const app = await startApp({ config: { website: website.config } });
  const { superAdmin, staff, id } = await app.withStaffMember();
  const { category } = expect(await superAdmin.post('/api/admin/blog/categories', { name: 'Biogas' }), 201);
  const data = await sharp({ create: { width: 12, height: 8, channels: 3, background: 'green' } }).png().toBuffer();
  const { image } = expect(await superAdmin.uploadImage({ data, alt: 'Biogas plant' }), 201);
  const { image: overrideImage } = expect(await superAdmin.uploadImage({ data, alt: 'Custom sharing image' }), 201);
  assert.notEqual(overrideImage.id, image.id);
  const fallback = { title: 'Company', description: 'Company description', imageId: image.id };
  expect(await superAdmin.put(`${admin}/defaults`, fallback), 200);
  expect(await superAdmin.post(`${admin}/defaults/publish`), 200);
  const { product: legacy } = expect(await superAdmin.post('/api/admin/products', {
    name: 'Legacy Product', slug: 'legacy-product', description: 'Existing product.', kind: 'display-only',
  }), 201);
  expect(await superAdmin.post(`/api/admin/products/${legacy.id}/publish`), 200);
  assert.deepEqual(website.requests.at(-1).body, { paths: ['/products', '/products/legacy-product'] });
  expect(await superAdmin.post(`/api/admin/products/${legacy.id}/unpublish`), 200);
  const samples = [
    { path: '/api/admin/products', area: 'products', section: 'products', item: 'product',
      input: { name: 'Fertilizer', description: 'Organic fertilizer', kind: 'display-only' } },
    { path: '/api/admin/projects', area: 'projects', section: 'projects', item: 'project',
      input: { title: 'Example plant', status: 'In development', location: 'Meerut', summary: 'About the plant' } },
    { path: '/api/admin/blog/posts', area: 'blog', section: 'learn', item: 'post',
      input: { title: 'Biogas essentials', excerpt: 'A guide', categoryId: category.id, body: [{ type: 'paragraph', text: 'An article.' }] } },
  ];
  const expectedPaths = [];
  for (const { path, area, section, item, input } of samples) {
    const grant = (level) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { [area]: level } });
    expect(await grant('view'), 200);
    expect(await staff.post(path, input), 403);
    expect(await grant('edit'), 200);
    expect(await staff.post(path, { ...input, seo: { imageId: 'unknown' } }), 400);
    const created = expect(await staff.post(path, { ...input, seo: { title: `Search title for ${item}` } }), 201)[item];
    const url = `${published}/${section}/${created.draft.slug}`;
    const itemPath = `/${section}/${created.draft.slug}`;
    expect(await app.client.get(url), 404);
    assert.ok(!expect(await app.client.get(sitemap), 200).paths.includes(itemPath));
    const itemApi = `${path}/${created.id}`;
    expect(await staff.put(itemApi, { ...input, slug: created.draft.slug }), 200);
    expect(await staff.post(`${itemApi}/publish`), 200);
    const { seo } = expect(await app.client.get(url), 200);
    assert.equal(seo.title, `Search title for ${item}`);
    assert.equal(seo.description, fallback.description);
    assert.equal(seo.image.id, image.id);
    const editedSeo = { title: '', description: 'Custom description', imageId: overrideImage.id };
    expect(await staff.put(itemApi, { ...input, slug: 'updated', seo: editedSeo }), 200);
    assert.equal(expect(await app.client.get(url), 200).seo.title, `Search title for ${item}`);
    const newUrl = `${published}/${section}/updated`;
    expect(await app.client.get(newUrl), 404);
    expect(await staff.post(`${itemApi}/publish`), 200);
    const updated = expect(await app.client.get(newUrl), 200).seo;
    assert.equal(updated.title, fallback.title);
    assert.equal(updated.description, editedSeo.description);
    assert.equal(updated.image.id, overrideImage.id);
    expect(await app.client.get(url), 404);
    expectedPaths.push(`/${section}/updated`);
  }
  const currentPaths = expect(await app.client.get(sitemap), 200).paths;
  assert.ok(expectedPaths.every((path) => currentPaths.includes(path)));
  const { posts } = expect(await superAdmin.get('/api/admin/blog/posts'), 200);
  expect(await superAdmin.post(`/api/admin/blog/posts/${posts[0].id}/unpublish`), 200);
  expect(await app.client.get(`${published}/learn/updated`), 404);
  assert.ok(!expect(await app.client.get(sitemap), 200).paths.includes('/learn/updated'));
});

test('existing website SEO imports as Published and rerunning the import keeps staff changes', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  expect(await staff.put(`${admin}/about`, { title: 'About Draft' }), 200);
  const imported = await app.importContent();
  assert.equal(imported.code, 0, imported.output);
  const home = expect(await app.client.get(`${published}/home`), 200).seo;
  assert.equal(home.title, 'Compressed biogas and organic fertilizer plants');
  assert.match(home.description, /develops compressed biogas and organic fertilizer plants across India/);
  assert.equal(expect(await app.client.get(`${published}/about`), 200).seo.title, 'About us');
  const { pages } = expect(await staff.get(admin), 200);
  assert.equal(pages.find(({ key }) => key === 'about').draft.title, 'About Draft');
  assert.equal(expect(await app.client.get(`${published}/projects/meerut`), 200).seo.title, 'Meerut project');
  assert.equal(expect(await app.client.get(`${published}/learn/what-is-cbg`), 200).seo.title, 'What compressed biogas is');
  const { paths } = expect(await app.client.get(sitemap), 200);
  assert.ok(paths.includes('/products/cbg') && paths.includes('/projects/meerut'));
  assert.equal(paths.filter((path) => path.startsWith('/learn/')).length, 8);
  expect(await staff.put(`${admin}/home`, { title: 'Updated home' }), 200);
  expect(await staff.post(`${admin}/home/publish`), 200);
  const again = await app.importContent();
  assert.equal(again.code, 0, again.output);
  assert.equal(expect(await app.client.get(`${published}/home`), 200).seo.title, 'Updated home');
});
