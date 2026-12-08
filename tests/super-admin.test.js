import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const email = 'superadmin@shobhitgreenenergy.com';
const password = 'a long and unique passphrase';

test('the setup command creates a Super Admin who can log in', async () => {
  const { client, superAdmin } = await startApp();

  const setup = await superAdmin('create', [email, password, password]);
  assert.equal(setup.code, 0, setup.output);

  const login = await client.post('/api/admin/auth/login', { email, password });
  assert.equal(login.status, 200);
  assert.equal(login.body.staff.email, email);
  assert.equal(login.body.staff.isSuperAdmin, true);

  const me = await client.get('/api/admin/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.staff.email, email);
});

test('the setup command refuses to create a second Super Admin', async () => {
  const { client, superAdmin } = await startApp();
  await superAdmin('create', [email, password, password]);

  const second = await superAdmin('create', ['intruder@example.com', 'another long passphrase', 'another long passphrase']);

  assert.notEqual(second.code, 0);
  assert.match(second.output, /already exists/);
  const login = await client.post('/api/admin/auth/login', { email: 'intruder@example.com', password: 'another long passphrase' });
  assert.equal(login.status, 401);
});

test('the setup command rejects a short password and creates nobody', async () => {
  const { client, superAdmin } = await startApp();

  const setup = await superAdmin('create', [email, 'short', 'short']);

  assert.notEqual(setup.code, 0);
  assert.match(setup.output, /at least 12 characters/);
  assert.equal((await client.post('/api/admin/auth/login', { email, password: 'short' })).status, 401);
});

test('the reset command sets a new password and ends every existing session', async () => {
  const { client, newClient, superAdmin } = await startApp();
  await superAdmin('create', [email, password, password]);
  await client.post('/api/admin/auth/login', { email, password });
  const newPassword = 'a brand new long passphrase';

  const reset = await superAdmin('reset', [email, newPassword, newPassword]);

  assert.equal(reset.code, 0, reset.output);
  assert.equal((await client.get('/api/admin/auth/me')).status, 401);
  assert.equal((await newClient().post('/api/admin/auth/login', { email, password })).status, 401);
  assert.equal((await newClient().post('/api/admin/auth/login', { email, password: newPassword })).status, 200);
});

test('the reset command refuses an email that is not the Super Admin', async () => {
  const { client, superAdmin } = await startApp();
  await superAdmin('create', [email, password, password]);

  const reset = await superAdmin('reset', ['someone@example.com', 'a brand new long passphrase', 'a brand new long passphrase']);

  assert.notEqual(reset.code, 0);
  assert.match(reset.output, /not the Super Admin/);
  assert.equal((await client.post('/api/admin/auth/login', { email, password })).status, 200);
});

test('the setup command rejects passwords that do not match', async () => {
  const { client, superAdmin } = await startApp();

  const setup = await superAdmin('create', [email, password, `${password} typo`]);

  assert.notEqual(setup.code, 0);
  assert.match(setup.output, /do not match/);
  assert.equal((await client.post('/api/admin/auth/login', { email, password })).status, 401);
});
