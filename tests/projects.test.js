import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { startApp, startFakeWebsite } from './harness.js';

const meerut = {
  title: 'Meerut',
  slug: 'meerut',
  status: 'Feeding in progress',
  region: 'Uttar Pradesh',
  location: 'Khasra No. 1, Village Rajpur Momin, Sardhana, Meerut district, Uttar Pradesh.',
  summary: 'Turns organic feedstock into compressed biogas and organic fertilizer.',
  intro: 'The Meerut plant is now in its feeding process.',
  keyFiguresTitle: 'Daily capacity',
  keyFigures: [
    { label: 'Compressed biogas', value: 10000, decimals: 0, unit: 'kg/day' },
    { label: 'Liquid organic fertilizer', value: 67.5, decimals: 1, unit: 'kilolitres/day' },
  ],
  figureTables: [{
    title: 'What the plant takes in',
    text: 'The plant takes in four organic materials.',
    rows: [{ label: 'Press mud', value: 150, decimals: 0, unit: 'tonnes/day' }],
    total: { label: 'Total feedstock', value: 225, decimals: 0, unit: 'tonnes/day' },
  }],
  steps: [{ title: 'Anaerobic digestion', text: 'Microorganisms break down the material.', noteTitle: 'Where the flow splits', noteText: 'Raw biogas goes to treatment.' }],
  galleryTitle: 'Construction photographs',
  galleryText: 'Photographs taken at the Meerut site.',
  heroImageId: null,
  coverImageId: null,
  detailImages: [],
};

const sitapur = { ...meerut, title: 'Sitapur', slug: 'sitapur', location: 'Sitapur, Uttar Pradesh.' };

/** @param {import('./harness.js').Client} client */
const publicSlugs = async (client) => (await client.get('/api/public/projects')).body.projects.map(({ slug }) => slug);

/** @param {import('./harness.js').Client} staff @param {object} details */
async function publishedProject(staff, details) {
  const created = await staff.post('/api/admin/projects', details);
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  await staff.post(`/api/admin/projects/${created.body.project.id}/publish`);
  return created.body.project;
}

/** @param {import('./harness.js').Client} staff @param {string} alt */
async function uploaded(staff, alt) {
  const data = await sharp({ create: { width: 1200, height: 675, channels: 3, background: '#4e6b3a' } }).png().toBuffer();
  return (await staff.uploadImage({ data, alt })).body.image;
}

test('a new Project is a Draft that the public cannot see until it is published', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const created = await superAdmin.post('/api/admin/projects', meerut);

  assert.equal(created.status, 201);
  assert.equal(created.body.project.status, 'draft');
  assert.deepEqual(await publicSlugs(app.client), []);
  assert.equal((await app.client.get('/api/public/projects/meerut')).status, 404);

  await superAdmin.post(`/api/admin/projects/${created.body.project.id}/publish`);

  const [listed] = (await app.client.get('/api/public/projects')).body.projects;
  assert.deepEqual(
    { title: listed.title, slug: listed.slug, status: listed.status, location: listed.location, region: listed.region, summary: listed.summary },
    { title: 'Meerut', slug: 'meerut', status: meerut.status, location: meerut.location, region: meerut.region, summary: meerut.summary },
  );
  const page = (await app.client.get('/api/public/projects/meerut')).body.project;
  assert.equal(page.intro, meerut.intro);
  assert.deepEqual(page.keyFigures, meerut.keyFigures);
  assert.deepEqual(page.figureTables, meerut.figureTables);
  assert.deepEqual(page.steps, meerut.steps);
  assert.deepEqual(page.faqs, []);
});

test('editing a published Project changes only the Draft; unpublishing hides it without losing it', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const { id } = await publishedProject(superAdmin, meerut);

  const edited = await superAdmin.put(`/api/admin/projects/${id}`, { ...meerut, status: 'Operating' });

  assert.equal(edited.body.project.status, 'changed');
  assert.equal((await app.client.get('/api/public/projects/meerut')).body.project.status, meerut.status);

  await superAdmin.post(`/api/admin/projects/${id}/unpublish`);

  assert.deepEqual(await publicSlugs(app.client), []);
  assert.equal((await app.client.get('/api/public/projects/meerut')).status, 404);
  assert.equal((await superAdmin.get('/api/admin/projects')).body.projects[0].draft.status, 'Operating');
});

test('a Project Gallery has a hero image, a cover image and ordered, captioned detail images', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const aerial = await uploaded(superAdmin, 'Aerial view of the Meerut plant');
  const platform = await uploaded(superAdmin, 'The digester platform');
  const sheds = await uploaded(superAdmin, 'Sheds under construction');

  const { id } = await publishedProject(superAdmin, {
    ...meerut,
    heroImageId: aerial.id,
    coverImageId: sheds.id,
    detailImages: [{ imageId: platform.id, caption: 'Digester platform' }, { imageId: aerial.id, caption: 'From the air' }],
  });

  const page = (await app.client.get('/api/public/projects/meerut')).body.project;
  assert.equal(page.heroImage.alt, 'Aerial view of the Meerut plant');
  assert.equal(page.coverImage.alt, 'Sheds under construction');
  assert.deepEqual(page.detailImages.map(({ image, caption }) => [image.alt, caption]), [['The digester platform', 'Digester platform'], ['Aerial view of the Meerut plant', 'From the air']]);
  assert.equal((await app.client.get('/api/public/projects')).body.projects[0].coverImage.sizes.small.url, sheds.sizes.small.url);

  await superAdmin.put(`/api/admin/projects/${id}`, { ...meerut, heroImageId: aerial.id, detailImages: [{ imageId: aerial.id, caption: 'From the air' }] });
  await superAdmin.post(`/api/admin/projects/${id}/publish`);

  const changed = (await app.client.get('/api/public/projects/meerut')).body.project;
  assert.equal(changed.coverImage, null);
  assert.deepEqual(changed.detailImages.map(({ caption }) => caption), ['From the air']);
});

test('Project images must come from the image library', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const response = await superAdmin.post('/api/admin/projects', {
    ...meerut,
    heroImageId: crypto.randomUUID(),
    coverImageId: 'not an id',
    detailImages: [{ imageId: crypto.randomUUID(), caption: 'Missing' }],
  });

  assert.equal(response.status, 400);
  assert.deepEqual(Object.keys(response.body.error.fields).sort(), ['coverImageId', 'detailImages', 'heroImageId']);
});

test('a Project needs a title, a status, a location and a summary, and figures must be numbers', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const empty = await superAdmin.post('/api/admin/projects', { title: ' ' });

  assert.equal(empty.status, 400);
  assert.deepEqual(Object.keys(empty.body.error.fields).sort(), ['location', 'status', 'summary', 'title']);
  const badFigure = await superAdmin.post('/api/admin/projects', { ...meerut, keyFigures: [{ label: 'Gas', value: 'lots', decimals: 0, unit: 'kg/day' }] });
  assert.equal(badFigure.status, 400);
  assert.ok(badFigure.body.error.fields.keyFigures);
  const badStep = await superAdmin.post('/api/admin/projects', { ...meerut, steps: [{ title: '', text: 'x', noteTitle: '', noteText: '' }] });
  assert.equal(badStep.status, 400);
  assert.ok(badStep.body.error.fields.steps);
});

test('Project slugs are suggested from the title, never shared, and keep existing addresses', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const suggested = await superAdmin.post('/api/admin/projects', { ...sitapur, slug: '' });
  assert.equal(suggested.body.project.draft.slug, 'sitapur');
  const taken = await superAdmin.post('/api/admin/projects', { ...meerut, slug: 'sitapur' });
  assert.equal(taken.status, 400);
  assert.ok(taken.body.error.fields.slug);

  await publishedProject(superAdmin, meerut);

  assert.equal((await app.client.get('/api/public/projects/meerut')).status, 200);
  assert.equal((await app.client.get('/api/public/projects/somewhere')).status, 404);
});

test('Projects appear in the order Staff members set', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const first = await publishedProject(superAdmin, meerut);
  const second = await publishedProject(superAdmin, sitapur);

  assert.deepEqual(await publicSlugs(app.client), ['meerut', 'sitapur']);

  await superAdmin.put('/api/admin/projects/order', { ids: [second.id, first.id] });

  assert.deepEqual(await publicSlugs(app.client), ['sitapur', 'meerut']);
});

test('Projects need the Projects Permission: view to see them, edit to change them', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const project = await publishedProject(superAdmin, meerut);

  assert.equal((await staff.get('/api/admin/projects')).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { projects: 'view' } });

  assert.equal((await staff.get('/api/admin/projects')).status, 200);
  assert.equal((await staff.post('/api/admin/projects', sitapur)).status, 403);
  assert.equal((await staff.put(`/api/admin/projects/${project.id}`, meerut)).status, 403);
  assert.equal((await staff.post(`/api/admin/projects/${project.id}/unpublish`)).status, 403);
  assert.equal((await staff.put('/api/admin/projects/order', { ids: [project.id] })).status, 403);
  assert.equal((await staff.delete(`/api/admin/projects/${project.id}`)).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { projects: 'edit' } });

  assert.equal((await staff.post('/api/admin/projects', sitapur)).status, 201);
});

test('publishing a Project refreshes every page that shows Projects, including its old address after a slug change', async () => {
  const website = await startFakeWebsite();
  const app = await startApp({ config: { website: website.config } });
  const superAdmin = await app.signedInSuperAdmin();
  const project = await publishedProject(superAdmin, meerut);

  assert.deepEqual(website.requests.map(({ body }) => body), [{ paths: ['/', '/projects', '/about', '/contact', '/gallery', '/projects/meerut'] }]);

  website.requests.length = 0;
  await superAdmin.put(`/api/admin/projects/${project.id}`, { ...meerut, slug: 'meerut-plant' });
  await superAdmin.post(`/api/admin/projects/${project.id}/publish`);

  assert.deepEqual(website.requests.map(({ body }) => body.paths.filter((path) => path.startsWith('/projects/')).sort()), [['/projects/meerut', '/projects/meerut-plant']]);
});
