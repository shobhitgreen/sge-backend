import nodemailer from 'nodemailer';

/**
 * @typedef {{ to: string[], replyTo?: string, subject: string, text: string, html: string }} Email
 * @typedef {{ enabled: boolean, staffTo: string[], send: (email: Email) => Promise<void> }} Mailer
 */

/**
 * Sends email through the configured SMTP server, or does nothing when email is not configured.
 * @param {import('../config.js').EmailConfig | null | undefined} config
 * @returns {Mailer}
 */
export function createMailer(config) {
  if (!config) return { enabled: false, staffTo: [], send: async () => {} };
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: config.port !== 465,
    auth: { user: config.user, pass: config.password },
  });
  return {
    enabled: true,
    staffTo: config.staffTo,
    async send(email) {
      await transport.sendMail({ from: config.from, ...email });
    },
  };
}
