import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { startApp, startFakeWebsite } from './harness.js';

const photoFile = () => sharp({ create: { width: 8, height: 8, channels: 3, background: 'green' } }).png().toBuffer();

test('custom Albums publish snapshots, preserve photo and Album order, and can be hidden or removed', async () => {
  const website = await startFakeWebsite();
  const app = await startApp({ config: { website: website.config } });
  const staff = await app.signedInSuperAdmin();
  const data = await photoFile();
  const first = (await staff.uploadImage({ data, alt: 'First photo' })).body.image;
  const second = (await staff.uploadImage({ data, alt: 'Second photo' })).body.image;
  const photos = [{ imageId: first.id, caption: 'At the entrance' }, { imageId: second.id, caption: 'On the site' }];
  const root = '/api/admin/gallery';
  const publicAlbums = async () => (await app.client.get('/api/public/albums')).body.albums;

  assert.equal((await staff.post(root, { title: 'Invalid', photos: [photos[0], photos[0]] })).status, 400);
  assert.equal((await staff.post(root, { title: 'Invalid', photos: [{ imageId: 'missing' }] })).status, 400);
  const created = await staff.post(root, { title: 'Site visit', photos });
  assert.equal(created.status, 201);
  const { id } = created.body.album;
  assert.deepEqual(await publicAlbums(), []);
  assert.equal((await staff.post(`${root}/${id}/publish`)).status, 200);
  const edited = await staff.put(`${root}/${id}`, { title: 'Summer site visit', photos: [...photos].reverse() });
  assert.equal(edited.body.album.status, 'changed');
  const [live] = await publicAlbums();
  assert.equal(live.title, 'Site visit');
  assert.deepEqual(live.photos.map(({ image, caption }) => [image.id, caption]), photos.map(({ imageId, caption }) => [imageId, caption]));
  assert.equal(typeof live.photos[0].image.sizes.large.url, 'string');
  await staff.post(`${root}/${id}/publish`);
  assert.deepEqual((await publicAlbums())[0].photos.map(({ image }) => image.id), [second.id, first.id]);

  const other = (await staff.post(root, { title: 'Open day', photos })).body.album.id;
  await staff.post(`${root}/${other}/publish`);
  assert.equal((await staff.put(`${root}/order`, { ids: [other, id] })).status, 200);
  assert.deepEqual((await publicAlbums()).map((album) => album.id), [other, id]);
  await staff.post(`${root}/${other}/unpublish`);
  assert.deepEqual((await publicAlbums()).map((album) => album.id), [id]);
  await staff.delete(`${root}/${id}`);
  assert.deepEqual(await publicAlbums(), []);
  assert.ok(website.requests.length >= 6);
  assert.ok(website.requests.every(({ body }) => body.paths.includes('/gallery')));
});

test('Gallery Permission governs the admin API', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const root = '/api/admin/gallery';
  assert.equal((await app.client.get(root)).status, 401);
  assert.equal((await staff.get(root)).status, 403);
  assert.equal((await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { gallery: 'view' } })).status, 200);
  assert.equal((await staff.get(root)).status, 200);
  assert.equal((await staff.post(root, { title: 'Denied' })).status, 403);
  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { gallery: 'edit' } });
  const uploaded = await staff.uploadImage({ data: await photoFile(), alt: 'Open day photo' });
  assert.equal(uploaded.status, 201);
  const created = await staff.post(root, { title: 'Open day', photos: [{ imageId: uploaded.body.image.id, caption: 'Our visitors' }] });
  assert.equal(created.status, 201);
  assert.equal((await staff.post(`${root}/${created.body.album.id}/publish`)).status, 200);
});

test('content import preserves the existing Gallery photos and derives Albums from Published Projects', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const imported = await app.importContent();
  assert.equal(imported.code, 0, imported.output);
  const publicAlbums = async () => (await app.client.get('/api/public/albums')).body.albums;
  const [project, gallery] = await publicAlbums();
  assert.equal(project.kind, 'project');
  assert.equal(project.projectSlug, 'meerut');
  assert.equal(new Set(project.photos.map(({ image }) => image.id)).size, project.photos.length);
  assert.ok(project.photos.some(({ caption }) => caption));
  assert.equal(gallery.kind, 'custom');
  assert.equal(gallery.photos.length, 20);
  assert.equal(gallery.photos[0].caption, 'Aerial view of the tanks and sheds');
  const rerun = await app.importContent();
  assert.equal(rerun.code, 0, rerun.output);
  assert.deepEqual((await publicAlbums()).map(({ id }) => id), [project.id, gallery.id]);
  const projectPath = `/api/admin/projects/${project.id}`;
  const { project: { heroImage, coverImage, detailImages, ...liveDetails } } = (await app.client.get('/api/public/projects/meerut')).body;
  const details = detailImages.map(({ image, caption }) => ({ imageId: image.id, caption })).reverse();
  assert.equal((await staff.put(projectPath, {
    ...liveDetails,
    heroImageId: heroImage.id,
    coverImageId: coverImage.id,
    detailImages: details,
  })).status, 200);
  assert.deepEqual((await publicAlbums())[0].photos, project.photos);
  await staff.post(`${projectPath}/publish`);
  assert.deepEqual((await publicAlbums())[0].photos.map(({ image }) => image.id), details.map(({ imageId }) => imageId));
  await staff.post(`${projectPath}/unpublish`);
  assert.deepEqual((await publicAlbums()).map(({ id }) => id), [gallery.id]);
  await staff.post(`${projectPath}/publish`);
  assert.deepEqual((await publicAlbums()).map(({ id }) => id), [project.id, gallery.id]);
});
