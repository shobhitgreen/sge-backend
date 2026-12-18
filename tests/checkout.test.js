import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fakeMailer, priya, startApp } from './harness.js';

const auth = '/api/customer/auth';
const cart = '/api/customer/cart';
const checkout = '/api/customer/checkout';
const orders = '/api/customer/orders';
const address = { recipientName: 'Asha Singh', line1: '42 Station Road', line2: '', city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' };
const fertilizer = {
  name: 'Organic fertilizer', description: 'Dry organic fertilizer for farms.', kind: 'orderable',
  packSizes: [{ label: '25 kg', pricePaise: 45050 }, { label: '50 kg', pricePaise: 85000 }],
};

async function customer(client, email = 'asha@example.com') {
  const credentials = { name: 'Asha Singh', email, phone: '9876543210', password: 'Customer123' };
  const created = await client.post(`${auth}/signup`, credentials);
  assert.equal(created.status, 201);
  assert.equal((await client.post(`${auth}/login`, credentials)).status, 200);
  return created.body.customer;
}

/** @param {import('./harness.js').Client} staff @param {object} [details] */
async function product(staff, details = fertilizer) {
  const created = await staff.post('/api/admin/products', details);
  assert.equal(created.status, 201);
  const item = created.body.product;
  assert.equal((await staff.post(`/api/admin/products/${item.id}/publish`)).status, 200);
  return item;
}

async function add(client, item, quantity = 1, index = 0) {
  const result = await client.post(`${cart}/items`, { productId: item.id, packSizeId: item.draft.packSizes[index].id, quantity });
  assert.equal(result.status, 200);
}

async function checkoutPreview(client) {
  const preview = await client.get(checkout);
  assert.equal(preview.status, 200);
  return preview.body;
}

async function placeOrder(client, details) {
  const { cartVersion } = await checkoutPreview(client);
  return client.post(checkout, { requestId: randomUUID(), cartVersion, ...details });
}

test('tracked stock is debited once and returned on customer or staff cancellation', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  await customer(app.client);
  const pack = item.draft.packSizes[0];
  const productPath = `/api/admin/products/${item.id}`;
  const stockPath = `${productPath}/pack-sizes/${pack.id}/inventory`;
  const stock = async () => (await staff.get('/api/admin/products')).body.products.find(({ id }) => id === item.id).inventory[0].quantity;
  assert.equal((await staff.put(stockPath, { quantity: 2, lowStockThreshold: 1, backorder: false })).status, 200);

  await add(app.client, item, 3);
  const refused = await placeOrder(app.client, { address });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, 'insufficient-stock');
  assert.equal(await stock(), 2);
  assert.equal((await app.client.put(`${cart}/items/${item.id}/${pack.id}`, { quantity: 2 })).status, 200);
  const preview = await checkoutPreview(app.client);
  const request = { requestId: randomUUID(), cartVersion: preview.cartVersion, address };
  const first = await app.client.post(checkout, request);
  assert.equal(first.status, 201);
  assert.equal((await app.client.post(checkout, request)).status, 200);
  assert.equal(await stock(), 0);
  assert.equal((await app.client.post(`${orders}/${first.body.order.orderNumber}/cancel`, { reason: 'Changed plans' })).status, 200);
  assert.equal(await stock(), 2);

  await add(app.client, item);
  const second = await placeOrder(app.client, { address });
  assert.equal(second.status, 201);
  assert.equal(await stock(), 1);
  assert.equal((await staff.post(`${productPath}/archive`)).status, 200);
  const update = `/api/admin/orders/${second.body.order.orderNumber}/status`;
  assert.equal((await staff.put(update, { status: 'cancelled', reason: 'Changed plans' })).status, 200);
  assert.equal((await staff.put(update, { status: 'cancelled', reason: 'Repeated request' })).status, 409);
  assert.equal(await stock(), 2);
});

test('cancelling an order that recorded no stock debit does not create inventory', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  await customer(app.client, 'no-stock@example.com');
  const stock = async () => (await staff.get('/api/admin/products')).body.products.find(({ id }) => id === item.id).inventory;
  assert.deepEqual(await stock(), []);
  await add(app.client, item, 2);
  const placed = await placeOrder(app.client, { address });
  assert.equal(placed.status, 201);
  assert.deepEqual(await stock(), []);
  const pack = item.draft.packSizes[0];
  assert.equal((await staff.put(`/api/admin/products/${item.id}/pack-sizes/${pack.id}/inventory`, { quantity: 5, lowStockThreshold: 0, backorder: false })).status, 200);
  assert.equal((await app.client.post(`${orders}/${placed.body.order.orderNumber}/cancel`, { reason: 'Changed plans' })).status, 200);
  assert.equal((await stock())[0].quantity, 5);
});

test('Checkout places an Order once, snapshots its lines and address, clears the Cart, and shows it to Staff', async () => {
  const mailer = fakeMailer();
  const app = await startApp({ mailer });
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  const { id: customerId } = await customer(app.client);
  const saved = await app.client.post('/api/customer/addresses', address);
  const addressId = saved.body.address.id;
  await add(app.client, item, 2);
  await add(app.client, item, 1, 1);

  const preview = await checkoutPreview(app.client);
  assert.equal(preview.paymentMethod, 'cash-on-delivery');
  assert.equal(preview.cart.totalPaise, 175100);
  const [{ version: addressVersion, ...reviewedAddress }] = preview.addresses;
  assert.deepEqual(reviewedAddress, saved.body.address);
  const request = { requestId: randomUUID(), cartVersion: preview.cartVersion, addressId, addressVersion };
  const responses = await Promise.all([app.client.post(checkout, request), app.client.post(checkout, request)]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 201]);
  const [first, repeated] = responses.map(({ body }) => body.order);
  assert.deepEqual(first, repeated);
  assert.match(first.orderNumber, /^SGE-\d+$/);
  assert.equal(first.status, 'placed');
  assert.equal(first.paymentMethod, 'cash-on-delivery');
  assert.equal(first.priceLabel, 'Inclusive of GST');
  assert.equal(first.totalPaise, 175100);
  assert.equal(mailer.sent.length, 2);
  const [customerEmail, ownerAlert] = mailer.sent;
  assert.deepEqual(customerEmail.to, ['asha@example.com']);
  assert.deepEqual(ownerAlert.to, mailer.staffTo);
  assert.match(customerEmail.subject, new RegExp(first.orderNumber));
  assert.ok(customerEmail.text.includes('42 Station Road'));
  assert.ok(customerEmail.text.includes('25 kg · 2 × ₹450.50 = ₹901.00'));
  assert.ok(customerEmail.text.includes('₹1,751.00'));
  assert.ok(ownerAlert.text.includes('/admin/orders/' + first.orderNumber));
  assert.deepEqual(first.deliveryAddress, address);
  assert.deepEqual(first.lines.map(({ productName, packSizeLabel, unitPricePaise, quantity, lineTotalPaise }) => ({
    productName, packSizeLabel, unitPricePaise, quantity, lineTotalPaise,
  })), [
    { productName: fertilizer.name, packSizeLabel: '25 kg', unitPricePaise: 45050, quantity: 2, lineTotalPaise: 90100 },
    { productName: fertilizer.name, packSizeLabel: '50 kg', unitPricePaise: 85000, quantity: 1, lineTotalPaise: 85000 },
  ]);
  assert.deepEqual((await app.client.get(cart)).body.cart.items, []);
  await add(app.client, item);
  assert.deepEqual((await app.client.post(checkout, request)).body.order, first);
  assert.equal((await app.client.get(cart)).body.cart.items.length, 1);

  const path = `/api/admin/products/${item.id}`;
  const updatedProduct = await staff.put(path, {
    ...fertilizer, name: 'Renamed fertilizer', packSizes: item.draft.packSizes.map((pack) => ({ ...pack, pricePaise: 20000 })),
  });
  assert.equal(updatedProduct.status, 200);
  assert.equal((await staff.post(`${path}/publish`)).status, 200);
  assert.equal((await staff.delete(path)).status, 200);
  assert.equal((await app.client.put(`/api/customer/addresses/${addressId}`, { ...address, line1: 'New address' })).status, 200);
  assert.equal((await app.client.delete(`/api/customer/addresses/${addressId}`)).status, 204);
  assert.deepEqual((await app.client.get(`${orders}/${first.orderNumber}`)).body.order, first);
  assert.deepEqual((await app.client.get(orders)).body.orders, [first]);
  const staffDetails = await staff.get(`/api/admin/customers/${customerId}`);
  assert.deepEqual(staffDetails.body.orders, [first]);
  const member = (await staff.post('/api/admin/staff', priya)).body.staff;
  const reader = app.newClient();
  await reader.logIn(priya);
  assert.equal((await reader.get(`/api/admin/customers/${customerId}`)).status, 403);
  assert.equal((await staff.put(`/api/admin/staff/${member.id}/permissions`, { permissions: { customers: 'view' } })).status, 200);
  assert.deepEqual((await reader.get(`/api/admin/customers/${customerId}`)).body.orders, [first]);
  assert.equal((await app.client.post(checkout, request)).body.order.orderNumber, first.orderNumber);
  assert.equal((await app.client.post(checkout, { requestId: request.requestId, cartVersion: request.cartVersion, address })).body.error.code, 'checkout-id-reused');
});

test('Checkout reports every stock, publication and price change without placing an Order or clearing the Cart', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  const second = await product(staff, { ...fertilizer, name: 'Liquid fertilizer' });
  await customer(app.client);
  await add(app.client, item);
  await add(app.client, item, 1, 1);
  await add(app.client, second);
  const { cartVersion } = await checkoutPreview(app.client);
  const itemPath = `/api/admin/products/${item.id}`;
  const [small, large] = item.draft.packSizes;
  assert.equal((await staff.put(itemPath, { ...fertilizer, packSizes: [small, { ...large, pricePaise: 92000 }] })).status, 200);
  assert.equal((await staff.post(`${itemPath}/publish`)).status, 200);
  assert.equal((await staff.put(`${itemPath}/pack-sizes/${small.id}/stock`, { outOfStock: true })).status, 200);
  assert.equal((await staff.post(`/api/admin/products/${second.id}/unpublish`)).status, 200);
  const rejected = await app.client.post(checkout, { requestId: randomUUID(), cartVersion, address });
  assert.equal(rejected.status, 409);
  assert.equal(rejected.body.error.code, 'cart-changed');
  const changes = rejected.body.error.details.changes;
  assert.deepEqual(changes.map(({ code }) => code).sort(), ['out-of-stock', 'price-changed', 'product-unavailable']);
  assert.deepEqual(changes.filter(({ code }) => code === 'price-changed').map(({ savedUnitPricePaise, currentUnitPricePaise }) => [
    savedUnitPricePaise, currentUnitPricePaise,
  ]), [[85000, 92000]]);
  assert.equal((await app.client.get(cart)).body.cart.items.length, 3);
  assert.deepEqual((await app.client.get(orders)).body.orders, []);
});

test('Checkout cannot use a changed Cart, a changed saved address, or a relabelled Pack size', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  await customer(app.client);
  const saved = await app.client.post('/api/customer/addresses', address);
  const addressId = saved.body.address.id;
  await add(app.client, item);
  const original = await checkoutPreview(app.client);
  await add(app.client, item);
  const place = (preview) => app.client.post(checkout, {
    requestId: randomUUID(), cartVersion: preview.cartVersion, addressId, addressVersion: preview.addresses[0].version,
  });
  assert.equal((await place(original)).body.error.code, 'cart-updated');
  const changedCart = await checkoutPreview(app.client);
  assert.equal((await app.client.put(`/api/customer/addresses/${addressId}`, { ...address, line1: 'New street' })).status, 200);
  assert.equal((await place(changedCart)).body.error.code, 'address-changed');

  const [small, large] = item.draft.packSizes;
  const path = `/api/admin/products/${item.id}`;
  assert.equal((await staff.put(path, { ...fertilizer, packSizes: [{ ...small, label: '20 kg' }, large] })).status, 200);
  assert.equal((await staff.post(`${path}/publish`)).status, 200);
  const changedPack = await place(await checkoutPreview(app.client));
  assert.equal(changedPack.status, 409);
  assert.deepEqual(changedPack.body.error.details.changes.map(({ code, packSizeLabel, currentPackSizeLabel }) => ({
    code, packSizeLabel, currentPackSizeLabel,
  })), [{ code: 'product-details-changed', packSizeLabel: '25 kg', currentPackSizeLabel: '20 kg' }]);
  assert.equal((await app.client.get(cart)).body.cart.items[0].quantity, 2);
  assert.deepEqual((await app.client.get(orders)).body.orders, []);
});

test('Checkout requires a Customer and a valid owned address, and distinct successful Orders get distinct numbers', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  const other = app.newClient();
  const place = (body) => placeOrder(app.client, body);
  assert.equal((await app.client.post(checkout, { address })).status, 401);
  assert.equal((await staff.get(orders)).status, 401);
  await customer(app.client);
  await customer(other, 'other@example.com');
  const foreignAddress = await other.post('/api/customer/addresses', address);
  assert.equal((await place({ address })).body.error.code, 'cart-empty');
  await add(app.client, item);
  assert.equal((await place({ addressId: foreignAddress.body.address.id, addressVersion: '0'.repeat(64) })).status, 404);
  assert.equal((await place({ address: { ...address, pinCode: '1' } })).status, 400);
  assert.equal((await place({ address: { ...address, line1: 'Address\uD800' } })).status, 400);
  assert.equal((await place({ address, addressId: randomUUID() })).status, 400);
  const first = await place({ address, totalPaise: 1, paymentMethod: 'card' });
  assert.equal(first.status, 201);
  assert.equal(first.body.order.totalPaise, 45050);
  assert.equal(first.body.order.paymentMethod, 'cash-on-delivery');
  await add(app.client, item);
  const next = await place({ address });
  assert.equal(next.status, 201);
  assert.notEqual(next.body.order.orderNumber, first.body.order.orderNumber);
});

test('Customers only see their own Orders and may cancel Placed or Confirmed Orders', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  const other = app.newClient();
  await customer(app.client);
  await customer(other, 'other@example.com');
  const place = async () => {
    await add(app.client, item);
    const result = await placeOrder(app.client, { address });
    assert.equal(result.status, 201);
    return result.body.order.orderNumber;
  };
  const placed = await place();
  const placedPath = `${orders}/${placed}`;
  assert.deepEqual((await other.get(orders)).body.orders, []);
  assert.equal((await other.get(placedPath)).status, 404);
  assert.equal((await other.post(`${placedPath}/cancel`)).status, 404);
  const cancelled = await app.client.post(`${placedPath}/cancel`, { reason: 'Delivery plans changed.' });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.order.status, 'cancelled');
  assert.equal(cancelled.body.order.cancellationReason, 'Delivery plans changed.');
  assert.equal((await app.client.post(`${placedPath}/cancel`)).status, 409);
  const confirmed = await place();
  await app.setOrderStatus(confirmed, 'confirmed');
  assert.equal((await app.client.post(`${orders}/${confirmed}/cancel`)).status, 200);
  for (const state of ['shipped', 'delivered']) {
    const number = await place();
    await app.setOrderStatus(number, state);
    assert.equal((await app.client.post(`${orders}/${number}/cancel`)).status, 409);
    assert.equal((await app.client.get(`${orders}/${number}`)).body.order.status, state);
  }
});


test('only one Customer can check out the last tracked Pack size', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  const other = app.newClient();
  await customer(app.client);
  await customer(other, 'last-pack@example.com');

  const pack = item.draft.packSizes[0];
  const inventory = `/api/admin/products/${item.id}/pack-sizes/${pack.id}/inventory`;
  assert.equal((await staff.put(inventory, { quantity: 1, lowStockThreshold: 0, backorder: false })).status, 200);
  const buyers = [app.client, other];
  await Promise.all(buyers.map((buyer) => add(buyer, item)));
  const requests = await Promise.all(buyers.map(async (buyer) => {
    const { cartVersion } = await checkoutPreview(buyer);
    return { requestId: randomUUID(), cartVersion, address };
  }));

  const results = await Promise.all(buyers.map((buyer, index) => buyer.post(checkout, requests[index])));
  assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);

  const refusedIndex = results.findIndex(({ status }) => status === 409);
  assert.equal(results[refusedIndex].body.error.code, 'insufficient-stock');
  const refused = buyers[refusedIndex];
  assert.deepEqual((await refused.get(orders)).body.orders, []);
  assert.equal((await refused.get(cart)).body.cart.items[0].quantity, 1);
});

test('concurrent Customer cancellation requests return stock only once', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const item = await product(staff);
  await customer(app.client);

  const pack = item.draft.packSizes[0];
  const inventory = `/api/admin/products/${item.id}/pack-sizes/${pack.id}/inventory`;
  assert.equal((await staff.put(inventory, { quantity: 1, lowStockThreshold: 0, backorder: false })).status, 200);
  await add(app.client, item);
  const placed = await placeOrder(app.client, { address });
  assert.equal(placed.status, 201);
  const orderPath = `${orders}/${placed.body.order.orderNumber}`;

  const results = await Promise.all([
    app.client.post(`${orderPath}/cancel`, { reason: 'Delivery plans changed.' }),
    app.client.post(`${orderPath}/cancel`, { reason: 'Delivery plans changed.' }),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(results.find(({ status }) => status === 409).body.error.code, 'order-not-cancellable');
  assert.equal((await app.client.get(orderPath)).body.order.status, 'cancelled');

  const catalogue = await staff.get('/api/admin/products');
  const updated = catalogue.body.products.find(({ id }) => id === item.id);
  assert.equal(updated.inventory[0].quantity, 1);
});
