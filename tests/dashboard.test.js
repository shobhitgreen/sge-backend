import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { startApp } from './harness.js';

const dashboard = '/api/admin/dashboard';
const customerRoot = '/api/customer';
const enquiries = '/api/admin/enquiries';
const blog = '/api/admin/blog';
const credentials = { name: 'Asha Singh', email: 'asha@example.com', phone: '9876543210', password: 'Customer123' };
const address = { recipientName: 'Asha Singh', line1: 'Station Road', city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' };

function expect(response, status) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
}

test('Today counts only Placed Orders, unread Enquiries and Pending Comments', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const counts = async () => expect(await staff.get(dashboard), 200).counts;
  assert.deepEqual(await counts(), { placedOrders: 0, unreadEnquiries: 0, pendingComments: 0 });

  expect(await app.client.post(`${customerRoot}/auth/signup`, credentials), 201);
  expect(await app.client.post(`${customerRoot}/auth/login`, credentials), 200);
  const { product } = expect(await staff.post('/api/admin/products', {
    name: 'Organic fertilizer', description: 'Fertilizer for farms.', kind: 'orderable',
    packSizes: [{ label: '25 kg', pricePaise: 45000 }],
  }), 201);
  expect(await staff.post(`/api/admin/products/${product.id}/publish`), 200);
  for (const index of [0, 1]) {
    expect(await app.client.post(`${customerRoot}/cart/items`, {
      productId: product.id, packSizeId: product.draft.packSizes[0].id, quantity: 1,
    }), 200);
    const { cartVersion } = expect(await app.client.get(`${customerRoot}/checkout`), 200);
    const { order } = expect(await app.client.post(`${customerRoot}/checkout`, { requestId: randomUUID(), cartVersion, address }), 201);
    if (index === 1) expect(await staff.put(`/api/admin/orders/${order.orderNumber}/status`, { status: 'confirmed' }), 200);
  }

  for (const message of ['First enquiry', 'Second enquiry', 'Third enquiry']) {
    expect(await app.client.post('/api/public/enquiries', { name: credentials.name, email: credentials.email, message }), 201);
  }
  const { enquiries: inbox } = expect(await staff.get(enquiries), 200);
  expect(await staff.post(`${enquiries}/${inbox[0].id}/read`), 200);
  expect(await staff.post(`${enquiries}/${inbox[1].id}/handle`), 200);

  const { category } = expect(await staff.post(`${blog}/categories`, { name: 'Energy' }), 201);
  const { post } = expect(await staff.post(`${blog}/posts`, {
    title: 'Understanding Biogas', categoryId: category.id, excerpt: 'An introduction.',
    body: [{ type: 'paragraph', text: 'An article.' }],
  }), 201);
  expect(await staff.post(`${blog}/posts/${post.id}/publish`), 200);
  for (const status of ['pending', 'approved', 'rejected']) {
    const { comment } = expect(await app.client.post(`${customerRoot}/blog/${post.draft.slug}/comments`, { text: 'A question.' }), 201);
    if (status !== 'pending') expect(await staff.put(`${blog}/comments/${comment.id}/status`, { status }), 200);
  }

  assert.deepEqual(await counts(), { placedOrders: 1, unreadEnquiries: 1, pendingComments: 1 });
});

test('Today requires a Staff session and omits counts for areas without view Permission', async () => {
  const app = await startApp();
  const { staff, superAdmin, id } = await app.withStaffMember();
  const grant = (permissions) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions });
  const counts = async () => expect(await staff.get(dashboard), 200).counts;
  expect(await app.client.get(dashboard), 401);
  assert.deepEqual(await counts(), {});
  expect(await app.client.post('/api/public/enquiries', { name: credentials.name, email: credentials.email, message: 'An enquiry' }), 201);
  expect(await grant({ customers: 'edit' }), 200);
  assert.deepEqual(await counts(), {});
  expect(await grant({ orders: 'view' }), 200);
  assert.deepEqual(await counts(), { placedOrders: 0 });
  expect(await grant({ blog: 'view', enquiries: 'edit' }), 200);
  assert.deepEqual(await counts(), { unreadEnquiries: 1, pendingComments: 0 });
});
