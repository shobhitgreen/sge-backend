import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';

const font = readFileSync(new URL('./fonts/NotoSansDevanagari.ttf', import.meta.url));
const draftGstRateBps = 1800;
const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const margin = 36;
const width = 523;
const bottom = 775;
const ink = '#17352e';
const muted = '#50655e';
const border = '#c9d7d1';
const columnWidths = [170, 30, 80, 81, 73, 89];
const headings = ['Product / Pack size', 'Qty', 'Unit price\nincl. GST', 'Taxable\nvalue', 'GST amount\n(rate)', 'Line total\nincl. GST'];

/** @typedef {{ productName: string, packSizeLabel: string, quantity: number, unitPricePaise: number, lineTotalPaise: number, gstRateBps?: number, hsnCode?: string }} InvoiceLine */
/** @typedef {{ orderNumber: string, placedAt: Date, status: string, lines: unknown, deliveryAddress: unknown, totalPaise: number }} InvoiceOrder */

/** @param {number} paise */
const amount = (paise) => money.format(paise / 100);
/** @param {string} value */
const textLine = (value) => value.replace(/[\u0000-\u001f\u007f\uD800-\uDFFF]/gu, ' ');

/** @param {Pick<InvoiceLine, 'lineTotalPaise' | 'gstRateBps'>} line */
export function invoiceAmounts({ lineTotalPaise, gstRateBps = draftGstRateBps }) {
  const divisor = 10000n + BigInt(gstRateBps);
  const taxablePaise = Number((BigInt(lineTotalPaise) * 10000n + divisor / 2n) / divisor);
  return { taxablePaise, gstPaise: lineTotalPaise - taxablePaise, gstRateBps };
}

/** @param {InvoiceOrder} order @returns {Promise<Buffer>} */
export function renderDraftInvoice(order) {
  const lines = /** @type {InvoiceLine[]} */ (order.lines);
  const address = /** @type {ReturnType<typeof import('../customers/customer-input.js').deliveryAddress>} */ (order.deliveryAddress);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin, bufferPages: true, info: { Title: `Draft invoice - ${order.orderNumber}` } });
    const chunks = [];
    doc.on('data', (data) => chunks.push(data));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.font(font);

    /** @param {string} text @param {number} x @param {number} y @param {number} space @param {number} size @param {'left' | 'right'} [align] */
    const write = (text, x, y, space, size, align = 'left') =>
      doc.fillColor(ink).fontSize(size).text(text, x, y, { width: space, align });

    /** @param {number} y */
    const rule = (y) => doc.moveTo(margin, y).lineTo(margin + width, y).lineWidth(0.6).strokeColor(border).stroke();

    /** @param {string[]} cells @param {number} y */
    function tableRow(cells, y) {
      let x = margin;
      for (const [index, cell] of cells.entries()) {
        const cellWidth = columnWidths[index];
        write(cell, x + 6, y, cellWidth - 12, 8.5, index ? 'right' : 'left');
        x += cellWidth;
      }
    }

    /** @param {number} y */
    function tableHead(y) {
      doc.rect(margin, y, width, 32).fill('#e6efeb');
      tableRow(headings, y + 5);
      return y + 32;
    }

    write('Shobhit Green Energy', margin, 40, width, 13);
    write('Draft invoice', margin, 62, width, 29);
    write(`Order ${order.orderNumber}  |  ${date.format(order.placedAt)}  |  ${order.status[0].toUpperCase() + order.status.slice(1)}`, margin, 104, width, 10);
    write('Cash on delivery  |  Amounts in INR', margin, 122, width, 10);
    rule(145);

    const addressText = [address.recipientName, address.line1, address.line2, `${address.city}, ${address.state} ${address.pinCode}`]
      .filter(Boolean).map(textLine).join('\n');
    const blockWidth = 245;
    write('SUPPLIER', margin, 162, blockWidth, 9);
    write('Shobhit Green Energy\nRegistered address and GSTIN pending', margin, 181, blockWidth, 10);
    write('DELIVERY TO', 306, 162, blockWidth, 9);
    write(addressText, 306, 181, blockWidth, 10);
    let y = tableHead(Math.max(235, 194 + doc.heightOfString(addressText, { width: blockWidth })));
    let taxable = 0;
    let gst = 0;

    function nextPage() {
      doc.addPage();
      write(`Draft invoice  |  ${order.orderNumber}`, margin, 46, width, 15);
      return tableHead(76);
    }

    for (const line of lines) {
      const { taxablePaise, gstPaise, gstRateBps } = invoiceAmounts(line);
      taxable += taxablePaise;
      gst += gstPaise;
      const description = `${textLine(line.productName)}\n${textLine(line.packSizeLabel)}\nHSN ${line.hsnCode ?? 'pending'}`;
      doc.fontSize(8.5);
      const height = Math.max(41, Math.ceil(doc.heightOfString(description, { width: columnWidths[0] - 12 })) + 14);
      if (y + height > bottom) y = nextPage();
      tableRow([description, String(line.quantity), amount(line.unitPricePaise), amount(taxablePaise),
        `${amount(gstPaise)}\n(${gstRateBps / 100}%)`, amount(line.lineTotalPaise)], y + 6);
      y += height;
      rule(y);
    }

    if (y + 112 > bottom) {
      doc.addPage();
      write(`Draft invoice  |  ${order.orderNumber}`, margin, 46, width, 15);
      y = 76;
    }
    const totals = [
      ['Taxable subtotal', taxable],
      ['Total GST', gst],
      ['Order total including GST', order.totalPaise],
    ];
    for (const [index, [label, value]] of totals.entries()) {
      const top = y + 14 + index * 24;
      if (index === 2) doc.rect(295, top - 4, 264, 24).fill('#e6efeb');
      write(String(label), 304, top, 151, 10);
      write(amount(Number(value)), 455, top, 96, 11, 'right');
    }
    const pages = doc.bufferedPageRange();
    for (let page = pages.start; page < pages.start + pages.count; page++) {
      doc.switchToPage(page);
      rule(786);
      const pageLabel = `${page + 1} / ${pages.count}`;
      doc.fillColor(muted).fontSize(8);
      doc.text('DRAFT ONLY. Seller details and GST component split pending.', margin, 791, { lineBreak: false });
      doc.text(pageLabel, margin + width - doc.widthOfString(pageLabel), 791, { lineBreak: false });
    }
    doc.end();
  });
}

/** @param {import('express').Response} response @param {InvoiceOrder} order */
export async function sendDraftInvoice(response, order) {
  const pdf = await renderDraftInvoice(order);
  response.set('cache-control', 'no-store');
  response.attachment(`draft-invoice-${order.orderNumber}.pdf`).send(pdf);
}
