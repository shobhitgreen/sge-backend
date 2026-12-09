import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { startApp } from './harness.js';

const blog = '/api/admin/blog';
const publicBlog = '/api/public/blog';
const draft = { title: 'Understanding Biogas', excerpt: 'An introduction.', publishDate: '2026-11-01', tags: ['Energy'], body: [{ type: 'paragraph', text: 'An article.' }] };

function expect(response, status) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
}

test('Blog Post slugs, author, public dates, category filters, and Draft snapshots', async () => {
  const app = await startApp();
  const staff = await app.signedInSuperAdmin();
  const { category } = expect(await staff.post(`${blog}/categories`, { name: 'Biogas' }), 201);
  const { category: other } = expect(await staff.post(`${blog}/categories`, { name: 'Industry' }), 201);
  const input = { ...draft, categoryId: category.id, author: 'Ignore me' };
  const { post } = expect(await staff.post(`${blog}/posts`, input), 201);
  assert.equal(post.draft.slug, 'understanding-biogas');
  assert.equal(post.draft.author, 'Super Admin');
  expect(await app.client.get(`${publicBlog}/${post.draft.slug}`), 404);
  expect(await staff.post(`${blog}/posts`, { ...input, slug: post.draft.slug }), 400);
  const { post: newer } = expect(await staff.post(`${blog}/posts`, { ...input, categoryId: other.id, publishDate: '2026-11-20' }), 201);
  assert.equal(newer.draft.slug, 'understanding-biogas-2');
  for (const item of [post, newer]) expect(await staff.post(`${blog}/posts/${item.id}/publish`), 200);
  assert.deepEqual(expect(await app.client.get(publicBlog), 200).posts.map((item) => item.slug), [newer.draft.slug, post.draft.slug]);
  assert.deepEqual(expect(await app.client.get(`${publicBlog}?category=biogas`), 200).posts.map((item) => item.slug), [post.draft.slug]);
  expect(await staff.put(`${blog}/posts/${post.id}`, { ...input, slug: 'revised', title: 'Revised' }), 200);
  expect(await staff.post(`${blog}/posts`, { ...input, slug: post.draft.slug }), 400);
  assert.equal(expect(await app.client.get(`${publicBlog}/${post.draft.slug}`), 200).post.title, draft.title);
  expect(await app.client.get(`${publicBlog}/revised`), 404);
  expect(await staff.delete(`${blog}/categories/${category.id}`), 409);
  expect(await staff.put(`${blog}/categories/${category.id}`, { name: 'Biogas basics' }), 200);
  assert.equal(expect(await app.client.get(`${publicBlog}/${post.draft.slug}`), 200).post.category.slug, 'biogas');
  expect(await staff.post(`${blog}/posts/${post.id}/unpublish`), 200);
  expect(await app.client.get(`${publicBlog}/${post.draft.slug}`), 404);
});

test('Blog Permissions protect Drafts and edits, and published blocks resolve their inline images', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const { category } = expect(await superAdmin.post(`${blog}/categories`, { name: 'Biogas' }), 201);
  const data = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'green' } }).png().toBuffer();
  const { image } = expect(await superAdmin.uploadImage({ data, alt: 'View of the plant' }), 201);
  const grant = (level) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { blog: level } });
  expect(await app.client.get(`${blog}/posts`), 401);
  expect(await staff.get(`${blog}/posts`), 403);
  expect(await grant('view'), 200);
  expect(await staff.get(`${blog}/posts`), 200);
  expect(await staff.post(`${blog}/categories`, { name: 'Denied' }), 403);
  expect(await grant('edit'), 200);
  const input = { ...draft, categoryId: category.id, coverImageId: image.id };
  expect(await staff.post(`${blog}/posts`, { ...input, body: [{ type: 'links', links: [{ label: 'Bad link', href: 'javascript:alert(1)' }] }] }), 400);
  const { post } = expect(await staff.post(`${blog}/posts`, { ...input, body: [
    { type: 'heading', text: 'The plant' }, { type: 'list', ordered: true, items: ['First', 'Second'] },
    { type: 'quote', text: 'Example' }, { type: 'image', imageId: image.id, caption: 'Construction' },
  ] }), 201);
  assert.equal(post.draft.author, 'Priya Shah');
  expect(await staff.post(`${blog}/posts/${post.id}/publish`), 200);
  const published = expect(await app.client.get(`${publicBlog}/${post.draft.slug}`), 200).post;
  assert.equal(published.coverImage.id, image.id);
  assert.equal(published.body[3].image.id, image.id);
  assert.equal(published.body[3].caption, 'Construction');
  assert.equal(published.body[1].ordered, true);
});

test('the import keeps all eight existing article slugs and their structured figures and tables', async () => {
  const app = await startApp();
  const first = await app.importContent();
  assert.equal(first.code, 0, first.output);
  const listed = expect(await app.client.get(publicBlog), 200).posts;
  assert.deepEqual(listed.map(({ slug }) => slug).sort(), [
    'cbg-lpg-cng', 'digestate-and-organic-fertilizer', 'ev-and-cbg', 'how-anaerobic-digestion-works',
    'organic-wastes-across-indian-states', 'satat-and-the-cbg-market', 'slurry-myth-and-fact', 'what-is-cbg',
  ]);
  const comparison = expect(await app.client.get(`${publicBlog}/ev-and-cbg`), 200).post;
  assert.ok(comparison.body.some((block) => block.type === 'table' && block.rows.length === 5));
  assert.ok(comparison.body.some((block) => block.type === 'image' && block.image));
  const second = await app.importContent();
  assert.equal(second.code, 0, second.output);
  assert.deepEqual(expect(await app.client.get(publicBlog), 200).posts.map(({ id }) => id), listed.map(({ id }) => id));
});
