import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const root = '/api/admin/customers';
const auth = '/api/customer/auth';
const first = { name: 'Asha Singh', phone: '9876543210', email: 'asha@example.com', password: 'Customer123' };
const second = { name: 'Kabir Mehta', phone: '8765432109', email: 'kabir_lab@example.net', password: 'Another123' };
const delivery = { recipientName: 'Asha Singh', line1: '42 Station Road', line2: '', city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' };

async function signup(client, details = first) {
  const result = await client.post(`${auth}/signup`, details);
  assert.equal(result.status, 201);
  return result.body.customer;
}

function assertCustomerSummary(customer, expected) {
  const { createdAt, deactivatedAt, ...profile } = customer;
  assert.deepEqual(profile, expected);
  assert.ok(Number.isFinite(Date.parse(createdAt)));
  assert.equal(deactivatedAt, null);
}

test('Staff can list, search and open Customers without receiving password data', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  assert.deepEqual((await staff.get(root)).body, { customers: [], hasMore: false });
  const asha = await signup(app.client);
  const kabir = await signup(app.client, second);
  assert.equal((await app.client.post(`${auth}/login`, first)).status, 200);
  const saved = await app.client.post('/api/customer/addresses', delivery);
  assert.equal(saved.status, 201);

  const list = await staff.get(root);
  assert.equal(list.status, 200);
  assert.equal(list.headers.get('cache-control'), 'no-store');
  assertCustomerSummary(list.body.customers.find(({ id }) => id === asha.id), asha);
  assertCustomerSummary(list.body.customers.find(({ id }) => id === kabir.id), kabir);
  for (const { query, matches } of [
    { query: '  ASHA ', matches: [asha.id] },
    { query: 'EXAMPLE.NET', matches: [kabir.id] },
    { query: '9876', matches: [asha.id] },
    { query: '_', matches: [kabir.id] },
    { query: '%', matches: [] },
    { query: 'unknown', matches: [] },
  ]) {
    const found = await staff.get(`${root}?q=${encodeURIComponent(query)}`);
    assert.equal(found.status, 200);
    assert.deepEqual(found.body.customers.map(({ id }) => id), matches);
  }
  const detail = await staff.get(`${root}/${asha.id}`);
  assert.equal(detail.status, 200);
  assertCustomerSummary(detail.body.customer, asha);
  assert.deepEqual(detail.body.addresses, [saved.body.address]);
  assert.equal((await staff.get(`${root}/missing`)).status, 404);
  assert.equal((await staff.get(`${root}?page=0`)).status, 400);
  assert.equal((await staff.get(`${root}?q=%00`)).status, 400);
  assert.deepEqual((await staff.get(`${root}?page=2`)).body, { customers: [], hasMore: false });
});

test('Customer administration requires Staff Customers Permission and changes require edit rights', async () => {
  const app = await startApp();
  const { staff, superAdmin, id } = await app.withStaffMember();
  const customer = await signup(app.client);
  const path = `${root}/${customer.id}`;
  assert.equal((await app.client.post(`${auth}/login`, first)).status, 200);
  assert.equal((await app.client.get(path)).status, 401);
  assert.equal((await staff.get(root)).status, 403);
  assert.equal((await staff.get(path)).status, 403);
  const grant = (permissions) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions });
  assert.equal((await grant({ orders: 'edit' })).status, 200);
  assert.equal((await staff.get(path)).status, 403);
  assert.equal((await grant({ customers: 'view' })).status, 200);
  assert.equal((await staff.get(root)).status, 200);
  assert.equal((await staff.get(path)).status, 200);
  assert.equal((await staff.post(`${path}/deactivate`)).status, 403);
  assert.equal((await staff.post(`${path}/reactivate`)).status, 403);
  assert.equal((await grant({ customers: 'edit' })).status, 200);
  assert.equal((await staff.post(`${path}/deactivate`, undefined, { origin: 'http://other.test' })).status, 403);
  assert.equal((await staff.post(`${path}/deactivate`)).status, 200);
  assert.equal((await staff.post(`${path}/reactivate`)).status, 200);
});

test('Staff can page through a search without repeating Customers', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  for (let index = 1; index <= 51; index += 1) {
    const suffix = String(index).padStart(2, '0');
    await signup(app.client, { ...first, name: `Market Customer ${suffix}`, email: `market${suffix}@example.com` });
  }
  await signup(app.client, second);
  const pageOne = await staff.get(`${root}?q=market`);
  const pageTwo = await staff.get(`${root}?q=market&page=2`);
  assert.equal(pageOne.status, 200);
  assert.equal(pageOne.body.hasMore, true);
  assert.equal(pageOne.body.customers.length, 50);
  assert.equal(pageOne.body.customers[0].name, 'Market Customer 01');
  assert.equal(pageOne.body.customers[49].name, 'Market Customer 50');
  assert.equal(pageTwo.status, 200);
  assert.equal(pageTwo.body.hasMore, false);
  assert.deepEqual(pageTwo.body.customers.map(({ name }) => name), ['Market Customer 51']);
});

test('Deactivation ends all Customer sessions and reactivation requires a fresh login', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const otherSession = app.newClient();
  const { id } = await signup(app.client);
  const path = `${root}/${id}`;
  assert.equal((await app.client.post(`${auth}/login`, first)).status, 200);
  assert.equal((await otherSession.post(`${auth}/login`, { ...first, keepLoggedIn: true })).status, 200);
  const saved = await app.client.post('/api/customer/addresses', delivery);
  assert.equal(saved.status, 201);
  const deactivated = await staff.post(`${path}/deactivate`);
  assert.equal(deactivated.status, 200);
  assert.ok(deactivated.body.customer.deactivatedAt);
  assert.equal((await staff.post(`${path}/deactivate`)).body.customer.deactivatedAt, deactivated.body.customer.deactivatedAt);
  assert.equal((await app.client.get(`${auth}/me`)).status, 401);
  assert.equal((await otherSession.get(`${auth}/me`)).status, 401);
  assert.equal((await otherSession.post(`${auth}/login`, first)).body.error.code, 'customer-deactivated');
  assert.deepEqual((await staff.get(path)).body.addresses, [saved.body.address]);
  assert.equal((await staff.post(`${path}/reactivate`)).body.customer.deactivatedAt, null);
  assert.equal((await app.client.get(`${auth}/me`)).status, 401);
  assert.equal((await otherSession.get(`${auth}/me`)).status, 401);
  assert.equal((await app.client.post(`${auth}/login`, first)).status, 200);
  assert.deepEqual((await app.client.get('/api/customer/addresses')).body.addresses, [saved.body.address]);
});
