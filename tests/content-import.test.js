import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const existingTeamMembers = [
  ['Uttam Prakash Tiwari', 'Founder & Managing Director', false],
  ['Shailee Tiwari', 'Founder & CEO', false],
  ['Prince Gandhi', 'Founder & CTO', false],
  ['Sundeep Pandey', 'Chief Product Manager', true],
  ['Dr. Srinivas Rao', 'Research Officer', true],
  ['Dr. Shubham Tiwari', 'Marketing Manager', true],
];

test('the content import publishes the six existing Team Members, with their photos, in order', async () => {
  const app = await startApp();

  const imported = await app.importContent();

  assert.equal(imported.code, 0, imported.output);
  const members = (await app.client.get('/api/public/team-members')).body.teamMembers;
  assert.deepEqual(members.map(({ name, role, image }) => [name, role, image !== null]), existingTeamMembers);
  const photo = await app.client.fetchPublic(members[3].image.sizes.small.url);
  assert.equal(photo.status, 200);
  assert.equal(photo.type, 'image/webp');
});

test('the content import publishes the existing Products FAQs in order, and General FAQs start empty', async () => {
  const app = await startApp();

  await app.importContent();
  await app.importContent();

  const questions = (await app.client.get('/api/public/faqs/products')).body.faqs.map(({ question }) => question);
  assert.equal(questions.length, 8);
  assert.equal(questions[0], 'What is the difference between raw biogas and CBG?');
  assert.equal(questions[7], 'Where are nutrient content and application rates?');
  assert.deepEqual((await app.client.get('/api/public/faqs/general')).body.faqs, []);
});

test('the content import publishes the three existing Products with their slugs, kinds and images', async () => {
  const app = await startApp();

  await app.importContent();
  await app.importContent();

  const catalog = (await app.client.get('/api/public/products')).body.products;
  const products = await Promise.all(catalog.map(async ({ slug }) =>
    (await app.client.get(`/api/public/productDetails/${slug}`)).body.product));
  assert.deepEqual(products.map(({ slug, kind, quotationLink }) => [slug, kind, quotationLink]), [
    ['cbg', 'display-only', false],
    ['dry-fertilizer', 'orderable', false],
    ['liquid-fertilizer', 'orderable', false],
  ]);
  assert.equal(products[1].name, 'Dry organic fertilizer');
  assert.deepEqual(products[1].learnMore, { href: '/learn/slurry-myth-and-fact', label: 'Myths and facts about slurry fertilizer' });
  assert.equal(products[1].description.split('\n\n').length, 2);
  assert.ok(products.every(({ images }) => images.length === 1));
  const photo = await app.client.fetchPublic(products[0].images[0].sizes.small.url);
  assert.equal(photo.status, 200);
});

test('the content import publishes the Meerut Project at its address, with its gallery and FAQs', async () => {
  const app = await startApp();

  await app.importContent();
  await app.importContent();

  assert.deepEqual((await app.client.get('/api/public/projects')).body.projects.map(({ slug }) => slug), ['meerut']);
  const project = (await app.client.get('/api/public/projects/meerut')).body.project;
  assert.equal(project.status, 'Feeding in progress');
  assert.deepEqual(project.keyFigures.map(({ value }) => value), [10000, 40, 67.5]);
  assert.equal(project.figureTables[0].total.value, 225);
  assert.equal(project.steps.length, 4);
  assert.equal(project.detailImages.length, 9);
  assert.equal(project.detailImages[3].caption, 'Digester platform during construction');
  assert.equal(project.heroImage.id, project.coverImage.id, 'one photo shared by the hero, the cover and the gallery is imported once');
  assert.equal(project.faqs.length, 6);
  assert.equal(project.faqs[0].question, 'Where is the project?');
});

test('running the content import again does not bring back items Staff members removed', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  await app.importContent();
  const [firstFaq] = (await superAdmin.get('/api/admin/faqs/products')).body.faqs;
  const [firstMember] = (await superAdmin.get('/api/admin/team')).body.teamMembers;
  await superAdmin.delete(`/api/admin/faqs/products/${firstFaq.id}`);
  await superAdmin.delete(`/api/admin/team/${firstMember.id}`);

  await app.importContent();

  assert.equal((await superAdmin.get('/api/admin/faqs/products')).body.faqs.length, 7);
  assert.equal((await superAdmin.get('/api/admin/team')).body.teamMembers.length, 5);
});

test('running the content import again adds nothing and keeps Staff members’ edits', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  await app.importContent();
  const [first] = (await superAdmin.get('/api/admin/team')).body.teamMembers;
  await superAdmin.put(`/api/admin/team/${first.id}`, { name: first.draft.name, role: 'Managing Director' });
  const imagesBefore = (await superAdmin.get('/api/admin/images')).body.images.length;

  const again = await app.importContent();

  assert.equal(again.code, 0, again.output);
  const members = (await superAdmin.get('/api/admin/team')).body.teamMembers;
  assert.equal(members.length, 6);
  assert.equal(members[0].draft.role, 'Managing Director');
  assert.equal((await superAdmin.get('/api/admin/images')).body.images.length, imagesBefore);
});
