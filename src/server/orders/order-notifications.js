const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const formatPaise = (/** @type {number} */ amount) => money.format(amount / 100);
const escapeHtml = (/** @type {string} */ value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** @typedef {{ name: string, email: string, phone: string }} Customer */
/** @typedef {Awaited<ReturnType<ReturnType<typeof import('./customer-orders.js').createCustomerOrders>['place']>>['order']} Order */
/** @typedef {{ phoneId: string, token: string, template: string, version: string, language: string }} WhatsAppConfig */

/** @param {WhatsAppConfig} config @param {Order} order */
export async function sendOwnerWhatsApp(config, order) {
  const response = await fetch('https://graph.facebook.com/' + config.version + '/' + config.phoneId + '/messages', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: '14087753784',
      type: 'template',
      template: {
        name: config.template,
        language: { code: config.language },
        components: [{ type: 'body', parameters: [order.orderNumber, formatPaise(order.totalPaise)].map(text => ({ type: 'text', text })) }],
      },
    }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('WhatsApp API returned HTTP ' + response.status);
  }
  await response.body?.cancel();
}

/** @param {Order} order @param {Customer} customer */
function orderDetails(order, customer) {
  const address = /** @type {ReturnType<typeof import('../customers/customer-input.js').deliveryAddress>} */ (order.deliveryAddress);
  const lines = /** @type {Array<{ productName: string, packSizeLabel: string, quantity: number, unitPricePaise: number, lineTotalPaise: number }>} */ (order.lines);
  return [
    'Order number: ' + order.orderNumber,
    'Placed: ' + date.format(order.placedAt) + ' IST',
    'Payment: Cash on delivery',
    '',
    ...lines.map(line => line.productName + ' · ' + line.packSizeLabel + ' · ' + line.quantity + ' × ' + formatPaise(line.unitPricePaise) + ' = ' + formatPaise(line.lineTotalPaise)),
    'Total: ' + formatPaise(order.totalPaise) + ' (inclusive of GST)',
    '',
    'Delivery address',
    ...[address.recipientName, address.line1, address.line2, address.city + ', ' + address.state + ' ' + address.pinCode].filter(Boolean),
    'Contact phone: ' + customer.phone,
  ];
}

/** @param {string[]} to @param {string} subject @param {string[]} lines */
function email(to, subject, lines) {
  const text = [...lines, '', 'Shobhit Green Energy'].join('\n');
  return { to, subject, text, html: '<div style="font-family:Arial,sans-serif;color:#112e24;line-height:1.6">' + escapeHtml(text).replaceAll('\n', '<br>') + '</div>' };
}

/**
 * @param {{ mailer: import('../email/mailer.js').Mailer, appOrigin: string, whatsapp?: WhatsAppConfig | null }} options
 */
export function createOrderNotifier({ mailer, appOrigin, whatsapp }) {
  /** @param {Order} order @param {Customer} customer */
  return async (order, customer) => {
    const details = orderDetails(order, customer);
    /** @type {Array<[string, () => Promise<void>]>} */
    const deliveries = [];
    if (mailer.enabled) {
      deliveries.push(['customer email', () => mailer.send(email([customer.email], 'Your Shobhit Green Energy order ' + order.orderNumber, [
        'Hello ' + customer.name + ',', '', 'We received your order. Here are your order details.', '', ...details,
      ]))]);
      if (mailer.staffTo.length) deliveries.push(['owner email', () => mailer.send({
        ...email(mailer.staffTo, 'New Shobhit Green Energy order ' + order.orderNumber, [
          'A customer placed an order.', '', 'Customer: ' + customer.name + ' (' + customer.email + ')', ...details,
          '', 'Open in the Super panel: ' + appOrigin + '/admin/orders/' + encodeURIComponent(order.orderNumber),
        ]),
        replyTo: customer.email,
      })]);
    }
    if (whatsapp) deliveries.push(['owner WhatsApp', () => sendOwnerWhatsApp(whatsapp, order)]);
    await Promise.all(deliveries.map(async ([channel, send]) => {
      try {
        await send();
      } catch (error) {
        const status = channel === 'owner WhatsApp' && error instanceof Error && /^WhatsApp API returned HTTP \d+$/.test(error.message) ? ' (' + error.message + ')' : '';
        console.error('Order ' + order.orderNumber + ' notification failed: ' + channel + status);
      }
    }));
  };
}
