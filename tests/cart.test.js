import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { startApp } from './harness.js';

const root = '/api/customer/cart';
const auth = '/api/customer/auth';
const defaultCustomer = { name: 'Asha Singh', email: 'asha@example.com', phone: '9876543210', password: 'Customer123' };
const fertilizer = {
  name: 'Organic fertilizer',
  description: 'Dry organic fertilizer for farms.',
  kind: 'orderable',
  packSizes: [{ label: '25 kg', pricePaise: 45050 }, { label: '50 kg', pricePaise: 85000 }],
};

async function signIn(client, email = defaultCustomer.email) {
  const credentials = { ...defaultCustomer, email };
  assert.equal((await client.post(`${auth}/signup`, credentials)).status, 201);
  assert.equal((await client.post(`${auth}/login`, credentials)).status, 200);
}

async function createProduct(staff, input = fertilizer, published = true) {
  const created = await staff.post('/api/admin/products', input);
  assert.equal(created.status, 201);
  const { product } = created.body;
  if (published) assert.equal((await staff.post(`/api/admin/products/${product.id}/publish`)).status, 200);
  return product;
}

const item = (product, quantity, at = 0) => ({ productId: product.id, packSizeId: product.draft.packSizes[at].id, quantity });
const itemPath = ({ productId, packSizeId }) => `${root}/items/${productId}/${packSizeId}`;
const getCart = async (client) => (await client.get(root)).body.cart;

test('a Customer owns one persisted Cart and can add, set and remove quantities', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const other = app.newClient();
  const product = await createProduct(staff);
  const small = item(product, 2);
  const large = item(product, 1, 1);
  assert.equal((await app.client.get(root)).status, 401);
  assert.equal((await staff.get(root)).status, 401);
  await signIn(app.client);
  assert.deepEqual(await getCart(app.client), { items: [], totalPaise: 0, currency: 'INR', priceLabel: 'Inclusive of GST' });
  assert.equal((await app.client.post(`${root}/items`, small, { origin: 'http://other.test' })).status, 403);
  const added = await app.client.post(`${root}/items`, { ...small, unitPricePaise: 1 });
  assert.equal(added.status, 200);
  assert.equal(added.headers.get('cache-control'), 'no-store');
  assert.equal(added.body.cart.items[0].unitPricePaise, 45050);
  assert.equal(added.body.cart.items[0].lineTotalPaise, 90100);
  assert.equal(added.body.cart.priceLabel, 'Inclusive of GST');
  assert.equal((await app.client.post(`${root}/items`, large)).body.cart.totalPaise, 175100);
  assert.equal((await app.client.put(itemPath(small), { quantity: 3 })).body.cart.totalPaise, 220150);
  assert.equal((await app.client.put(itemPath(small), { quantity: 0 })).status, 400);
  await signIn(other, 'other@example.com');
  assert.deepEqual((await getCart(other)).items, []);
  assert.equal((await other.put(itemPath(small), { quantity: 1 })).status, 404);
  assert.equal((await other.delete(itemPath(small))).status, 200);
  await app.client.post(`${auth}/logout`);
  assert.equal((await app.client.get(root)).status, 401);
  await app.client.post(`${auth}/login`, defaultCustomer);
  assert.equal((await getCart(app.client)).totalPaise, 220150);
  assert.equal((await app.client.delete(itemPath(small))).body.cart.totalPaise, 85000);
});

test('only Pack sizes from Published Orderable Products in stock can be added', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const product = await createProduct(staff);
  const draft = await createProduct(staff, { ...fertilizer, name: 'Draft fertilizer' }, false);
  const displayOnly = await createProduct(staff, { ...fertilizer, name: 'Biogas', kind: 'display-only', packSizes: [] });
  const packId = 'b3a4b5c6-d7e8-4f90-ab12-3456789abcde';
  const duplicatePackIds = await staff.post('/api/admin/products', {
    ...fertilizer,
    name: 'Duplicate Pack size IDs',
    packSizes: fertilizer.packSizes.map((pack, index) => ({ ...pack, id: index ? packId.toUpperCase() : packId })),
  });
  assert.equal(duplicatePackIds.status, 400);
  const small = item(product, 2);
  const large = item(product, 1, 1);
  await signIn(app.client);
  await staff.put(`/api/admin/products/${product.id}/pack-sizes/${large.packSizeId}/stock`, { outOfStock: true });
  for (const { request, code } of [
    { request: large, code: 'out-of-stock' },
    { request: item(draft, 1), code: 'product-unavailable' },
    { request: { ...small, productId: displayOnly.id }, code: 'display-only' },
    { request: { ...small, packSizeId: randomUUID() }, code: 'pack-size-unavailable' },
  ]) {
    const response = await app.client.post(`${root}/items`, request);
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, code);
  }
  assert.equal((await app.client.post(`${root}/items`, { ...small, quantity: 1.5 })).status, 400);
  assert.equal((await app.client.post(`${root}/items`, { ...small, packSizeId: [small.packSizeId] })).status, 400);
  assert.equal((await app.client.post(`${root}/items`, { ...small, productId: small.productId + '\n' })).status, 400);
  assert.deepEqual((await getCart(app.client)).items, []);
  await app.client.post(`${root}/items`, small);
  await staff.put(`/api/admin/products/${product.id}/pack-sizes/${small.packSizeId}/stock`, { outOfStock: true });
  const [unavailable] = (await getCart(app.client)).items;
  assert.equal(unavailable.availability, 'out-of-stock');
  assert.equal((await app.client.put(itemPath(small), { quantity: 3 })).body.error.code, 'out-of-stock');
  assert.equal((await app.client.delete(itemPath(small))).body.cart.items.length, 0);
});

test('browser Cart merge combines quantities, reports rejected lines and is safe to retry', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const product = await createProduct(staff);
  const hidden = await createProduct(staff, { ...fertilizer, name: 'Hidden', slug: 'hidden' }, false);
  const small = item(product, 2);
  const large = item(product, 1, 1);
  await signIn(app.client);
  await app.client.post(`${root}/items`, small);
  await app.client.post(`${auth}/logout`);
  await app.client.post(`${auth}/login`, defaultCustomer);

  const merge = { mergeId: randomUUID(), items: [small, { ...small, quantity: 1 }, large, item(hidden, 1)] };
  assert.equal((await app.client.post(`${root}/merge`, { ...merge, mergeId: [merge.mergeId] })).status, 400);
  const [first, retry, reordered] = await Promise.all([
    app.client.post(`${root}/merge`, merge),
    app.client.post(`${root}/merge`, { ...merge, items: [...merge.items].reverse() }),
    staff.put('/api/admin/products/order', { ids: [product.id, hidden.id].sort().reverse() }),
  ]);
  assert.equal(first.status, 200);
  assert.equal(retry.status, 200);
  assert.equal(reordered.status, 200);
  assert.deepEqual(first.body, retry.body);
  assert.deepEqual(first.body.rejected.map(({ productId, quantity, code }) => ({ productId, quantity, code })), [
    { productId: hidden.id, quantity: 1, code: 'product-unavailable' },
  ]);
  assert.equal(first.body.cart.totalPaise, 310250);
  assert.equal(first.body.cart.items.find(({ packSizeId }) => packSizeId === small.packSizeId).quantity, 5);
  assert.equal((await app.client.post(`${root}/merge`, { ...merge, items: [large] })).body.error.code, 'merge-id-reused');
  assert.equal((await getCart(app.client)).totalPaise, 310250);
  const overLimit = await app.client.post(`${root}/merge`, {
    mergeId: randomUUID(), items: [{ ...small, quantity: 999 }],
  });
  assert.deepEqual(overLimit.body.rejected.map(({ quantity, code }) => ({ quantity, code })), [{ quantity: 999, code: 'quantity-limit' }]);
  const repeated = await app.client.post(`${root}/merge`, {
    mergeId: randomUUID(), items: Array.from({ length: 101 }, () => large),
  });
  assert.equal(repeated.status, 200);
  assert.deepEqual(repeated.body.rejected, []);
  assert.equal(repeated.body.cart.items.find(({ packSizeId }) => packSizeId === large.packSizeId).quantity, 102);
});

test('Cart price snapshots survive published price changes and concurrent adds preserve quantities', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const product = await createProduct(staff);
  const small = item(product, 1);
  await signIn(app.client);
  const responses = await Promise.all(Array.from({ length: 4 }, () => app.client.post(`${root}/items`, small)));
  assert.ok(responses.every(({ status }) => status === 200));
  const path = `/api/admin/products/${product.id}`;
  const packSizes = product.draft.packSizes.map((pack, index) => index === 0 ? { ...pack, pricePaise: 50000 } : pack);
  assert.equal((await staff.put(path, { ...fertilizer, packSizes })).status, 200);
  assert.equal((await staff.post(`${path}/publish`)).status, 200);
  const cart = await getCart(app.client);
  assert.equal(cart.items[0].quantity, 4);
  assert.equal(cart.items[0].unitPricePaise, 45050);
  assert.equal(cart.items[0].currentUnitPricePaise, 50000);
  assert.equal(cart.items[0].lineTotalPaise, 180200);
  assert.equal((await app.client.post(`${root}/items`, { ...small, quantity: 999 })).body.error.code, 'quantity-limit');
  await staff.post(`${path}/unpublish`);
  assert.equal((await getCart(app.client)).items[0].availability, 'product-unavailable');
});
