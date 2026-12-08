import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const email = 'superadmin@shobhitgreenenergy.com';
const password = 'a long and unique passphrase';

async function withSuperAdmin(config = {}) {
  const app = await startApp({ config });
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

  const login = await client.post('/api/admin/auth/login', { email: '  SuperAdmin@ShobhitGreenEnergy.com ', password });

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

test('failed attempts from one address do not lock the account out for other addresses', async () => {
  const { client } = await withSuperAdmin({ trustProxy: 1 });
  const attacker = { 'x-forwarded-for': '203.0.113.5' };
  for (let attempt = 0; attempt < 5; attempt++) await client.post('/api/admin/auth/login', { email, password: 'guess' }, { headers: attacker });
  assert.equal((await client.post('/api/admin/auth/login', { email, password }, { headers: attacker })).status, 429);

  const login = await client.post('/api/admin/auth/login', { email, password }, { headers: { 'x-forwarded-for': '198.51.100.7' } });

  assert.equal(login.status, 200);
});

test('one address trying many emails is blocked after twenty failures', async () => {
  const { client } = await withSuperAdmin();
  for (let attempt = 0; attempt < 20; attempt++) {
    await client.post('/api/admin/auth/login', { email: `person${attempt}@example.com`, password: 'guess' });
  }

  const blocked = await client.post('/api/admin/auth/login', { email, password });

  assert.equal(blocked.status, 429);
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
