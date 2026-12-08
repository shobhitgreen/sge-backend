import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const priya = { name: 'Priya Shah', email: 'priya@shobhitgreenenergy.com', password: 'priya initial passphrase' };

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

test('only the Super Admin can create Staff members', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  await superAdmin.post('/api/admin/staff', priya);
  const staff = app.newClient();
  await staff.logIn(priya);
  const ravi = { name: 'Ravi', email: 'ravi@example.com', password: 'ravi initial passphrase' };

  const byStaff = await staff.post('/api/admin/staff', ravi);
  const byNobody = await app.newClient().post('/api/admin/staff', ravi);

  assert.equal(byStaff.status, 403);
  assert.equal(byStaff.body.error.code, 'super-admin-only');
  assert.equal(byNobody.status, 401);
  assert.equal((await app.newClient().post('/api/admin/auth/login', ravi)).status, 401);
});

async function withStaffMember() {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();
  const { body } = await superAdmin.post('/api/admin/staff', priya);
  const staff = app.newClient();
  await staff.logIn(priya);
  return { app, superAdmin, staff, id: body.staff.id };
}

test('deactivating a Staff member ends their sessions at once and blocks login', async () => {
  const { app, superAdmin, staff, id } = await withStaffMember();

  const deactivated = await superAdmin.post(`/api/admin/staff/${id}/deactivate`);

  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.staff.deactivated, true);
  assert.equal((await staff.get('/api/admin/auth/me')).status, 401);
  assert.equal((await app.newClient().post('/api/admin/auth/login', priya)).status, 401);
});

test('reactivating a Staff member restores login and their Permissions, but not their old sessions', async () => {
  const { app, superAdmin, staff, id } = await withStaffMember();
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
  const { app, superAdmin, staff, id } = await withStaffMember();
  const newPassword = 'priya replacement passphrase';

  const reset = await superAdmin.post(`/api/admin/staff/${id}/password`, { password: newPassword });

  assert.equal(reset.status, 200);
  assert.equal((await staff.get('/api/admin/auth/me')).status, 401);
  assert.equal((await app.newClient().post('/api/admin/auth/login', priya)).status, 401);
  await app.newClient().logIn({ email: priya.email, password: newPassword });
});

test('a reset password must meet the same rules as any other', async () => {
  const { superAdmin, id } = await withStaffMember();

  const reset = await superAdmin.post(`/api/admin/staff/${id}/password`, { password: 'short' });

  assert.equal(reset.status, 400);
  assert.match(reset.body.error.fields.password, /at least 12 characters/);
});

test('the Super Admin lists every Staff member, including Deactivated ones', async () => {
  const { superAdmin, id } = await withStaffMember();
  await superAdmin.post(`/api/admin/staff/${id}/deactivate`);

  const list = await superAdmin.get('/api/admin/staff');

  assert.equal(list.status, 200);
  assert.deepEqual(list.body.staff.map((member) => [member.email, member.deactivated]), [
    ['superadmin@shobhitgreenenergy.com', false],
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
  const { superAdmin } = await withStaffMember();

  const duplicate = await superAdmin.post('/api/admin/staff', { ...priya, email: 'PRIYA@shobhitgreenenergy.com' });
  const nameless = await superAdmin.post('/api/admin/staff', { email: 'new@example.com', password: priya.password });

  assert.equal(duplicate.status, 400);
  assert.match(duplicate.body.error.fields.email, /already exists/);
  assert.equal(nameless.status, 400);
  assert.ok(nameless.body.error.fields.name);
});
