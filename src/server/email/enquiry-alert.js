/** @param {string} value */
const escapeHtml = (value) => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

/** Header text stays on one line and short, whatever the visitor typed. @param {string} value */
const oneLine = (value) => value.replace(/\s+/g, ' ').trim().slice(0, 80);

const detailLine = /^([^:\n]{1,40}):\s+(.+)$/;

/**
 * The website forms put "Label: value" lines first, then a blank line, then the visitor's own words.
 * Lines before the blank line that are not labelled stay with the message.
 * @param {string} message
 */
export function splitEnquiryMessage(message) {
  const lines = message.split(/\r?\n/);
  const blank = lines.findIndex((line) => !line.trim());
  const head = blank === -1 ? lines : lines.slice(0, blank);
  const details = [];
  const intro = [];
  for (const line of head) {
    const match = detailLine.exec(line.trim());
    if (match) details.push({ label: match[1].trim(), value: match[2].trim() });
    else intro.push(line);
  }
  const rest = blank === -1 ? [] : lines.slice(blank + 1);
  const body = [...intro, ...(intro.length && rest.length ? [''] : []), ...rest].join('\n').trim();
  return { details, body };
}

const colors = { forest: '#112e24', green: '#1f6b45', text: '#22292b', muted: '#5b6669', line: '#dbe2de', paper: '#f3f5f4', amber: '#e2a445' };

/** @param {string} label @param {string} value */
function linkedValue(label, value) {
  const safe = escapeHtml(value);
  const phone = value.replace(/[^\d+]/g, '');
  if (/phone|mobile/i.test(label) && phone.length >= 6) {
    return `<a href="tel:${escapeHtml(phone)}" style="color:${colors.green};text-decoration:underline">${safe}</a>`;
  }
  return safe;
}

/** @param {string} label @param {string} valueHtml */
const row = (label, valueHtml) => `<tr>
<td style="padding:8px 16px 8px 0;color:${colors.muted};font-size:14px;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td>
<td style="padding:8px 0;color:${colors.text};font-size:14px;vertical-align:top;word-break:break-word">${valueHtml}</td>
</tr>`;

/** @param {string} href @param {string} label @param {boolean} primary */
const button = (href, label, primary) => `<a href="${escapeHtml(href)}" style="display:inline-block;padding:11px 18px;border-radius:8px;font-size:14px;font-weight:600;text-decoration:none;${primary
  ? `background:${colors.green};color:#ffffff;border:1px solid ${colors.green}`
  : `background:#ffffff;color:${colors.green};border:1px solid ${colors.line}`}">${escapeHtml(label)}</a>`;

/**
 * The email telling staff about a new Enquiry. Replying goes straight to the visitor.
 * @param {{ name: string, email: string, message: string, createdAt: Date }} enquiry
 * @param {string[]} staffTo
 * @param {string} [adminUrl] where staff open this Enquiry in the admin panel
 * @returns {import('./mailer.js').Email}
 */
export function enquiryAlert({ name, email, message, createdAt }, staffTo, adminUrl) {
  const received = `${createdAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST`;
  const { details, body } = splitEnquiryMessage(message);
  const shortName = oneLine(name);
  const firstName = shortName.length <= 24 ? shortName : shortName.split(' ')[0];
  const replyHref = `mailto:${email}?subject=${encodeURIComponent('Re: Your enquiry to Shobhit Green Energy')}`;

  const labelWidth = Math.max(8, ...details.map(({ label }) => label.length)) + 2;
  const pad = (label) => `${label}:`.padEnd(labelWidth + 1);
  const text = [
    `NEW ENQUIRY FROM ${oneLine(name).toUpperCase()}`,
    '',
    `${pad('Name')}${name}`,
    `${pad('Email')}${email}`,
    ...details.map(({ label, value }) => `${pad(label)}${value}`),
    `${pad('Received')}${received}`,
    '',
    'MESSAGE',
    '-------',
    body || '(No message text)',
    '',
    '-------',
    `Reply to this email to answer ${firstName} directly.`,
    ...(adminUrl ? [`Open in the admin panel: ${adminUrl}`] : []),
    '',
    'Shobhit Green Energy · Website enquiry alert',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>New enquiry from ${escapeHtml(oneLine(name))}</title></head>
<body style="margin:0;padding:0;background:${colors.paper};font-family:Arial,Helvetica,sans-serif;color:${colors.text}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(oneLine(body || details.map(({ value }) => value).join(' · ')))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${colors.paper}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${colors.line};border-radius:12px;overflow:hidden">
<tr><td style="background:${colors.forest};padding:18px 24px;border-bottom:3px solid ${colors.amber}">
<p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#cfe3d6">Shobhit Green Energy</p>
<p style="margin:4px 0 0;font-size:13px;color:#ffffff">Website enquiry</p>
</td></tr>
<tr><td style="padding:24px 24px 8px">
<h1 style="margin:0;font-size:20px;line-height:1.3;color:${colors.text}">New enquiry from ${escapeHtml(name)}</h1>
<p style="margin:6px 0 0;font-size:13px;color:${colors.muted}">${escapeHtml(received)}</p>
</td></tr>
<tr><td style="padding:8px 24px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${colors.line};border-bottom:1px solid ${colors.line}">
${row('Name', escapeHtml(name))}
${row('Email', `<a href="mailto:${escapeHtml(email)}" style="color:${colors.green};text-decoration:underline">${escapeHtml(email)}</a>`)}
${details.map(({ label, value }) => row(label, linkedValue(label, value))).join('\n')}
</table>
</td></tr>
<tr><td style="padding:20px 24px 4px">
<p style="margin:0 0 8px;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:${colors.muted}">Message</p>
<div style="background:${colors.paper};border-left:3px solid ${colors.green};border-radius:6px;padding:14px 16px;font-size:15px;line-height:1.6;white-space:pre-wrap;word-break:break-word">${body ? escapeHtml(body) : `<span style="color:${colors.muted}">(No message text)</span>`}</div>
</td></tr>
<tr><td style="padding:20px 24px 24px">
${button(replyHref, `Reply to ${firstName}`, true)}
${adminUrl ? `<span style="display:inline-block;width:8px"></span>${button(adminUrl, 'Open in admin', false)}` : ''}
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid ${colors.line};font-size:12px;line-height:1.5;color:${colors.muted}">
Replying to this email goes straight to ${escapeHtml(email)}. This enquiry is also saved in the admin Enquiries inbox.
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;

  return { to: staffTo, replyTo: email, subject: `New enquiry from ${oneLine(name)}`, text, html };
}
