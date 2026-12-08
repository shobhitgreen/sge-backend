import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priya, startApp, superAdminLogin } from './harness.js';

const newPassword = 'priya chosen passphrase';

test('a Staff member changes their password, staying signed in here and signed out elsewhere', async () => {
  const app = await startApp();
  const { staff } = await app.withStaffMember();
  const otherDevice = app.newClient();
  await otherDevice.logIn(priya);

  const changed = await staff.post('/api/admin/settings/password', { currentPassword: priya.password, newPassword });

  assert.equal(changed.status, 204);
  assert.equal((await staff.get('/api/admin/auth/me')).status, 200);
  assert.equal((await otherDevice.get('/api/admin/auth/me')).status, 401);
  assert.equal((await app.newClient().post('/api/admin/auth/login', priya)).status, 401);
  await app.newClient().logIn({ email: priya.email, password: newPassword });
});

test('changing your password requires the current password', async () => {
  const app = await startApp();
  const { staff } = await app.withStaffMember();

  const wrong = await staff.post('/api/admin/settings/password', { currentPassword: 'not my passphrase', newPassword });

  assert.equal(wrong.status, 400);
  assert.match(wrong.body.error.fields.currentPassword, /incorrect/);
  await app.newClient().logIn(priya);
});

test('after five wrong current passwords, password changes are refused for a while', async () => {
  const app = await startApp();
  const { staff } = await app.withStaffMember();
  for (let attempt = 0; attempt < 5; attempt++) {
    await staff.post('/api/admin/settings/password', { currentPassword: 'a guess', newPassword });
  }

  const blocked = await staff.post('/api/admin/settings/password', { currentPassword: priya.password, newPassword });

  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'too-many-attempts');
  await app.newClient().logIn(priya);
});

test('a new password must meet the password rules', async () => {
  const app = await startApp();
  const { staff } = await app.withStaffMember();

  const weak = await staff.post('/api/admin/settings/password', { currentPassword: priya.password, newPassword: 'short' });

  assert.equal(weak.status, 400);
  assert.match(weak.body.error.fields.newPassword, /at least 12 characters/);
});

test('the Super Admin changes their own password in Settings', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  const changed = await superAdmin.post('/api/admin/settings/password', { currentPassword: superAdminLogin.password, newPassword });

  assert.equal(changed.status, 204);
  await app.newClient().logIn({ email: superAdminLogin.email, password: newPassword });
});

test('changing a password needs a signed-in Staff member', async () => {
  const app = await startApp();

  const anonymous = await app.client.post('/api/admin/settings/password', { currentPassword: 'x', newPassword });

  assert.equal(anonymous.status, 401);
});
