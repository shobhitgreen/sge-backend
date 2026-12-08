import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

test('health reports the database as ready', async () => {
  const { client } = await startApp();

  const response = await client.get('/api/health');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { ok: true, database: 'ready' });
});
