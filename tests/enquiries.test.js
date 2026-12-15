import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/server/config.js';
import { createMailer } from '../src/server/email/mailer.js';
import { fakeMailer, startApp } from './harness.js';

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

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

test('a new Enquiry emails staff, and replying goes to the visitor', async () => {
  const mailer = fakeMailer();
  const app = await startApp({ mailer });

  expect(await app.client.post(submission, { name: '<b>Asha</b>\r\nBcc: x@evil.test', email: ' ASHA@example.com ', message: 'Price for <script>1</script>?' }), 201);
  await settle();

  assert.equal(mailer.sent.length, 1);
  const [alert] = mailer.sent;
  assert.deepEqual(alert.to, ['sales@example.com', 'owner@example.com']);
  assert.equal(alert.replyTo, 'asha@example.com');
  assert.equal(alert.subject, 'New enquiry from <b>Asha</b> Bcc: x@evil.test');
  assert.ok(!alert.subject.includes('\n'));
  assert.match(alert.text, /Price for <script>1<\/script>\?/);
  assert.ok(alert.html.includes('&lt;script&gt;1&lt;/script&gt;'));
  assert.ok(!alert.html.includes('<script>'));
  assert.ok(!alert.html.includes('<b>Asha'));
});

test('an invalid Enquiry sends no email', async () => {
  const mailer = fakeMailer();
  const app = await startApp({ mailer });

  expect(await app.client.post(submission, { name: ' ', email: 'bad', message: '' }), 400);
  await settle();

  assert.equal(mailer.sent.length, 0);
});

test('an Enquiry is still saved and confirmed when the email cannot be sent', async () => {
  const app = await startApp({ mailer: fakeMailer({ failing: true }) });
  const { superAdmin } = await app.withStaffMember();
  const logged = [];
  const original = console.error;
  console.error = (message) => logged.push(String(message));
  try {
    expect(await app.client.post(submission, contact), 201);
    await settle();
  } finally {
    console.error = original;
  }

  assert.equal(expect(await superAdmin.get(inbox), 200).enquiries.length, 1);
  assert.equal(logged.length, 1);
  assert.match(logged[0], /not sent: SMTP is unavailable/);
});

test('email is off unless configured, and a partial email configuration is refused', () => {
  const base = { DATABASE_URL: 'postgresql://localhost/x', APP_ORIGIN: 'http://127.0.0.1:3200' };
  assert.equal(loadConfig(base).email, null);
  assert.equal(createMailer(loadConfig(base).email).enabled, false);

  assert.throws(() => loadConfig({ ...base, SMTP_HOST: 'smtp-relay.brevo.com' }), /SMTP_USER is required[\s\S]*MAIL_STAFF_TO is required/);
  assert.throws(() => loadConfig({ ...base, SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p', MAIL_FROM: 'a@b.co', MAIL_STAFF_TO: 'nope' }), /invalid address: nope/);

  const { email } = loadConfig({
    ...base, SMTP_HOST: 'smtp-relay.brevo.com', SMTP_USER: 'u', SMTP_PASS: 'p',
    MAIL_FROM: 'Shobhit Green Energy <no-reply@example.com>', MAIL_STAFF_TO: 'a@example.com, b@example.com',
  });
  assert.deepEqual(email, {
    host: 'smtp-relay.brevo.com', port: 587, user: 'u', password: 'p',
    from: 'Shobhit Green Energy <no-reply@example.com>', staffTo: ['a@example.com', 'b@example.com'],
  });
});

test('the staff alert lists the form details separately and links to the Enquiry in the admin panel', async () => {
  const mailer = fakeMailer();
  const app = await startApp({ mailer });

  const message = 'What is this about?: Other question\nPhone: 90986 54321\n\nTesting\nSecond line';
  expect(await app.client.post(submission, { name: 'Sabir', email: 'sabir@example.com', message }), 201);
  await settle();

  const [alert] = mailer.sent;
  assert.match(alert.text, /What is this about\?:\s+Other question/);
  assert.match(alert.text, /Phone:\s+90986 54321/);
  assert.match(alert.text, /MESSAGE\n-------\nTesting\nSecond line/);
  assert.ok(alert.html.includes('href="tel:9098654321"'));
  assert.ok(alert.html.includes('Reply to Sabir'));
  const { enquiries } = expect(await (await app.withStaffMember()).superAdmin.get(inbox), 200);
  assert.ok(alert.html.includes(`/admin/enquiries/${enquiries[0].id}`));
  assert.ok(alert.text.includes(`/admin/enquiries/${enquiries[0].id}`));
});
