import { asc, desc, eq, sql } from 'drizzle-orm';
import { cleanEmail, emailProblem } from '../auth/credentials.js';
import { isUuidString } from '../db/ids.js';
import { enquiries, enquiryNotes } from '../db/schema.js';
import { HttpError } from '../http/errors.js';
import { optionalText, textProblem } from '../validation.js';

/** @param {string} value */
const unsupportedCharacters = (value) => /[\u0000\uD800-\uDFFF]/u.test(value) ? 'Remove unsupported characters.' : null;
export const enquiryPageSize = 25;
const summaryFields = {
  id: enquiries.id, name: enquiries.name, email: enquiries.email,
  createdAt: enquiries.createdAt, readAt: enquiries.readAt, handledAt: enquiries.handledAt,
};
const noteFields = { id: enquiryNotes.id, staffName: enquiryNotes.staffName, text: enquiryNotes.text, createdAt: enquiryNotes.createdAt };
const notFound = () => new HttpError(404, 'not-found', 'There is no such Enquiry.');

/** @param {string} value @param {string} missing @param {number} maxLength */
const enquiryTextProblem = (value, missing, maxLength) => textProblem(value, missing, maxLength) ?? unsupportedCharacters(value);

/**
 * @param {import('../db/client.js').Database} database
 * @param {(enquiry: { id: string, name: string, email: string, message: string, createdAt: Date }) => Promise<void>} [notifyStaff]
 *   Called after an Enquiry is saved. A failure is logged and never reaches the visitor.
 */
export function createEnquiries({ db }, notifyStaff = async () => {}) {
  return {
    /** @param {Record<string, unknown>} input */
    async submit(input) {
      const name = optionalText(input.name);
      const email = cleanEmail(input.email);
      const message = optionalText(input.message);
      const problems = {
        name: enquiryTextProblem(name, 'Enter your name.', 120),
        email: emailProblem(email) ?? unsupportedCharacters(email),
        message: enquiryTextProblem(message, 'Enter a message.', 5000),
      };
      const fields = Object.fromEntries(Object.entries(problems).filter(([, problem]) => problem));
      if (Object.keys(fields).length) throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', fields);
      const [saved] = await db.insert(enquiries).values({ name, email, message }).returning({ id: enquiries.id, createdAt: enquiries.createdAt });
      Promise.resolve()
        .then(() => notifyStaff({ id: saved.id, name, email, message, createdAt: saved.createdAt }))
        .catch((error) => console.error(`The staff alert for a new Enquiry was not sent: ${error?.message ?? error}`));
    },
    /** @param {number} page */
    async list(page) {
      const rows = await db.select(summaryFields).from(enquiries).orderBy(desc(enquiries.createdAt), desc(enquiries.id))
        .offset((page - 1) * enquiryPageSize).limit(enquiryPageSize + 1);
      return { enquiries: rows.slice(0, enquiryPageSize), hasMore: rows.length > enquiryPageSize };
    },
    /** @param {string} id */
    async open(id) {
      if (!isUuidString(id)) throw notFound();
      const [enquiry] = await db.update(enquiries).set({ readAt: sql`coalesce(${enquiries.readAt}, now())` })
        .where(eq(enquiries.id, id)).returning();
      if (!enquiry) throw notFound();
      const notes = await db.select(noteFields).from(enquiryNotes).where(eq(enquiryNotes.enquiryId, id))
        .orderBy(asc(enquiryNotes.createdAt), asc(enquiryNotes.id));
      return { enquiry, notes };
    },
    /** @param {string} id */
    async markHandled(id) {
      if (!isUuidString(id)) throw notFound();
      const [enquiry] = await db.update(enquiries).set({
        readAt: sql`coalesce(${enquiries.readAt}, now())`,
        handledAt: sql`coalesce(${enquiries.handledAt}, now())`,
      }).where(eq(enquiries.id, id)).returning();
      if (!enquiry) throw notFound();
      return enquiry;
    },
    /** @param {string} id @param {{id: string, name: string}} author @param {unknown} input */
    async addNote(id, author, input) {
      if (!isUuidString(id)) throw notFound();
      const text = optionalText(input);
      const problem = enquiryTextProblem(text, 'Enter a note.', 2000);
      if (problem) throw new HttpError(400, 'invalid-input', problem, { text: problem });
      const [enquiry] = await db.select({ id: enquiries.id }).from(enquiries).where(eq(enquiries.id, id));
      if (!enquiry) throw notFound();
      const [note] = await db.insert(enquiryNotes).values({ enquiryId: enquiry.id, staffId: author.id, staffName: author.name, text })
        .returning(noteFields);
      return note;
    },
  };
}
