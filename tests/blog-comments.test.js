import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const admin = '/api/admin/blog';
const moderation = `${admin}/comments`;
const auth = '/api/customer/auth';

function expect(result, status) {
  assert.equal(result.status, status, JSON.stringify(result.body));
  return result.body;
}

async function createPost(staff) {
  const { category } = expect(await staff.post(`${admin}/categories`, { name: 'Biogas' }), 201);
  const { post } = expect(await staff.post(`${admin}/posts`, {
    title: 'Understanding Biogas', categoryId: category.id, excerpt: 'An introduction.',
    body: [{ type: 'paragraph', text: 'An article.' }],
  }), 201);
  return post;
}

async function customer(app, name) {
  const client = app.newClient();
  const account = { name, email: `${name.toLowerCase()}@example.com`, phone: '9876543210', password: 'Biogas12345' };
  const { customer: profile } = expect(await client.post(`${auth}/signup`, account), 201);
  expect(await client.post(`${auth}/login`, account), 200);
  return { client, account, profile };
}

test('only signed-in Customers can comment on Published Blog Posts, and new Comments await approval', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const post = await createPost(staff);
  const writePath = `/api/customer/blog/${post.draft.slug}/comments`;
  const publicPath = `/api/public/blog/${post.draft.slug}`;
  const { client } = await customer(app, 'Asha');
  assert.match(expect(await app.client.post(writePath, { text: 'A question' }), 401).error.message, /log in/i);
  expect(await client.post(writePath, { text: 'A question' }), 404);
  expect(await staff.post(`${admin}/posts/${post.id}/publish`), 200);
  expect(await client.post(writePath, { text: ' ' }), 400);
  const { comment, message } = expect(await client.post(writePath, { text: ' A question ', status: 'approved' }), 201);
  assert.equal(comment.status, 'pending');
  assert.equal(comment.text, 'A question');
  assert.match(message, /awaiting approval/i);
  assert.deepEqual(expect(await app.client.get(publicPath), 200).post.comments, []);
  assert.deepEqual(expect(await client.get(writePath), 200).comments.map(({ id }) => id), [comment.id]);
});

test('Blog editors moderate Comments and replies, and Customers can delete only their own Comments', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const post = await createPost(superAdmin);
  const slug = post.draft.slug;
  const writePath = `/api/customer/blog/${slug}/comments`;
  const publicPath = `/api/public/blog/${slug}`;
  expect(await superAdmin.post(`${admin}/posts/${post.id}/publish`), 200);
  const { client: asha } = await customer(app, 'Asha');
  const { client: maya } = await customer(app, 'Maya');
  const { comment } = expect(await asha.post(writePath, { text: 'How is the gas stored?' }), 201);
  const item = `${moderation}/${comment.id}`;
  const ownItem = `/api/customer/blog/comments/${comment.id}`;
  const set = (status) => staff.put(`${item}/status`, { status });
  const listed = async (status) => expect(await staff.get(`${moderation}?status=${status}`), 200).comments;
  const publicly = async () => expect(await app.client.get(publicPath), 200).post.comments;

  expect(await app.client.get(moderation), 401);
  expect(await staff.get(moderation), 403);
  expect(await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { blog: 'view' } }), 200);
  expect(await staff.get(moderation), 403);
  expect(await set('approved'), 403);
  expect(await staff.post(`${item}/replies`, { text: 'Denied.' }), 403);
  expect(await staff.delete(item), 403);
  expect(await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { blog: 'edit' } }), 200);
  assert.equal((await listed('pending'))[0].post.title, 'Understanding Biogas');
  expect(await set('pending'), 400);
  const { reply } = expect(await staff.post(`${item}/replies`, { text: 'In a sealed tank.' }), 201);
  assert.deepEqual(await publicly(), []);
  expect(await set('approved'), 200);
  assert.deepEqual(await listed('pending'), []);
  assert.equal((await listed('approved'))[0].id, comment.id);
  assert.deepEqual(await publicly(), [{
    id: comment.id, text: comment.text, author: 'Asha', createdAt: comment.createdAt,
    replies: [{ id: reply.id, text: 'In a sealed tank.', author: 'Shobhit Green Energy', createdAt: reply.createdAt }],
  }]);
  expect(await staff.post(`${item}/replies`, { text: 'A second reply.' }), 201);
  assert.equal((await publicly())[0].replies[1].text, 'A second reply.');
  expect(await set('rejected'), 200);
  assert.equal((await listed('rejected'))[0].id, comment.id);
  assert.deepEqual(await publicly(), []);
  expect(await set('approved'), 200);
  assert.deepEqual(expect(await maya.get(writePath), 200).comments, []);
  expect(await maya.delete(ownItem), 404);
  expect(await asha.delete(ownItem), 204);
  assert.deepEqual(await publicly(), []);
  expect(await staff.post(`${item}/replies`, { text: 'Gone.' }), 404);

  const { comment: second } = expect(await maya.post(writePath, { text: 'Another question.' }), 201);
  expect(await staff.put(`${moderation}/${second.id}/status`, { status: 'approved' }), 200);
  expect(await staff.delete(`${moderation}/${second.id}`), 204);
  assert.deepEqual(await publicly(), []);
});

test('Deactivated Customers and their replies disappear from published discussion', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const post = await createPost(staff);
  const slug = post.draft.slug;
  const writePath = `/api/customer/blog/${slug}/comments`;
  const publicPath = `/api/public/blog/${slug}`;
  const { client, profile } = await customer(app, 'Asha');
  expect(await staff.post(`${admin}/posts/${post.id}/publish`), 200);
  const { comment } = expect(await client.post(writePath, { text: 'My comment.' }), 201);
  expect(await staff.post(`${moderation}/${comment.id}/replies`, { text: 'Our reply.' }), 201);
  expect(await staff.put(`${moderation}/${comment.id}/status`, { status: 'approved' }), 200);
  assert.equal(expect(await app.client.get(publicPath), 200).post.comments.length, 1);
  expect(await staff.post(`/api/admin/customers/${profile.id}/deactivate`), 200);
  assert.deepEqual(expect(await app.client.get(publicPath), 200).post.comments, []);
  expect(await client.post(writePath, { text: 'Another comment' }), 401);
  expect(await staff.post(`/api/admin/customers/${profile.id}/reactivate`), 200);
  assert.equal(expect(await app.client.get(publicPath), 200).post.comments[0].replies.length, 1);
  expect(await staff.post(`${admin}/posts/${post.id}/unpublish`), 200);
  expect(await app.client.get(publicPath), 404);
});
