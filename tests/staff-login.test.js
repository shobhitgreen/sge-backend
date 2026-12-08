import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const email = 'owner@shobhitgreenenergy.com';
const password = 'a long and unique passphrase';

async function withSuperAdmin() {
  const app = await startApp();
  const setup = await app.superAdmin('create', [email, password, password]);
  assert.equal(setup.code, 0, setup.output);
  return app;
}

test('a wrong password and an unknown email get the same refusal and no session', async () => {
  const { client } = await withSuperAdmin();

  const wrongPassword = await client.post('/api/admin/auth/login', { email, password: 'not the passphrase' });
  const unknownEmail = await client.post('/api/admin/auth/login', { email: 'nobody@example.com', password });

  assert.equal(wrongPassword.status, 401);
  assert.deepEqual(unknownEmail.body, wrongPassword.body);
  assert.equal((await client.get('/api/admin/auth/me')).status, 401);
});

test('email matching ignores case and surrounding spaces', async () => {
  const { client } = await withSuperAdmin();

  const login = await client.post('/api/admin/auth/login', { email: '  Owner@ShobhitGreenEnergy.com ', password });

  assert.equal(login.status, 200);
});

test('after five failed attempts for an email, even the right password is refused for a while', async () => {
  const { client } = await withSuperAdmin();
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await client.post('/api/admin/auth/login', { email, password: 'guess' })).status, 401);
  }

  const blocked = await client.post('/api/admin/auth/login', { email, password });

  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'too-many-attempts');
  assert.equal((await client.get('/api/admin/auth/me')).status, 401);
});

test('failed attempts against one email do not block a different email', async () => {
  const { client } = await withSuperAdmin();
  for (let attempt = 0; attempt < 5; attempt++) await client.post('/api/admin/auth/login', { email: 'someone@example.com', password: 'guess' });

  const login = await client.post('/api/admin/auth/login', { email, password });

  assert.equal(login.status, 200);
});

test('logging out ends the session', async () => {
  const { client } = await withSuperAdmin();
  await client.post('/api/admin/auth/login', { email, password });
  const token = client.cookies.get('sge_staff');

  const logout = await client.post('/api/admin/auth/logout');

  assert.equal(logout.status, 204);
  assert.equal((await client.get('/api/admin/auth/me')).status, 401);
  const replayed = await client.get('/api/admin/auth/me', { cookie: `sge_staff=${token}` });
  assert.equal(replayed.status, 401);
});
