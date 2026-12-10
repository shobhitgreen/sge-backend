import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './harness.js';

const submission = '/api/public/enquiries';
const inbox = '/api/admin/enquiries';
const contact = { name: 'Asha Sharma', email: 'asha@example.com', message: 'Is digestate available?' };

function expect(response, status) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
}

test('visitors receive confirmation and field errors when submitting Enquiries', async () => {
  const app = await startApp();
  const invalid = expect(await app.client.post(submission, { name: ' ', email: 'bad-email', message: 'a\u0000b' }), 400);
  assert.deepEqual(Object.keys(invalid.error.fields).sort(), ['email', 'message', 'name']);
  expect(await app.client.post(submission, contact, { origin: 'https://another.test' }), 403);
  const confirmation = expect(await app.client.post(submission, { ...contact, email: ' ASHA@example.com ' }), 201);
  assert.match(confirmation.message, /enquiry.*received/i);
  assert.deepEqual(Object.keys(confirmation), ['message']);
  expect(await app.client.get(submission), 404);
});

test('Enquiries staff see newest first, open unread Enquiries and manage handling and private notes with edit permission', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const grant = (level) => superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { enquiries: level } });
  expect(await app.client.post(submission, contact), 201);
  expect(await app.client.post(submission, { ...contact, name: '  Maya Singh  ', email: ' MAYA@example.com ', message: '  Please call back.  ' }), 201);
  expect(await app.client.get(inbox), 401);
  expect(await staff.get(inbox), 403);
  expect(await grant('view'), 200);
  expect(await staff.get(`${inbox}?page=0`), 400);
  const { enquiries } = expect(await staff.get(inbox), 200);
  assert.deepEqual(enquiries.map(({ name, readAt, handledAt }) => ({ name, readAt, handledAt })), [
    { name: 'Maya Singh', readAt: null, handledAt: null }, { name: 'Asha Sharma', readAt: null, handledAt: null },
  ]);
  const detail = `${inbox}/${enquiries[0].id}`;
  expect(await app.client.post(`${detail}/read`), 401);
  expect(await staff.post(`${detail}/read`, undefined, { origin: 'https://another.test' }), 403);
  const opened = expect(await staff.post(`${detail}/read`), 200).enquiry;
  assert.equal(opened.message, 'Please call back.');
  assert.equal(opened.email, 'maya@example.com');
  assert.ok(opened.readAt);
  assert.equal(expect(await staff.post(`${detail}/read`), 200).enquiry.readAt, opened.readAt);
  assert.equal(expect(await staff.get(inbox), 200).enquiries[1].readAt, null);
  expect(await staff.post(`${detail}/handle`), 403);
  expect(await staff.post(`${detail}/notes`, { text: 'Denied.' }), 403);
  expect(await grant('edit'), 200);
  expect(await staff.post(`${detail}/notes`, { text: ' ' }), 400);
  const { note } = expect(await staff.post(`${detail}/notes`, { text: '  Called Maya.  ', staffName: 'Ignore me' }), 201);
  assert.equal(note.staffName, 'Priya Shah');
  assert.equal(note.text, 'Called Maya.');
  const handled = expect(await staff.post(`${detail}/handle`), 200).enquiry;
  assert.ok(handled.handledAt);
  assert.equal(handled.readAt, opened.readAt);
  assert.equal(handled.message, opened.message);
  assert.equal(expect(await staff.post(`${detail}/handle`), 200).enquiry.handledAt, handled.handledAt);
  expect(await grant('view'), 200);
  const reopened = expect(await staff.post(`${detail}/read`), 200);
  assert.equal(reopened.enquiry.handledAt, handled.handledAt);
  assert.deepEqual(reopened.notes, [note]);
  expect(await app.client.get(`${submission}/${enquiries[0].id}`), 404);
  expect(await staff.post(`${inbox}/invalid/read`), 404);
});
