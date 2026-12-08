import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { startApp } from './harness.js';

/**
 * A real image of the given size and format, made fresh for each test.
 * @param {number} width
 * @param {number} height
 * @param {'png' | 'jpeg' | 'webp'} [format]
 */
const makeImage = (width, height, format = 'png') => sharp({
  create: { width, height, channels: 3, background: { r: 17, g: 46, b: 36 } },
}).toFormat(format).toBuffer();

test('an uploaded image is stored as small, medium and large WebP versions with public URLs', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const uploaded = await superAdmin.uploadImage({ data: await makeImage(2400, 1600), alt: 'Solar panels on a factory roof' });

  assert.equal(uploaded.status, 201);
  const { image } = uploaded.body;
  assert.equal(image.alt, 'Solar panels on a factory roof');
  assert.deepEqual(
    Object.fromEntries(Object.entries(image.sizes).map(([size, version]) => [size, [version.width, version.height]])),
    { small: [480, 320], medium: [1024, 683], large: [1920, 1280] },
  );
  for (const version of Object.values(image.sizes)) {
    const file = await superAdmin.fetchPublic(version.url);
    assert.equal(file.status, 200);
    assert.equal(file.type, 'image/webp');
    const stored = await sharp(file.data).metadata();
    assert.equal(stored.format, 'webp');
    assert.equal(stored.width, version.width);
  }
});

test('JPEG and WebP uploads are accepted too, and small images are not enlarged', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  for (const format of /** @type {const} */ (['jpeg', 'webp'])) {
    const uploaded = await superAdmin.uploadImage({ data: await makeImage(300, 200, format), filename: `small.${format}`, type: `image/${format}`, alt: 'A small photo' });

    assert.equal(uploaded.status, 201, format);
    assert.deepEqual(Object.values(uploaded.body.image.sizes).map((version) => version.width), [300, 300, 300]);
  }
});

test('a file is judged by its contents, not its name or declared type', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const gif = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');

  const text = await superAdmin.uploadImage({ data: Buffer.from('<html>not an image</html>'), filename: 'photo.png', type: 'image/png', alt: 'Fake' });
  const gifUpload = await superAdmin.uploadImage({ data: gif, filename: 'photo.png', type: 'image/png', alt: 'A GIF' });

  for (const rejected of [text, gifUpload]) {
    assert.equal(rejected.status, 400);
    assert.match(rejected.body.error.fields.file, /JPEG, PNG or WebP/);
  }
});

test('a file over 10 MB is refused with a clear message', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const large = Buffer.concat([await makeImage(10, 10), Buffer.alloc(10 * 1024 * 1024)]);

  const rejected = await superAdmin.uploadImage({ data: large, alt: 'Too big' });

  assert.equal(rejected.status, 413);
  assert.equal(rejected.body.error.code, 'too-large');
  assert.match(rejected.body.error.message, /10 MB/);
});

test('an image with a valid signature but damaged contents is refused', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const damaged = (await makeImage(400, 300)).subarray(0, 60);

  const rejected = await superAdmin.uploadImage({ data: damaged, alt: 'Broken' });

  assert.equal(rejected.status, 400);
  assert.match(rejected.body.error.fields.file, /could not be read/);
});

test('an upload needs both a file and alt text', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const noAlt = await superAdmin.uploadImage({ data: await makeImage(100, 100), alt: '   ' });
  const noFile = await superAdmin.uploadImage({ alt: 'Nothing attached' });

  assert.equal(noAlt.status, 400);
  assert.ok(noAlt.body.error.fields.alt);
  assert.equal(noFile.status, 400);
  assert.ok(noFile.body.error.fields.file);
});

test('the image library lists uploads newest first', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  await superAdmin.uploadImage({ data: await makeImage(100, 100), alt: 'First' });
  await superAdmin.uploadImage({ data: await makeImage(100, 100), alt: 'Second' });

  const library = await superAdmin.get('/api/admin/images');

  assert.equal(library.status, 200);
  assert.deepEqual(library.body.images.map((image) => image.alt), ['Second', 'First']);
});

test('alt text can be changed but not emptied', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const { body } = await superAdmin.uploadImage({ data: await makeImage(100, 100), alt: 'Old description' });

  const changed = await superAdmin.patch(`/api/admin/images/${body.image.id}`, { alt: 'Rooftop array at the Surat plant' });
  const emptied = await superAdmin.patch(`/api/admin/images/${body.image.id}`, { alt: '' });
  const missing = await superAdmin.patch('/api/admin/images/7c2e8f4a-0b1d-4c3e-9f5a-6b7c8d9e0f1a', { alt: 'Anything' });

  assert.equal(changed.status, 200);
  assert.equal(changed.body.image.alt, 'Rooftop array at the Surat plant');
  assert.equal(emptied.status, 400);
  assert.equal(missing.status, 404);
  const library = await superAdmin.get('/api/admin/images');
  assert.equal(library.body.images[0].alt, 'Rooftop array at the Surat plant');
});

test('images need view rights in some area to browse and edit rights in some area to upload or change', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const photo = await makeImage(100, 100);

  assert.equal((await staff.get('/api/admin/images')).status, 403);
  assert.equal((await staff.uploadImage({ data: photo, alt: 'No Permission' })).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { blog: 'view' } });
  assert.equal((await staff.get('/api/admin/images')).status, 200);
  assert.equal((await staff.uploadImage({ data: photo, alt: 'View only' })).status, 403);

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { blog: 'view', team: 'edit' } });
  assert.equal((await staff.uploadImage({ data: photo, alt: 'Can edit Team' })).status, 201);
  assert.equal((await app.newClient().get('/api/admin/images')).status, 401);
});
