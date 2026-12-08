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
