import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const email = 'superadmin@shobhitgreenenergy.com';
const password = 'a long and unique passphrase';

test('changes from another origin, or with no origin, are refused', async () => {
  const { client, superAdmin } = await startApp();
  await superAdmin('create', [email, password, password]);

  const foreign = await client.post('/api/admin/auth/login', { email, password }, { origin: 'https://evil.example' });
  const missing = await client.post('/api/admin/auth/login', { email, password }, { origin: null });

  assert.equal(foreign.status, 403);
  assert.equal(foreign.body.error.code, 'bad-origin');
  assert.equal(missing.status, 403);
  assert.equal(client.cookies.size, 0);
});

test('a configured website origin may change customer data and answers a credentialed preflight', async () => {
  const website = 'http://127.0.0.1:3000';
  const { client } = await startApp({ config: { browserOrigins: [website] } });

  const preflight = await client.request('OPTIONS', '/api/customer/auth/login', { origin: website });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), website);
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');

  const login = await client.post('/api/customer/auth/login', {}, { origin: website });
  assert.notEqual(login.status, 403);
  assert.equal(login.headers.get('access-control-allow-origin'), website);

  const foreign = await client.post('/api/customer/auth/login', {}, { origin: 'https://evil.example' });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.body.error.code, 'bad-origin');
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
});

test('reading data does not require an origin', async () => {
  const { client } = await startApp();

  assert.equal((await client.get('/api/health', { origin: null })).status, 200);
});

test('a body that is not valid JSON gets a JSON error', async () => {
  const { client } = await startApp();

  const response = await client.request('POST', '/api/admin/auth/login', { rawBody: '{"email":' });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'invalid-json');
});

test('a body that is too large is refused with a JSON error', async () => {
  const { client } = await startApp();

  const response = await client.post('/api/admin/auth/login', { email, password: 'x'.repeat(200_000) });

  assert.equal(response.status, 413);
  assert.equal(response.body.error.code, 'too-large');
});

test('a login with missing fields names each missing field', async () => {
  const { client } = await startApp();

  const response = await client.post('/api/admin/auth/login', {});

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'invalid-input');
  assert.deepEqual(Object.keys(response.body.error.fields).sort(), ['email', 'password']);
});

test('an unknown API route gets a JSON 404', async () => {
  const { client } = await startApp();

  const response = await client.get('/api/nothing-here');

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'not-found');
});
