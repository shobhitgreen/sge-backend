import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const areas = ['products', 'orders', 'customers', 'blog', 'projects', 'gallery', 'team', 'faqs', 'seo', 'enquiries'];

// An allowed request gets past the guard to whatever the area answers (its data, a validation error, or a 404 for
// areas without screens yet); a refused one stops at 403.
const allowed = { allowed: true };
const refused = { status: 403, code: 'no-permission' };
/** @param {{ status: number, body: any }} response */
const outcome = (response) => (response.status === 403 ? { status: 403, code: response.body.error.code } : { allowed: response.status !== 401 });

const withStaffMember = async () => (await startApp()).withStaffMember();

test('a Staff member without Permissions is refused in every area', async () => {
  const { staff } = await withStaffMember();

  for (const area of areas) {
    assert.deepEqual(outcome(await staff.get(`/api/admin/${area}`)), refused, area);
    assert.deepEqual(outcome(await staff.post(`/api/admin/${area}`, {})), refused, area);
  }
});

test('view rights to an area allow reading it but not changing it, and leave other areas closed', async () => {
  const { superAdmin, staff, id } = await withStaffMember();

  const granted = await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { products: 'view' } });

  assert.equal(granted.status, 200);
  assert.deepEqual(granted.body.staff.permissions, { products: 'view' });
  assert.deepEqual((await staff.get('/api/admin/auth/me')).body.staff.permissions, { products: 'view' });
  assert.deepEqual(outcome(await staff.get('/api/admin/products')), allowed);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.deepEqual(outcome(await staff.request(method, '/api/admin/products/1', { body: {} })), refused, method);
  }
  assert.deepEqual(outcome(await staff.get('/api/admin/orders')), refused);
});

test('edit rights to an area allow reading and changing it', async () => {
  const { superAdmin, staff, id } = await withStaffMember();

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { orders: 'edit' } });

  assert.deepEqual(outcome(await staff.get('/api/admin/orders')), allowed);
  assert.deepEqual(outcome(await staff.post('/api/admin/orders', {})), allowed);
  assert.deepEqual(outcome(await staff.request('DELETE', '/api/admin/orders/1')), allowed);
});

test('the Super Admin passes every Permission check', async () => {
  const app = await startApp();
  const superAdmin = await app.signedInSuperAdmin();

  for (const area of areas) {
    assert.deepEqual(outcome(await superAdmin.get(`/api/admin/${area}`)), allowed, area);
    assert.deepEqual(outcome(await superAdmin.post(`/api/admin/${area}`, {})), allowed, area);
  }
  const me = await superAdmin.get('/api/admin/auth/me');
  assert.deepEqual(me.body.staff.permissions, Object.fromEntries(areas.map((area) => [area, 'edit'])));
});

test('granting Permissions replaces the previous ones', async () => {
  const { superAdmin, staff, id } = await withStaffMember();
  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { blog: 'edit', team: 'view' } });

  await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { team: 'edit' } });

  assert.deepEqual(outcome(await staff.get('/api/admin/blog')), refused);
  assert.deepEqual(outcome(await staff.post('/api/admin/team', {})), allowed);
});

test('Permissions must name real areas and levels', async () => {
  const { superAdmin, id } = await withStaffMember();

  const unknownArea = await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { staff: 'edit' } });
  const unknownLevel = await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { blog: 'admin' } });

  assert.equal(unknownArea.status, 400);
  assert.equal(unknownLevel.status, 400);
  assert.ok(unknownLevel.body.error.fields.permissions);
});

test('a Staff member cannot grant Permissions, even to themselves', async () => {
  const { staff, id } = await withStaffMember();

  const attempt = await staff.put(`/api/admin/staff/${id}/permissions`, { permissions: { products: 'edit' } });

  assert.equal(attempt.status, 403);
  assert.deepEqual(outcome(await staff.post('/api/admin/products', {})), refused);
});
