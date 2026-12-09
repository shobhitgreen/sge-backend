import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const account = { name: 'Asha Singh', email: 'asha@example.com', phone: '9876543210', password: 'Customer123' };
const address = { recipientName: 'Asha Singh', line1: '42 Station Road', line2: '', city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' };
const root = '/api/customer';
const auth = `${root}/auth`;

async function signup(client, details = account) {
  const result = await client.post(`${auth}/signup`, details);
  assert.equal(result.status, 201);
  return result.body.customer;
}

const login = (client, extra = {}) => client.post(`${auth}/login`, { email: account.email, password: account.password, ...extra });

test('Customer signup validates each field, stores normalized details and refuses duplicate email', async () => {
  const { client } = await startApp();
  const invalid = await client.post(`${auth}/signup`, { name: ' ', email: 'bad', phone: '1234', password: 'password' });
  assert.equal(invalid.status, 400);
  assert.deepEqual(Object.keys(invalid.body.error.fields).sort(), ['email', 'name', 'password', 'phone']);
  assert.equal((await client.post(`${auth}/signup`, account, { origin: 'http://other.test' })).status, 403);
  const customer = await signup(client, { ...account, email: ' ASHA@EXAMPLE.COM ' });
  assert.deepEqual(customer, { id: customer.id, name: account.name, email: account.email, phone: account.phone });
  const duplicate = await client.post(`${auth}/signup`, account);
  assert.equal(duplicate.status, 409);
  assert.match(duplicate.body.error.fields.email, /already registered/i);
});

test('Customer sessions expire after one or thirty days, stay separate from Staff sessions, and end on logout', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  assert.equal((await staff.get(`${auth}/me`)).status, 401);
  const { id } = await signup(app.client);
  assert.equal((await login(app.client, { password: 'wrong' })).status, 401);
  const short = await login(app.client);
  assert.equal(short.status, 200);
  assert.match(short.headers.getSetCookie()[0], /Max-Age=86400(?:;|$)/);
  assert.match(short.headers.getSetCookie()[0], /HttpOnly/);
  assert.match(short.headers.getSetCookie()[0], /Path=\/api\/customer/);
  assert.equal((await app.client.get('/api/admin/auth/me')).status, 401);
  assert.equal((await app.client.get(`${auth}/me`)).status, 200);
  const long = await login(app.client, { keepLoggedIn: true });
  assert.equal(long.status, 200);
  assert.match(long.headers.getSetCookie()[0], /Max-Age=2592000(?:;|$)/);
  const signedInCookie = `sge_customer=${app.client.cookies.get('sge_customer')}`;
  assert.equal((await app.client.post(`${auth}/logout`)).status, 204);
  assert.equal((await app.client.get(`${auth}/me`, { cookie: signedInCookie })).status, 401);
  assert.equal((await app.client.get(`${auth}/me`, { cookie: 'sge_customer=%' })).status, 401);
  assert.equal((await login(app.client)).status, 200);
  await app.expireCustomerSessions(id);
  assert.equal((await app.client.get(`${auth}/me`)).status, 401);
});

test('Repeated failed Customer logins are rate-limited', async () => {
  const { client } = await startApp();
  await signup(client);
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await login(client, { password: 'wrong' })).status, 401);
  }
  assert.equal((await login(client)).status, 429);
});

test('Customer signup, login and password changes apply the same character limit to Unicode passwords', async () => {
  const { client } = await startApp();
  const password = 'अ1' + '🌿'.repeat(70);
  const tooLong = await client.post(`${auth}/signup`, { ...account, password: password + '🌿' });
  assert.equal(tooLong.status, 400);
  assert.ok(tooLong.body.error.fields.password);
  await signup(client, { ...account, password });
  assert.equal((await login(client, { password })).status, 200);
  assert.equal((await client.put(`${root}/profile/password`, { currentPassword: password, newPassword: 'भारत1234' })).status, 204);
  assert.equal((await login(client, { password: 'भारत1234' })).status, 200);
});

test('Customers can edit their profile and change their password with their current password', async () => {
  const { client, newClient } = await startApp();
  const otherSession = newClient();
  const customer = await signup(client);
  assert.equal((await login(client)).status, 200);
  assert.equal((await login(otherSession)).status, 200);
  assert.equal((await client.put(`${root}/profile`, { name: '', phone: '0123456789' })).status, 400);
  const edited = await client.put(`${root}/profile`, { name: 'Asha Kaur', phone: '8765432109' });
  assert.deepEqual(edited.body.customer, { ...customer, name: 'Asha Kaur', phone: '8765432109' });
  const endpoint = `${root}/profile/password`;
  assert.equal((await client.put(endpoint, { currentPassword: 'incorrect', newPassword: 'Replacement123' })).status, 400);
  assert.equal((await client.put(endpoint, { currentPassword: account.password, newPassword: 'short' })).status, 400);
  assert.equal((await client.put(endpoint, { currentPassword: account.password, newPassword: 'Replacement123' })).status, 204);
  assert.equal((await client.get(`${auth}/me`)).status, 200);
  assert.equal((await otherSession.get(`${auth}/me`)).status, 401);
  assert.equal((await login(otherSession)).status, 401);
  assert.equal((await login(otherSession, { password: 'Replacement123' })).status, 200);
});

test('A Deactivated Customer loses access and gets a clear message after entering their correct password', async () => {
  const app = await startApp();
  const { id } = await signup(app.client);
  await login(app.client);
  await app.deactivateCustomer(id);
  assert.equal((await app.client.get(`${auth}/me`)).status, 401);
  assert.equal((await login(app.client, { password: 'incorrect' })).status, 401);
  const loginResult = await login(app.client);
  assert.equal(loginResult.status, 403);
  assert.equal(loginResult.body.error.code, 'customer-deactivated');
  assert.match(loginResult.body.error.message, /deactivated/i);
});

test('A Customer can save several delivery addresses and can access only their own', async () => {
  const { client, newClient } = await startApp();
  const other = newClient();
  const endpoint = `${root}/addresses`;
  assert.equal((await client.get(endpoint)).status, 401);
  await signup(client);
  await login(client);
  const invalid = await client.post(endpoint, { ...address, pinCode: '12345' });
  assert.equal(invalid.status, 400);
  assert.ok(invalid.body.error.fields.pinCode);
  const created = await client.post(endpoint, address);
  assert.equal(created.status, 201);
  const { id } = created.body.address;
  const second = await client.post(endpoint, { ...address, line1: '15 Market Road' });
  assert.equal(second.status, 201);
  await signup(other, { ...account, email: 'other@example.com' });
  await login(other, { email: 'other@example.com' });
  assert.deepEqual((await other.get(endpoint)).body.addresses, []);
  assert.equal((await other.put(`${endpoint}/${id}`, address)).status, 404);
  assert.equal((await other.delete(`${endpoint}/${id}`)).status, 404);
  const updated = await client.put(`${endpoint}/${id}`, { ...address, line2: 'Floor 2' });
  assert.deepEqual(updated.body.address, { id, ...address, line2: 'Floor 2' });
  assert.equal((await client.delete(`${endpoint}/${id}`)).status, 204);
  assert.deepEqual((await client.get(endpoint)).body.addresses, [second.body.address]);
});
