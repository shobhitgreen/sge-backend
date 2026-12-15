import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { invoiceAmounts } from '../src/server/orders/invoice.js';
import { startApp } from './harness.js';

const customerRoot = '/api/customer';
const credentials = { name: 'Asha Singh', email: 'asha@example.com', phone: '9876543210', password: 'Customer123' };
const address = { recipientName: 'आशा सिंह', line1: 'Station Road', city: 'Meerut', state: 'Uttar Pradesh', pinCode: '250001' };
const productInfo = { name: 'Organic fertilizer', description: 'Fertilizer for farms.', kind: 'orderable' };

function checked(response, status) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  return response.body;
}

async function signIn(client, email = credentials.email) {
  checked(await client.post(`${customerRoot}/auth/signup`, { ...credentials, email }), 201);
  checked(await client.post(`${customerRoot}/auth/login`, { ...credentials, email }), 200);
}

/** @param {import('./harness.js').Client} client @param {string} path */
const download = (client, path) => fetch(`${client.baseUrl}${path}`, {
  headers: { cookie: [...client.cookies].map(([key, value]) => `${key}=${value}`).join('; ') },
});

test('draft GST is backed out of the inclusive line total and respects 0% and custom rates', () => {
  assert.deepEqual(invoiceAmounts({ lineTotalPaise: 11800 }), { taxablePaise: 10000, gstPaise: 1800, gstRateBps: 1800 });
  assert.deepEqual(invoiceAmounts({ lineTotalPaise: 10500, gstRateBps: 500 }), { taxablePaise: 10000, gstPaise: 500, gstRateBps: 500 });
  assert.deepEqual(invoiceAmounts({ lineTotalPaise: 11800, gstRateBps: 0 }), { taxablePaise: 11800, gstPaise: 0, gstRateBps: 0 });
  const gross = 998999999999;
  const { taxablePaise, gstPaise } = invoiceAmounts({ lineTotalPaise: gross, gstRateBps: 1250 });
  assert.equal(taxablePaise + gstPaise, gross);
});

test('both downloads enforce access and use the GST and HSN captured at Checkout', async () => {
  const app = await startApp();
  const { superAdmin, staff, id } = await app.withStaffMember();
  const packSizes = [
    { label: '25 kg', pricePaise: 11800 },
    { label: '50 kg', pricePaise: 10500, gstRateBps: 500, hsnCode: '3101' },
  ];
  const { product } = checked(await superAdmin.post('/api/admin/products', { ...productInfo, packSizes }), 201);
  const productPath = `/api/admin/products/${product.id}`;
  // Older Product editors may omit tax fields when they save the Pack size.
  const edited = checked(await superAdmin.put(productPath, {
    ...productInfo, packSizes: product.draft.packSizes.map(({ id: packId, label, pricePaise }) => ({ id: packId, label, pricePaise })),
  }), 200);
  assert.equal(edited.product.draft.packSizes[1].gstRateBps, 500);
  assert.equal(edited.product.draft.packSizes[1].hsnCode, '3101');
  assert.equal((await superAdmin.put(productPath, { ...productInfo, packSizes: [{ ...packSizes[0], gstRateBps: -1 }] })).status, 400);
  checked(await superAdmin.post(`${productPath}/publish`), 200);
  const other = app.newClient();
  await signIn(app.client);
  for (const pack of product.draft.packSizes) {
    checked(await app.client.post(`${customerRoot}/cart/items`, { productId: product.id, packSizeId: pack.id, quantity: 1 }), 200);
  }
  const { cartVersion } = checked(await app.client.get(`${customerRoot}/checkout`), 200);
  const { order } = checked(await app.client.post(`${customerRoot}/checkout`, { requestId: randomUUID(), cartVersion, address }), 201);
  const configured = order.lines.find(({ packSizeLabel }) => packSizeLabel === '50 kg');
  assert.equal(configured.gstRateBps, 500);
  assert.equal(configured.hsnCode, '3101');
  assert.equal(order.totalPaise, 22300);
  await signIn(other, 'other@example.com');

  checked(await superAdmin.put(productPath, {
    ...productInfo, packSizes: product.draft.packSizes.map((pack) => ({ ...pack, gstRateBps: 2800, hsnCode: null })),
  }), 200);
  checked(await superAdmin.post(`${productPath}/publish`), 200);
  const customerPath = `${customerRoot}/orders/${order.orderNumber}`;
  const staffPath = `/api/admin/orders/${order.orderNumber}/invoice`;
  assert.deepEqual(checked(await app.client.get(customerPath), 200).order.lines, order.lines);

  assert.equal((await download(app.newClient(), `${customerPath}/invoice`)).status, 401);
  assert.equal((await download(other, `${customerPath}/invoice`)).status, 404);
  assert.equal((await download(staff, staffPath)).status, 403);
  checked(await superAdmin.put(`/api/admin/staff/${id}/permissions`, { permissions: { orders: 'view' } }), 200);
  for (const response of [await download(app.client, `${customerPath}/invoice`), await download(staff, staffPath)]) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('content-disposition'), /attachment;.*draft-invoice-SGE-/);
    assert.ok(Buffer.from(await response.arrayBuffer()).subarray(0, 5).equals(Buffer.from('%PDF-')));
  }
});
