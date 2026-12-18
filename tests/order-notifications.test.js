import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendOwnerWhatsApp } from '../src/server/orders/order-notifications.js';

test('the WhatsApp alert sends only the order number and total to Shailee', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 200 }));
  await sendOwnerWhatsApp({ phoneId: '1234', token: 'test-token', template: 'sge_new_order_owner', version: 'v27.0', language: 'en_US' }, /** @type {any} */ ({
    orderNumber: 'SGE-42', totalPaise: 125000,
  }));
  const [[url, request]] = fetch.mock.calls.map(call => call.arguments);
  assert.equal(url, 'https://graph.facebook.com/v27.0/1234/messages');
  const message = JSON.parse(/** @type {string} */ (request.body));
  assert.equal(message.to, '14087753784');
  assert.equal(message.template.name, 'sge_new_order_owner');
  assert.deepEqual(message.template.components, [{ type: 'body', parameters: [{ type: 'text', text: 'SGE-42' }, { type: 'text', text: '₹1,250.00' }] }]);
});
