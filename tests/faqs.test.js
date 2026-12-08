import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp, startFakeWebsite } from './harness.js';

const biogas = { question: 'What is the difference between raw biogas and CBG?', answer: 'CBG is biogas that has been upgraded and compressed.' };
const digestate = { question: 'What is digestate?', answer: 'The material left after digestion.' };
const visit = { question: 'Can I visit a plant?', answer: 'Call the team to arrange a visit.' };

/** @param {import('./harness.js').Client} client @param {string} place */
const publicQuestions = async (client, place) => (await client.get(`/api/public/faqs/${place}`)).body.faqs.map(({ question }) => question);

/** @param {import('./harness.js').Client} staff @param {string} place @param {object} faq */
async function publishedFaq(staff, place, faq) {
  const created = await staff.post(`/api/admin/faqs/${place}`, faq);
  await staff.post(`/api/admin/faqs/${place}/${created.body.faq.id}/publish`);
  return created.body.faq.id;
}

test('a new FAQ is a Draft that the public cannot see until it is published', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const created = await superAdmin.post('/api/admin/faqs/products', biogas);

  assert.equal(created.status, 201);
  assert.equal(created.body.faq.status, 'draft');
  assert.deepEqual(created.body.faq.draft, biogas);
  assert.deepEqual(await publicQuestions(app.client, 'products'), []);

  const published = await superAdmin.post(`/api/admin/faqs/products/${created.body.faq.id}/publish`);

  assert.equal(published.status, 200);
  const [faq] = (await app.client.get('/api/public/faqs/products')).body.faqs;
  assert.deepEqual({ question: faq.question, answer: faq.answer }, biogas);
});

test('each FAQ belongs to one place, and each place keeps its own order', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const biogasId = await publishedFaq(superAdmin, 'products', biogas);
  const digestateId = await publishedFaq(superAdmin, 'products', digestate);
  const visitId = await publishedFaq(superAdmin, 'general', visit);

  assert.deepEqual(await publicQuestions(app.client, 'products'), [biogas.question, digestate.question]);
  assert.deepEqual(await publicQuestions(app.client, 'general'), [visit.question]);

  const reordered = await superAdmin.put('/api/admin/faqs/products/order', { ids: [digestateId, biogasId] });

  assert.equal(reordered.status, 200);
  assert.deepEqual(await publicQuestions(app.client, 'products'), [digestate.question, biogas.question]);
  assert.equal((await superAdmin.put('/api/admin/faqs/products/order', { ids: [digestateId, biogasId, visitId] })).status, 400,
    'an FAQ from another place cannot be ordered here');
  assert.equal((await superAdmin.post(`/api/admin/faqs/products/${visitId}/unpublish`)).status, 404,
    'an FAQ from another place cannot be changed here');
  assert.deepEqual(await publicQuestions(app.client, 'general'), [visit.question]);

  await publishedFaq(superAdmin, 'general', biogas);
  assert.deepEqual(await publicQuestions(app.client, 'general'), [visit.question, biogas.question],
    'a new FAQ goes last in its own place, whatever the other places hold');
});

test('editing a published FAQ changes only the Draft; unpublishing and deleting take it off the website', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const id = await publishedFaq(superAdmin, 'general', visit);
  const otherId = await publishedFaq(superAdmin, 'general', digestate);

  const edited = await superAdmin.put(`/api/admin/faqs/general/${id}`, { ...visit, answer: 'Visits are paused for now.' });

  assert.equal(edited.body.faq.status, 'changed');
  assert.equal((await app.client.get('/api/public/faqs/general')).body.faqs[0].answer, visit.answer);

  await superAdmin.post(`/api/admin/faqs/general/${id}/unpublish`);
  assert.deepEqual(await publicQuestions(app.client, 'general'), [digestate.question]);

  assert.equal((await superAdmin.delete(`/api/admin/faqs/general/${otherId}`)).status, 200);
  assert.deepEqual(await publicQuestions(app.client, 'general'), []);
  assert.deepEqual((await superAdmin.get('/api/admin/faqs/general')).body.faqs.map(({ draft }) => draft.answer), ['Visits are paused for now.']);
});

test('an FAQ needs a question and an answer, and only known places exist', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const empty = await superAdmin.post('/api/admin/faqs/products', { question: ' ', answer: 'x'.repeat(5001) });

  assert.equal(empty.status, 400);
  assert.deepEqual(Object.keys(empty.body.error.fields).sort(), ['answer', 'question']);
  assert.equal((await superAdmin.get('/api/admin/faqs/somewhere')).status, 404);
  assert.equal((await superAdmin.post('/api/admin/faqs/somewhere', biogas)).status, 404);
  assert.equal((await app.client.get('/api/public/faqs/somewhere')).status, 404);
});

test('FAQs need the FAQs Permission: view to see them, edit to change them', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const faqId = await publishedFaq(superAdmin, 'products', biogas);

  assert.equal((await staff.get('/api/admin/faqs/products')).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { faqs: 'view' } });

  assert.equal((await staff.get('/api/admin/faqs/products')).status, 200);
  assert.equal((await staff.post('/api/admin/faqs/products', digestate)).status, 403);
  assert.equal((await staff.put(`/api/admin/faqs/products/${faqId}`, digestate)).status, 403);
  assert.equal((await staff.delete(`/api/admin/faqs/products/${faqId}`)).status, 403);
  assert.equal((await staff.post(`/api/admin/faqs/products/${faqId}/unpublish`)).status, 403);
  assert.equal((await staff.post(`/api/admin/faqs/products/${faqId}/publish`)).status, 403);
  assert.equal((await staff.put('/api/admin/faqs/products/order', { ids: [faqId] })).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { faqs: 'edit' } });

  assert.equal((await staff.post('/api/admin/faqs/general', visit)).status, 201);
});

test('publishing an FAQ refreshes the page that shows its place', async () => {
  const website = await startFakeWebsite();
  const app = await startApp({ config: { website: website.config } });
  const superAdmin = await app.signedInSuperAdmin();

  await publishedFaq(superAdmin, 'products', biogas);
  await publishedFaq(superAdmin, 'general', visit);

  assert.deepEqual(website.requests.map(({ body }) => body), [{ paths: ['/products'] }, { paths: ['/faq'] }]);
});
