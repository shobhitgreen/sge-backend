import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { startApp, startFakeWebsite } from './harness.js';

const uttam = { name: 'Uttam Prakash Tiwari', role: 'Founder & Managing Director' };
const shailee = { name: 'Shailee Tiwari', role: 'Founder & CEO' };
const prince = { name: 'Prince Gandhi', role: 'Founder & CTO' };

/** @param {import('./harness.js').Client} client */
const publicNames = async (client) => (await client.get('/api/public/team-members')).body.teamMembers.map(({ name }) => name);

/** @param {import('./harness.js').Client} staff @param {object} details */
async function publishedMember(staff, details) {
  const created = await staff.post('/api/admin/team', details);
  await staff.post(`/api/admin/team/${created.body.teamMember.id}/publish`);
  return created.body.teamMember.id;
}

test('a new Team Member is a Draft that the public cannot see until it is published', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const created = await superAdmin.post('/api/admin/team', uttam);

  assert.equal(created.status, 201);
  assert.equal(created.body.teamMember.status, 'draft');
  assert.deepEqual((await app.client.get('/api/public/team-members')).body.teamMembers, []);

  const published = await superAdmin.post(`/api/admin/team/${created.body.teamMember.id}/publish`);

  assert.equal(published.status, 200);
  assert.equal(published.body.teamMember.status, 'published');
  const visible = (await app.client.get('/api/public/team-members')).body.teamMembers;
  assert.deepEqual(visible.map(({ name, role, image }) => ({ name, role, image })), [{ ...uttam, image: null }]);
});

test('editing a published Team Member changes only the Draft until it is published again', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const id = await publishedMember(superAdmin, uttam);

  const edited = await superAdmin.put(`/api/admin/team/${id}`, { ...uttam, role: 'Managing Director' });

  assert.equal(edited.status, 200);
  assert.equal(edited.body.teamMember.status, 'changed');
  assert.equal(edited.body.teamMember.draft.role, 'Managing Director');
  assert.equal(edited.body.teamMember.published.role, uttam.role);
  assert.equal((await app.client.get('/api/public/team-members')).body.teamMembers[0].role, uttam.role);

  await superAdmin.post(`/api/admin/team/${id}/publish`);

  assert.equal((await app.client.get('/api/public/team-members')).body.teamMembers[0].role, 'Managing Director');
  assert.equal((await superAdmin.get('/api/admin/team')).body.teamMembers[0].status, 'published');
});

test('unpublishing hides a Team Member from the public but keeps it for Staff members', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const id = await publishedMember(superAdmin, uttam);

  const hidden = await superAdmin.post(`/api/admin/team/${id}/unpublish`);

  assert.equal(hidden.status, 200);
  assert.equal(hidden.body.teamMember.status, 'draft');
  assert.deepEqual(await publicNames(app.client), []);
  assert.deepEqual((await superAdmin.get('/api/admin/team')).body.teamMembers.map(({ draft }) => draft.name), [uttam.name]);
});

test('Team Members appear in the order Staff members set, and new ones go last', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const uttamId = await publishedMember(superAdmin, uttam);
  const shaileeId = await publishedMember(superAdmin, shailee);
  const princeId = await publishedMember(superAdmin, prince);

  assert.deepEqual(await publicNames(app.client), [uttam.name, shailee.name, prince.name]);

  const reordered = await superAdmin.put('/api/admin/team/order', { ids: [princeId, uttamId, shaileeId] });

  assert.equal(reordered.status, 200);
  assert.deepEqual(reordered.body.teamMembers.map(({ id }) => id), [princeId, uttamId, shaileeId]);
  assert.deepEqual(await publicNames(app.client), [prince.name, uttam.name, shailee.name]);
});

test('a new order must list every Team Member exactly once', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const uttamId = await publishedMember(superAdmin, uttam);
  const shaileeId = await publishedMember(superAdmin, shailee);

  for (const ids of [[uttamId], [uttamId, uttamId], [uttamId, shaileeId, crypto.randomUUID()], 'not a list']) {
    const response = await superAdmin.put('/api/admin/team/order', { ids });
    assert.equal(response.status, 400, JSON.stringify(ids));
    assert.ok(response.body.error.fields.ids);
  }
  assert.deepEqual(await publicNames(app.client), [uttam.name, shailee.name]);
});

test('removing a Team Member takes them off the website for good', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const id = await publishedMember(superAdmin, uttam);
  await publishedMember(superAdmin, shailee);

  const removed = await superAdmin.delete(`/api/admin/team/${id}`);

  assert.equal(removed.status, 200);
  assert.deepEqual(await publicNames(app.client), [shailee.name]);
  assert.equal((await superAdmin.post(`/api/admin/team/${id}/publish`)).status, 404);
});

test('a Team Member needs a name and a role, and a photo must come from the image library', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const empty = await superAdmin.post('/api/admin/team', { name: '  ', imageId: crypto.randomUUID() });

  assert.equal(empty.status, 400);
  assert.deepEqual(Object.keys(empty.body.error.fields).sort(), ['imageId', 'name', 'role']);
  assert.equal((await superAdmin.put(`/api/admin/team/${crypto.randomUUID()}`, uttam)).status, 404);
  assert.equal((await superAdmin.post('/api/admin/team/not-an-id/publish')).status, 404);
});

test('a published photo is shown on the website with its sizes and description', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const photo = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#2e7d32' } }).png().toBuffer();
  const { image } = (await superAdmin.uploadImage({ data: photo, alt: 'Portrait of Uttam' })).body;

  await publishedMember(superAdmin, { ...uttam, imageId: image.id });

  const [member] = (await app.client.get('/api/public/team-members')).body.teamMembers;
  assert.equal(member.image.alt, 'Portrait of Uttam');
  assert.deepEqual(member.image.sizes.small, image.sizes.small);
});

test('Team Members need the Team Permission: view to see them, edit to change them', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const memberId = await publishedMember(superAdmin, uttam);

  assert.equal((await staff.get('/api/admin/team')).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { team: 'view' } });

  assert.equal((await staff.get('/api/admin/team')).status, 200);
  assert.equal((await staff.post('/api/admin/team', shailee)).status, 403);
  assert.equal((await staff.post(`/api/admin/team/${memberId}/unpublish`)).status, 403);
  assert.equal((await staff.put('/api/admin/team/order', { ids: [memberId] })).status, 403);
  assert.equal((await staff.delete(`/api/admin/team/${memberId}`)).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { team: 'edit' } });

  assert.equal((await staff.delete(`/api/admin/team/${memberId}`)).status, 403);
  assert.equal((await staff.post(`/api/admin/team/${memberId}/unpublish`)).status, 200);
  assert.equal((await staff.post('/api/admin/team', shailee)).status, 201);
  assert.equal((await superAdmin.delete(`/api/admin/team/${memberId}`)).status, 200);
  assert.equal((await app.newClient().get('/api/admin/team')).status, 401);
});

test('publishing, unpublishing, reordering and removing ask the website to refresh the About page', async () => {
  const website = await startFakeWebsite();
  const app = await startApp({ config: { website: website.config } });
  const superAdmin = await app.signedInSuperAdmin();
  const created = (await superAdmin.post('/api/admin/team', uttam)).body.teamMember;
  await superAdmin.put(`/api/admin/team/${created.id}`, shailee);

  assert.equal(website.requests.length, 0, 'saving a Draft does not change the website');

  const published = await superAdmin.post(`/api/admin/team/${created.id}/publish`);
  await superAdmin.put('/api/admin/team/order', { ids: [created.id] });
  await superAdmin.post(`/api/admin/team/${created.id}/unpublish`);
  await superAdmin.delete(`/api/admin/team/${created.id}`);

  assert.equal(published.body.website, 'refreshed');
  assert.equal(website.requests.length, 3, 'removing a hidden Team Member does not change the website');
  for (const request of website.requests) {
    assert.equal(request.path, '/api/revalidate');
    assert.equal(request.authorization, `Bearer ${website.revalidateSecret}`);
    assert.deepEqual(request.body, { paths: ['/about'] });
  }
});

test('publishing still works when the website cannot refresh, and says so', async () => {
  const website = await startFakeWebsite({ status: 500 });
  const app = await startApp({ config: { website: website.config } });
  const superAdmin = await app.signedInSuperAdmin();
  const created = (await superAdmin.post('/api/admin/team', uttam)).body.teamMember;

  const published = await superAdmin.post(`/api/admin/team/${created.id}/publish`);

  assert.equal(published.status, 200);
  assert.equal(published.body.website, 'failed');
  assert.deepEqual(await publicNames(app.client), [uttam.name]);
});
