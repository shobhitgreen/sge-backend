import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { startApp } from './harness.js';

const root = '/api/admin/orders';
const customerRoot = '/api/customer';
const credentials = { name: 'Asha Singh', email: 'asha@example.com', phone: '9876543210', password: 'Customer123' };
const address = { recipientName: 'Asha Singh', line1: 'Station Road', city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' };
const states = ['placed', 'confirmed', 'shipped', 'delivered', 'cancelled'];

function check(response, status) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
}

async function prepare(app, staff) {
  check(await app.client.post(`${customerRoot}/auth/signup`, credentials), 201);
  check(await app.client.post(`${customerRoot}/auth/login`, credentials), 200);
  const { product } = check(await staff.post('/api/admin/products', {
    name: 'Organic fertilizer', description: 'Fertilizer for farms.', kind: 'orderable',
    packSizes: [{ label: '25 kg', pricePaise: 45000 }],
  }), 201);
  check(await staff.post(`/api/admin/products/${product.id}/publish`), 200);
  return async () => {
    check(await app.client.post(`${customerRoot}/cart/items`, {
      productId: product.id, packSizeId: product.draft.packSizes[0].id, quantity: 2,
    }), 200);
    const { cartVersion } = check(await app.client.get(`${customerRoot}/checkout`), 200);
    return check(await app.client.post(`${customerRoot}/checkout`, { requestId: randomUUID(), cartVersion, address }), 201).order;
  };
}

test('Staff can filter and search Orders with view Permission, and edit actions require Orders edit Permission', async () => {
  const app = await startApp();
  const { staff, superAdmin, id } = await app.withStaffMember();
  const place = await prepare(app, superAdmin);
  const { orderNumber } = await place();
  const path = `${root}/${orderNumber}`;
  const grant = (permissions) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions });
  check(await app.client.get(root), 401);
  check(await staff.get(root), 403);
  check(await grant({ customers: 'edit' }), 200);
  check(await staff.get(path), 403);
  check(await grant({ orders: 'view' }), 200);
  for (const query of ['', 'q=asha', 'q=EXAMPLE.COM', 'q=98765', `q=${orderNumber}`, 'status=placed']) {
    assert.deepEqual(check(await staff.get(`${root}?${query}`), 200).orders.map((item) => item.orderNumber), [orderNumber]);
  }
  for (const query of ['status=shipped', 'q=%25', 'q=missing']) {
    assert.deepEqual(check(await staff.get(`${root}?${query}`), 200).orders, []);
  }
  check(await staff.get(`${root}?status=bad`), 400);
  const [summary] = check(await staff.get(root), 200).orders;
  assert.deepEqual([summary.purchased, summary.lineCount, summary.items, summary.paymentMethod], ['Organic fertilizer', 1, 2, 'cash-on-delivery']);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  for (const query of [`from=${today}`, `to=${today}`, `from=${today}&to=${today}`, 'from=2020-01-01']) {
    assert.deepEqual(check(await staff.get(`${root}?${query}`), 200).orders.map((item) => item.orderNumber), [orderNumber], query);
  }
  for (const query of ['to=2020-01-01', 'from=2999-01-01']) assert.deepEqual(check(await staff.get(`${root}?${query}`), 200).orders, []);
  for (const query of ['from=2026-02-30', 'from=today', `from=${today}&to=2020-01-01`]) check(await staff.get(`${root}?${query}`), 400);
  const detail = check(await staff.get(path), 200);
  assert.equal(detail.order.customer.name, credentials.name);
  assert.deepEqual(detail.history.map(({ status, actorType, actorName }) => [status, actorType, actorName]), [['placed', 'customer', credentials.name]]);
  check(await staff.put(`${path}/status`, { status: 'confirmed' }), 403);
  check(await staff.post(`${path}/notes`, { text: 'Private' }), 403);
  check(await grant({ orders: 'edit' }), 200);
  check(await staff.put(`${path}/status`, { status: 'confirmed' }, { origin: 'http://other.test' }), 403);
  check(await staff.put(`${path}/status`, { status: 'confirmed' }), 200);
  const { note } = check(await staff.post(`${path}/notes`, { text: 'Call before delivery.' }), 201);
  assert.equal(note.staffName, 'Priya Shah');
  assert.deepEqual(check(await staff.get(path), 200).notes, [note]);
  const customer = check(await app.client.get(`${customerRoot}/orders/${orderNumber}`), 200);
  assert.equal(customer.order.status, 'confirmed');
  assert.ok(!JSON.stringify(customer).includes(note.text));
  assert.ok(!JSON.stringify(check(await app.client.get(`${customerRoot}/orders`), 200)).includes(note.text));
});

test('Staff status transitions enforce every permitted direction and retain the Order snapshots', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const place = await prepare(app, staff);
  const original = await place();
  const path = `${root}/${original.orderNumber}`;
  for (const [from, next] of [['placed', 'confirmed'], ['confirmed', 'shipped'], ['shipped', 'delivered'], ['delivered', null]]) {
    for (const target of states) {
      if (target === next || (target === 'cancelled' && from !== 'delivered')) continue;
      check(await staff.put(`${path}/status`, { status: target, reason: 'Test' }), 409);
    }
    if (next) check(await staff.put(`${path}/status`, { status: next, lines: [], totalPaise: 1 }), 200);
  }
  const { order, history } = check(await staff.get(path), 200);
  assert.deepEqual(order.lines, original.lines);
  assert.equal(order.totalPaise, original.totalPaise);
  assert.deepEqual(history.map((event) => event.status), ['placed', 'confirmed', 'shipped', 'delivered']);
  assert.ok(history.every(({ changedAt }) => Number.isFinite(Date.parse(changedAt))));
  assert.ok(history.slice(1).every(({ actorName, actorType }) => actorName === 'Super Admin' && actorType === 'staff'));
});

test('Staff cancellation requires a Customer-visible reason and history also records Customer cancellation', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const place = await prepare(app, staff);
  for (const transitions of [[], ['confirmed'], ['confirmed', 'shipped']]) {
    const { orderNumber } = await place();
    const path = `${root}/${orderNumber}`;
    for (const status of transitions) check(await staff.put(`${path}/status`, { status }), 200);
    check(await staff.put(`${path}/status`, { status: 'cancelled', reason: ' ' }), 400);
    const reason = 'Delivery could not be completed.';
    check(await staff.put(`${path}/status`, { status: 'cancelled', reason }), 200);
    for (const status of states) check(await staff.put(`${path}/status`, { status, reason }), 409);
    assert.equal(check(await app.client.get(`${customerRoot}/orders/${orderNumber}`), 200).order.cancellationReason, reason);
    assert.equal(check(await staff.get(path), 200).history.at(-1).reason, reason);
  }
  const { orderNumber } = await place();
  check(await app.client.post(`${customerRoot}/orders/${orderNumber}/cancel`, { reason: 'Plans changed.' }), 200);
  const event = check(await staff.get(`${root}/${orderNumber}`), 200).history.at(-1);
  assert.deepEqual([event.status, event.actorType, event.actorName, event.reason], ['cancelled', 'customer', credentials.name, 'Plans changed.']);
});
