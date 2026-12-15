import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import { startApp } from './harness.js';

const auth = '/api/customer/auth';
const cart = '/api/customer/cart';
const checkout = '/api/customer/checkout';
const orders = '/api/customer/orders';
const address = { recipientName: 'Asha Singh', line1: '42 Station Road', line2: '', city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' };
const fertilizer = {
  name: 'Dry organic fertilizer', slug: 'dry-fertilizer', description: 'From digestate.', imageIds: [], benefits: [],
  kind: 'orderable', quotationLink: false, learnMore: null,
  packSizes: [{ label: '25 kg bag', pricePaise: 45000, outOfStock: false }],
};
const review = { rating: 5, title: 'Useful on the field', comment: 'The crop took it well.' };

async function customer(client, email) {
  const credentials = { name: 'Asha Singh', email, phone: '9876543210', password: 'Customer123' };
  assert.equal((await client.post(`${auth}/signup`, credentials)).status, 201);
  assert.equal((await client.post(`${auth}/login`, credentials)).status, 200);
}

async function published(staff, details = fertilizer) {
  const created = await staff.post('/api/admin/products', details);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal((await staff.post(`/api/admin/products/${created.body.product.id}/publish`)).status, 200);
  return created.body.product;
}

async function place(client, item) {
  assert.equal((await client.post(`${cart}/items`, { productId: item.id, packSizeId: item.draft.packSizes[0].id, quantity: 1 })).status, 200);
  const preview = await client.get(checkout);
  const placed = await client.post(checkout, { requestId: randomUUID(), cartVersion: preview.body.cartVersion, address });
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  return placed.body.order.orderNumber;
}

async function deliver(staff, number) {
  for (const status of ['confirmed', 'shipped', 'delivered']) {
    assert.equal((await staff.put(`/api/admin/orders/${number}/status`, { status })).status, 200, status);
  }
}

/** @param {import('./harness.js').Client} client @param {string} [alt] */
async function upload(client, alt = 'A bag in the field') {
  const data = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#795548' } }).png().toBuffer();
  const form = new FormData();
  form.set('alt', alt);
  form.set('file', new Blob([new Uint8Array(data)], { type: 'image/png' }), 'photo.png');
  return client.request('POST', '/api/customer/review-images', { form });
}

test('reviews stay pending until moderation, then drive the public aggregate', async () => {
  const app = await startApp();
  const { superAdmin, staff, id: staffId } = await app.withStaffMember();
  const item = await published(superAdmin);
  const other = app.newClient();
  await customer(app.client, 'asha@example.com');
  await customer(other, 'meera@example.com');

  const path = `/api/customer/products/${item.id}/reviews`;
  assert.equal((await app.newClient().post(path, review)).status, 401);
  const draft = await superAdmin.post('/api/admin/products', { ...fertilizer, name: 'Draft only', slug: 'draft-only' });
  assert.equal((await app.client.post(`/api/customer/products/${draft.body.product.id}/reviews`, review)).status, 404);

  const created = await app.client.post(path, { ...review, verifiedPurchase: true });
  assert.equal(created.status, 201);
  assert.equal(created.body.review.status, 'pending');
  assert.equal(created.body.review.verifiedPurchase, false);
  assert.equal(created.body.review.customerId, undefined);
  assert.equal((await app.client.post(path, review)).status, 409);
  assert.equal((await other.put(`/api/customer/reviews/${created.body.review.id}`, review)).status, 404);

  const hidden = await app.client.get('/api/public/productDetails/dry-fertilizer');
  assert.deepEqual(hidden.body.product.reviews, []);
  assert.deepEqual(hidden.body.product.reviewSummary, { average: null, count: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  assert.equal((await app.client.get('/api/public/catalogue?rating=5')).body.total, 0);

  await superAdmin.put(`/api/admin/staff/${staffId}/permissions`, { permissions: { products: 'view' } });
  assert.equal((await staff.get('/api/admin/products/reviews')).status, 200);
  assert.equal((await staff.put(`/api/admin/products/reviews/${created.body.review.id}/status`, { status: 'approved' })).status, 403);
  assert.equal((await superAdmin.put(`/api/admin/products/reviews/${created.body.review.id}/status`, { status: 'approved' })).status, 200);

  const visible = await app.client.get('/api/public/productDetails/dry-fertilizer?reviewSort=newest');
  assert.equal(visible.body.product.reviews.length, 1);
  assert.equal(visible.body.product.reviews[0].title, review.title);
  assert.equal(visible.body.product.reviews[0].customerId, undefined);
  assert.equal(visible.body.product.reviewSummary.count, 1);
  assert.equal(visible.body.product.reviewSummary.average, 5);
  assert.equal(visible.body.product.reviewSummary.distribution[5], 1);
  const rated = (await app.client.get('/api/public/catalogue?sort=rating&rating=5')).body.products;
  assert.deepEqual(rated.map(({ slug }) => slug), ['dry-fertilizer']);
  assert.deepEqual(rated[0].rating, { average: 5, count: 1 });

  const edited = await app.client.put(`/api/customer/reviews/${created.body.review.id}`, { ...review, rating: 4, title: 'Revised title' });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.review.status, 'pending');
  assert.deepEqual((await app.client.get('/api/public/productDetails/dry-fertilizer')).body.product.reviews, []);
  assert.equal((await app.client.get('/api/public/catalogue?rating=4')).body.total, 0);
  assert.equal((await superAdmin.put(`/api/admin/products/reviews/${created.body.review.id}/status`, { status: 'approved' })).status, 200);

  const helpful = `/api/customer/reviews/${created.body.review.id}/helpful`;
  assert.equal((await app.newClient().post(helpful)).status, 401);
  const [first, repeat] = await Promise.all([app.client.post(helpful), app.client.post(helpful)]);
  assert.deepEqual([first.status, repeat.status].sort(), [200, 200]);
  assert.equal(Math.max(first.body.helpfulCount, repeat.body.helpfulCount), 1);
  assert.equal((await other.post(helpful)).body.helpfulCount, 2);
  const ordered = await app.client.get('/api/public/productDetails/dry-fertilizer?reviewSort=helpful');
  assert.equal(ordered.body.product.reviews[0].helpfulCount, 2);

  assert.equal((await superAdmin.put(`/api/admin/products/reviews/${created.body.review.id}/status`, { status: 'rejected' })).status, 200);
  assert.equal((await app.client.get('/api/public/productDetails/dry-fertilizer')).body.product.reviewSummary.count, 0);
  assert.equal((await superAdmin.put(`/api/admin/products/reviews/${created.body.review.id}/status`, { status: 'approved' })).status, 200);
  assert.equal((await superAdmin.delete(`/api/admin/products/reviews/${created.body.review.id}`)).status, 204);
  assert.equal((await app.client.post(helpful)).status, 404);
  assert.equal((await app.client.get('/api/public/catalogue?rating=1')).body.total, 0);

  await superAdmin.post(`/api/admin/products/${item.id}/archive`);
  assert.equal((await app.client.get('/api/public/productDetails/dry-fertilizer')).status, 404);
  assert.equal((await app.client.post(path, review)).status, 404);
  assert.equal((await app.client.get('/api/public/catalogue')).body.products.some(({ slug }) => slug === 'dry-fertilizer'), false);
});

test('review photos must belong to the customer who writes the review', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await published(staff);
  const owner = app.client;
  const stranger = app.newClient();
  await customer(owner, 'owner@example.com');
  await customer(stranger, 'stranger@example.com');
  const staffPhoto = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#112e24' } }).png().toBuffer();
  const library = await staff.uploadImage({ data: staffPhoto, alt: 'A staff library photo' });
  assert.equal(library.status, 201);

  const missingAlt = await upload(owner, '');
  assert.equal(missingAlt.status, 400);
  const photo = await upload(owner, 'Fertilizer on the soil');
  assert.equal(photo.status, 201);
  assert.equal((await staff.get('/api/admin/images')).body.images.some(({ id }) => id === photo.body.image.id), false);

  const path = `/api/customer/products/${item.id}/reviews`;
  assert.equal((await stranger.post(path, { ...review, imageIds: [photo.body.image.id] })).status, 400);
  assert.equal((await owner.post(path, { ...review, imageIds: [library.body.image.id] })).status, 400);
  const created = await owner.post(path, { ...review, imageIds: [photo.body.image.id] });
  assert.equal(created.status, 201);
  assert.equal((await staff.put(`/api/admin/products/reviews/${created.body.review.id}/status`, { status: 'approved' })).status, 200);
  const shown = await owner.get('/api/public/productDetails/dry-fertilizer');
  assert.equal(shown.body.product.reviews[0].images[0].alt, 'Fertilizer on the soil');
});

test('a customer reads back their own review of a product, whatever its status', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await published(staff);
  const other = app.newClient();
  await customer(app.client, 'writer@example.com');
  await customer(other, 'reader@example.com');

  const path = `/api/customer/products/${item.id}/review`;
  assert.equal((await app.newClient().get(path)).status, 401);
  assert.deepEqual((await app.client.get(path)).body, { review: null });
  const created = await app.client.post(`/api/customer/products/${item.id}/reviews`, review);
  const own = await app.client.get(path);
  assert.equal(own.status, 200);
  assert.equal(own.body.review.id, created.body.review.id);
  assert.equal(own.body.review.status, 'pending');
  assert.equal(own.body.review.title, review.title);
  assert.equal(own.body.review.customerId, undefined);
  assert.deepEqual((await other.get(path)).body, { review: null });
  assert.equal((await staff.put(`/api/admin/products/reviews/${created.body.review.id}/status`, { status: 'rejected' })).status, 200);
  assert.equal((await app.client.get(path)).body.review.status, 'rejected');

  assert.equal((await app.client.get('/api/customer/products/not-a-product/review')).status, 404);
  await staff.post(`/api/admin/products/${item.id}/archive`);
  assert.equal((await app.client.get(path)).status, 404);
});

test('verified purchase follows a delivered order and ignores the client flag', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await published(staff);
  await customer(app.client, 'buyer@example.com');
  const cancelled = await place(app.client, item);
  assert.equal((await app.client.post(`${orders}/${cancelled}/cancel`, { reason: 'Changed plans' })).status, 200);
  const afterCancel = await app.client.post(`/api/customer/products/${item.id}/reviews`, { ...review, verifiedPurchase: true });
  assert.equal(afterCancel.body.review.verifiedPurchase, false);
  assert.equal((await staff.delete(`/api/admin/products/reviews/${afterCancel.body.review.id}`)).status, 204);

  const delivered = await place(app.client, item);
  await deliver(staff, delivered);
  const afterDelivery = await app.client.post(`/api/customer/products/${item.id}/reviews`, { ...review, verifiedPurchase: false });
  assert.equal(afterDelivery.status, 201);
  assert.equal(afterDelivery.body.review.verifiedPurchase, true);
});
