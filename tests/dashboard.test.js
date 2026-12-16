import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { startApp } from './harness.js';

const dashboard = '/api/admin/dashboard';
const customerRoot = '/api/customer';
const enquiries = '/api/admin/enquiries';
const blog = '/api/admin/blog';
const credentials = { name: 'Asha Singh', email: 'asha@example.com', phone: '9876543210', password: 'Customer123' };
const address = { recipientName: 'Asha Singh', line1: 'Station Road', city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' };

function expect(response, status) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
}

test('Today counts only Placed Orders, unread Enquiries and Pending Comments', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const counts = async () => expect(await staff.get(dashboard), 200).counts;
  assert.deepEqual(await counts(), { placedOrders: 0, unreadEnquiries: 0, pendingComments: 0 });

  expect(await app.client.post(`${customerRoot}/auth/signup`, credentials), 201);
  expect(await app.client.post(`${customerRoot}/auth/login`, credentials), 200);
  const { product } = expect(await staff.post('/api/admin/products', {
    name: 'Organic fertilizer', description: 'Fertilizer for farms.', kind: 'orderable',
    packSizes: [{ label: '25 kg', pricePaise: 45000 }],
  }), 201);
  expect(await staff.post(`/api/admin/products/${product.id}/publish`), 200);
  for (const index of [0, 1]) {
    expect(await app.client.post(`${customerRoot}/cart/items`, {
      productId: product.id, packSizeId: product.draft.packSizes[0].id, quantity: 1,
    }), 200);
    const { cartVersion } = expect(await app.client.get(`${customerRoot}/checkout`), 200);
    const { order } = expect(await app.client.post(`${customerRoot}/checkout`, { requestId: randomUUID(), cartVersion, address }), 201);
    if (index === 1) expect(await staff.put(`/api/admin/orders/${order.orderNumber}/status`, { status: 'confirmed' }), 200);
  }

  for (const message of ['First enquiry', 'Second enquiry', 'Third enquiry']) {
    expect(await app.client.post('/api/public/enquiries', { name: credentials.name, email: credentials.email, message }), 201);
  }
  const { enquiries: inbox } = expect(await staff.get(enquiries), 200);
  expect(await staff.post(`${enquiries}/${inbox[0].id}/read`), 200);
  expect(await staff.post(`${enquiries}/${inbox[1].id}/handle`), 200);

  const { category } = expect(await staff.post(`${blog}/categories`, { name: 'Energy' }), 201);
  const { post } = expect(await staff.post(`${blog}/posts`, {
    title: 'Understanding Biogas', categoryId: category.id, excerpt: 'An introduction.',
    body: [{ type: 'paragraph', text: 'An article.' }],
  }), 201);
  expect(await staff.post(`${blog}/posts/${post.id}/publish`), 200);
  for (const status of ['pending', 'approved', 'rejected']) {
    const { comment } = expect(await app.client.post(`${customerRoot}/blog/${post.draft.slug}/comments`, { text: 'A question.' }), 201);
    if (status !== 'pending') expect(await staff.put(`${blog}/comments/${comment.id}/status`, { status }), 200);
  }

  assert.deepEqual(await counts(), { placedOrders: 1, unreadEnquiries: 1, pendingComments: 1 });
});

test('Today requires a Staff session and omits counts for areas without view Permission', async () => {
  const app = await startApp();
  const { staff, superAdmin, id } = await app.withStaffMember();
  const grant = (permissions) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions });
  const counts = async () => expect(await staff.get(dashboard), 200).counts;
  expect(await app.client.get(dashboard), 401);
  assert.deepEqual(await counts(), {});
  expect(await app.client.post('/api/public/enquiries', { name: credentials.name, email: credentials.email, message: 'An enquiry' }), 201);
  expect(await grant({ customers: 'edit' }), 200);
  assert.deepEqual(await counts(), {});
  expect(await grant({ orders: 'view' }), 200);
  assert.deepEqual(await counts(), { placedOrders: 0 });
  expect(await grant({ blog: 'view', enquiries: 'edit' }), 200);
  assert.deepEqual(await counts(), { unreadEnquiries: 1, pendingComments: 0 });
});

/** Signs a Customer up and publishes one orderable Product with tracked stock on its two Pack sizes. */
async function shop(app, staff) {
  expect(await app.client.post(`${customerRoot}/auth/signup`, credentials), 201);
  expect(await app.client.post(`${customerRoot}/auth/login`, credentials), 200);
  const { product } = expect(await staff.post('/api/admin/products', {
    name: 'Organic fertilizer', description: 'Fertilizer for farms.', kind: 'orderable',
    packSizes: [{ label: '25 kg', pricePaise: 45000 }, { label: '50 kg', pricePaise: 80000 }],
  }), 201);
  expect(await staff.post(`/api/admin/products/${product.id}/publish`), 200);
  const [small, large] = product.draft.packSizes;
  for (const [pack, quantity, lowStockThreshold] of [[small, 20, 2], [large, 4, 5]]) {
    expect(await staff.put(`/api/admin/products/${product.id}/pack-sizes/${pack.id}/inventory`, { quantity, lowStockThreshold, backorder: false }), 200);
  }
  /** @param {{ pack: { id: string }, quantity: number }[]} lines */
  const order = async (lines) => {
    for (const { pack, quantity } of lines) {
      expect(await app.client.post(`${customerRoot}/cart/items`, { productId: product.id, packSizeId: pack.id, quantity }), 200);
    }
    const { cartVersion } = expect(await app.client.get(`${customerRoot}/checkout`), 200);
    return expect(await app.client.post(`${customerRoot}/checkout`, { requestId: randomUUID(), cartVersion, address }), 201).order;
  };
  return { product, small, large, order };
}

test('Overview totals Orders, value, delivered value and top Products from real Orders in the range', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const overview = async (range = '7d') => expect(await staff.get(`${dashboard}/overview?range=${range}`), 200);

  const empty = await overview();
  assert.deepEqual(empty.orders.orders, { current: 0, previous: 0 });
  assert.deepEqual(empty.orders.valuePaise, { current: 0, previous: 0 });
  assert.equal(empty.orders.series.length, 7);
  assert.ok(empty.orders.series.every(({ orders, valuePaise }) => orders === 0 && valuePaise === 0));
  assert.deepEqual(empty.orders.topProducts, []);
  assert.equal((await overview('30d')).orders.series.length, 30);
  const today = await overview('today');
  assert.ok(today.orders.series.length >= 1 && today.orders.series.length <= 24);
  expect(await staff.get(`${dashboard}/overview?range=year`), 400);

  const { small, large, order } = await shop(app, staff);
  const first = await order([{ pack: small, quantity: 2 }]);
  const second = await order([{ pack: small, quantity: 1 }, { pack: large, quantity: 1 }]);
  const third = await order([{ pack: large, quantity: 1 }]);
  for (const status of ['confirmed', 'shipped', 'delivered']) {
    expect(await staff.put(`/api/admin/orders/${first.orderNumber}/status`, { status }), 200);
  }
  expect(await staff.put(`/api/admin/orders/${third.orderNumber}/status`, { status: 'cancelled', reason: 'Customer asked to cancel.' }), 200);

  const { orders } = await overview();
  assert.deepEqual(orders.orders, { current: 3, previous: 0 });
  assert.deepEqual(orders.cancelled, { current: 1, previous: 0 });
  assert.equal(orders.valuePaise.current, first.totalPaise + second.totalPaise);
  assert.equal(orders.averageValuePaise.current, Math.round((first.totalPaise + second.totalPaise) / 2));
  assert.equal(orders.deliveredValuePaise.current, first.totalPaise);
  assert.deepEqual(orders.statuses, { delivered: 1, placed: 1, cancelled: 1 });
  assert.equal(orders.series.reduce((total, point) => total + point.orders, 0), 3);
  assert.equal(orders.series.at(-1).orders, 3);
  assert.deepEqual(orders.topProducts.map(({ name, quantity, valuePaise }) => [name, quantity, valuePaise]),
    [['Organic fertilizer', 4, 3 * 45000 + 80000]]);
  const me = expect(await staff.get('/api/admin/auth/me'), 200).staff;
  assert.deepEqual(orders.staffHandling.map(({ name, changes }) => [name, changes]), [[me.name, 4]]);
});

test('Overview reports stock states, waiting content, enquiries and new Customers', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const { product, large } = await shop(app, staff);
  expect(await staff.post('/api/admin/products', {
    name: 'Bio-slurry', description: 'Slurry for soil.', kind: 'orderable', packSizes: [{ label: '20 litre', pricePaise: 35000 }],
  }), 201);
  for (const message of ['First enquiry', 'Second enquiry']) {
    expect(await app.client.post('/api/public/enquiries', { name: credentials.name, email: credentials.email, message }), 201);
  }
  const { enquiries: inbox } = expect(await staff.get(enquiries), 200);
  expect(await staff.post(`${enquiries}/${inbox[0].id}/handle`), 200);

  const overview = expect(await staff.get(`${dashboard}/overview?range=today`), 200);
  assert.deepEqual(overview.stock.packs, { 'in-stock': 1, untracked: 1, out: 0, 'marked-out': 0, backorder: 0, low: 1 });
  assert.deepEqual(overview.stock.urgent.map(({ productId, packSizeId, state, quantity }) => [productId, packSizeId, state, quantity]),
    [[product.id, large.id, 'low', 4]]);
  assert.equal(overview.waiting.products, 1);
  assert.equal(overview.waiting.projects, 0);
  assert.deepEqual(overview.enquiries.received, { current: 2, previous: 0 });
  assert.equal(overview.enquiries.open, 1);
  assert.equal(overview.enquiries.series.reduce((total, point) => total + point.count, 0), 2);
  assert.equal(typeof overview.enquiries.medianHandleMinutes, 'number');
  assert.deepEqual(overview.customers.newCustomers, { current: 1, previous: 0 });
  assert.deepEqual(overview.moderation, { pendingComments: 0, pendingReviews: 0, averageRating: null, approvedReviews: 0 });
});

test('Board groups Orders by status with item counts, oldest open Order first', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const { small, large, order } = await shop(app, staff);
  const first = await order([{ pack: small, quantity: 2 }, { pack: large, quantity: 1 }]);
  const second = await order([{ pack: small, quantity: 1 }]);
  const third = await order([{ pack: small, quantity: 1 }]);
  expect(await staff.put(`/api/admin/orders/${third.orderNumber}/status`, { status: 'confirmed' }), 200);

  const { columns } = expect(await staff.get(`${dashboard}/board`), 200);
  assert.deepEqual(Object.keys(columns), ['placed', 'confirmed', 'shipped', 'delivered', 'cancelled']);
  assert.equal(columns.placed.total, 2);
  assert.deepEqual(columns.placed.orders.map(({ orderNumber, items }) => [orderNumber, items]), [[first.orderNumber, 3], [second.orderNumber, 1]]);
  assert.deepEqual(columns.confirmed.orders.map(({ orderNumber, customerName }) => [orderNumber, customerName]), [[third.orderNumber, credentials.name]]);
  assert.ok(new Date(columns.confirmed.orders[0].statusSince) >= new Date(columns.confirmed.orders[0].placedAt));
  assert.deepEqual(columns.shipped, { total: 0, orders: [] });
});

test('Board, activity and overview sections follow view Permission', async () => {
  const app = await startApp();
  const { staff, superAdmin, id } = await app.withStaffMember();
  const grant = (permissions) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions });
  const { small, order } = await shop(app, superAdmin);
  const placed = await order([{ pack: small, quantity: 1 }]);
  expect(await app.client.post('/api/public/enquiries', { name: credentials.name, email: credentials.email, message: 'An enquiry' }), 201);

  expect(await app.client.get(`${dashboard}/overview`), 401);
  const sections = async () => Object.keys(expect(await staff.get(`${dashboard}/overview`), 200)).filter((key) => !['range', 'generatedAt'].includes(key));
  const kinds = async () => [...new Set(expect(await staff.get(`${dashboard}/activity`), 200).events.map(({ kind }) => kind))].sort();
  assert.deepEqual(await sections(), []);
  assert.deepEqual(await kinds(), []);
  expect(await staff.get(`${dashboard}/board`), 403);

  expect(await grant({ orders: 'view' }), 200);
  assert.deepEqual(await sections(), ['orders']);
  assert.equal(expect(await staff.get(`${dashboard}/overview`), 200).orders.staffHandling, undefined);
  assert.deepEqual(await kinds(), ['order']);
  const { columns } = expect(await staff.get(`${dashboard}/board`), 200);
  assert.deepEqual(columns.placed.orders.map(({ orderNumber }) => orderNumber), [placed.orderNumber]);

  expect(await grant({ enquiries: 'view', customers: 'view', products: 'view' }), 200);
  assert.deepEqual((await sections()).sort(), ['customers', 'enquiries', 'moderation', 'stock', 'waiting']);
  assert.deepEqual(await kinds(), ['customer', 'enquiry']);
  const events = expect(await superAdmin.get(`${dashboard}/activity`), 200).events;
  assert.ok(events.some(({ kind, orderNumber, status, actorType }) => kind === 'order' && orderNumber === placed.orderNumber && status === 'placed' && actorType === 'customer'));
  assert.ok(events.every((event, index) => index === 0 || events[index - 1].at >= event.at));
});
