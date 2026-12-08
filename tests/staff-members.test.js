import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priya, startApp, superAdminLogin } from './harness.js';

test('the Super Admin creates a Staff member who can log in and starts with no Permissions', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const created = await superAdmin.post('/api/admin/staff', priya);

  assert.equal(created.status, 201);
  assert.equal(created.body.staff.email, priya.email);
  assert.equal(created.body.staff.isSuperAdmin, false);
  assert.deepEqual(created.body.staff.permissions, {});
  const staff = await app.newClient().logIn(priya);
  assert.equal(staff.name, priya.name);
  assert.deepEqual(staff.permissions, {});
});

test('only the Super Admin can manage Staff members', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const ravi = { name: 'Ravi', email: 'ravi@example.com', password: 'ravi initial passphrase' };
  /** @type {{ method: string, path: string, body?: unknown }[]} */
  const attempts = [
    { method: 'GET', path: '/api/admin/staff' },
    { method: 'POST', path: '/api/admin/staff', body: ravi },
    { method: 'PUT', path: `/api/admin/staff/${id}/permissions`, body: { permissions: { products: 'edit' } } },
    { method: 'POST', path: `/api/admin/staff/${id}/deactivate` },
    { method: 'POST', path: `/api/admin/staff/${id}/reactivate` },
    { method: 'POST', path: `/api/admin/staff/${id}/password`, body: { password: 'a password priya chose herself' } },
  ];

  for (const { method, path, body } of attempts) {
    const byStaff = await staff.request(method, path, { body });
    const byNobody = await app.newClient().request(method, path, { body });
    assert.equal(byStaff.status, 403, `${method} ${path}`);
    assert.equal(byStaff.body.error.code, 'super-admin-only');
    assert.equal(byNobody.status, 401, `${method} ${path}`);
  }
  assert.equal((await app.newClient().post('/api/admin/auth/login', ravi)).status, 401);
  const list = await superAdmin.get('/api/admin/staff');
  assert.deepEqual(list.body.staff.find((member) => member.id === id).permissions, {});
});

test('deactivating a Staff member ends their sessions at once and blocks login', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { products: 'edit' } });

  const deactivated = await superAdmin.post(`/api/admin/staff/${id}/deactivate`);

  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.staff.deactivated, true);
  assert.equal((await staff.get('/api/admin/auth/me')).status, 401);
  assert.equal((await staff.get('/api/admin/products')).status, 401);
  assert.equal((await app.newClient().post('/api/admin/auth/login', priya)).status, 401);
});

test('reactivating a Staff member restores login and their Permissions, but not their old sessions', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { faqs: 'edit' } });
  await superAdmin.post(`/api/admin/staff/${id}/deactivate`);

  const reactivated = await superAdmin.post(`/api/admin/staff/${id}/reactivate`);

  assert.equal(reactivated.status, 200);
  assert.equal(reactivated.body.staff.deactivated, false);
  assert.equal((await staff.get('/api/admin/auth/me')).status, 401);
  const returning = await app.newClient().logIn(priya);
  assert.deepEqual(returning.permissions, { faqs: 'edit' });
});

test('resetting a Staff member\'s password ends their sessions and only the new password works', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const newPassword = 'priya replacement passphrase';

  const reset = await superAdmin.post(`/api/admin/staff/${id}/password`, { password: newPassword });

  assert.equal(reset.status, 200);
  assert.equal((await staff.get('/api/admin/auth/me')).status, 401);
  assert.equal((await app.newClient().post('/api/admin/auth/login', priya)).status, 401);
  await app.newClient().logIn({ email: priya.email, password: newPassword });
});

test('a reset password must meet the same rules as any other', async () => {
  const app = await startApp();
  const { superAdmin, id } = await app.withStaffMember();

  const reset = await superAdmin.post(`/api/admin/staff/${id}/password`, { password: 'short' });

  assert.equal(reset.status, 400);
  assert.match(reset.body.error.fields.password, /at least 12 characters/);
});

test('the Super Admin lists every Staff member, including Deactivated ones', async () => {
  const app = await startApp();
  const { superAdmin, id } = await app.withStaffMember();
  await superAdmin.post(`/api/admin/staff/${id}/deactivate`);

  const list = await superAdmin.get('/api/admin/staff');

  assert.equal(list.status, 200);
  assert.deepEqual(list.body.staff.map((member) => [member.email, member.deactivated]), [
    [superAdminLogin.email, false],
    [priya.email, true],
  ]);
  assert.ok(list.body.staff.every((member) => !('passwordHash' in member)));
});

test('the Super Admin\'s own account cannot be deactivated or reset from Staff management', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const { id } = (await superAdmin.get('/api/admin/auth/me')).body.staff;

  const deactivate = await superAdmin.post(`/api/admin/staff/${id}/deactivate`);
  const reset = await superAdmin.post(`/api/admin/staff/${id}/password`, { password: 'a replacement passphrase' });

  assert.equal(deactivate.status, 409);
  assert.equal(reset.status, 409);
  assert.equal((await superAdmin.get('/api/admin/auth/me')).status, 200);
});

test('changing a Staff member who does not exist is refused', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const unknown = await superAdmin.post('/api/admin/staff/7c2e8f4a-0b1d-4c3e-9f5a-6b7c8d9e0f1a/deactivate');
  const malformed = await superAdmin.post('/api/admin/staff/not-an-id/deactivate');

  assert.equal(unknown.status, 404);
  assert.equal(malformed.status, 404);
});

test('a duplicate email or missing name is refused with field messages', async () => {
  const app = await startApp();
  const { superAdmin } = await app.withStaffMember();

  const duplicate = await superAdmin.post('/api/admin/staff', { ...priya, email: 'PRIYA@shobhitgreenenergy.com' });
  const nameless = await superAdmin.post('/api/admin/staff', { email: 'new@example.com', password: priya.password });

  assert.equal(duplicate.status, 400);
  assert.match(duplicate.body.error.fields.email, /already exists/);
  assert.equal(nameless.status, 400);
  assert.ok(nameless.body.error.fields.name);
});
