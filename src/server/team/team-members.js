import { teamMembers } from '../db/schema.js';
import { createPublishableCollection } from '../publishing/collection.js';
import { maxNameLength, maxRoleLength } from './limits.js';

/** The website pages that show Team Members, refreshed whenever what they show changes. */
const pagesShowingTeamMembers = ['/about'];

/**
 * @typedef {{ name: string, role: string, imageId: string | null }} TeamMemberContent
 * @typedef {import('../images/images.js').Image} Image
 * @typedef {{ name: string, role: string, image: Image | null }} TeamMemberDetails
 * @typedef {{
 *   id: string,
 *   status: import('../publishing/collection.js').PublishStatus,
 *   draft: TeamMemberDetails,
 *   published: TeamMemberDetails | null,
 * }} TeamMember
 * @typedef {{ id: string } & TeamMemberDetails} PublicTeamMember
 */

/**
 * @param {unknown} value
 * @param {string} missing
 * @param {number} maxLength
 */
function textProblem(value, missing, maxLength) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return missing;
  if (text.length > maxLength) return `Use at most ${maxLength} characters.`;
  return null;
}

/**
 * The people shown on the About page, each saved as a Draft until a Staff member publishes them.
 * @param {{
 *   database: import('../db/client.js').Database,
 *   images: import('../images/images.js').Images,
 *   website: import('../publishing/website.js').WebsiteNotifier,
 * }} dependencies
 */
export function createTeamMembers({ database: { db }, images, website }) {
  /** @param {any} input @returns {Promise<{ value: TeamMemberContent } | { problems: Record<string, string> }>} */
  async function clean(input) {
    const problems = {};
    const nameProblem = textProblem(input?.name, 'Enter the person’s name.', maxNameLength);
    if (nameProblem) problems.name = nameProblem;
    const roleProblem = textProblem(input?.role, 'Enter the person’s role.', maxRoleLength);
    if (roleProblem) problems.role = roleProblem;
    const imageId = input?.imageId ?? null;
    if (imageId !== null && !(typeof imageId === 'string' && (await images.byIds([imageId])).has(imageId))) {
      problems.imageId = 'Choose a photo from the image library.';
    }
    if (Object.keys(problems).length) return { problems };
    return { value: { name: input.name.trim(), role: input.role.trim(), imageId } };
  }

  const collection = createPublishableCollection({
    db,
    table: teamMembers,
    clean,
    pagesShowingIt: pagesShowingTeamMembers,
    website,
  });

  /** @param {(typeof teamMembers.$inferSelect)[]} rows */
  async function photosFor(rows) {
    const contents = rows.flatMap((row) => [row.draft, row.published]).filter(Boolean);
    return images.byIds(contents.map((content) => /** @type {TeamMemberContent} */ (content).imageId).filter(Boolean));
  }

  /**
   * A photo removed from the library leaves the person without one rather than breaking the page.
   * @param {unknown} content
   * @param {Map<string, Image>} photos
   * @returns {TeamMemberDetails}
   */
  function details(content, photos) {
    const { name, role, imageId } = /** @type {TeamMemberContent} */ (content);
    return { name, role, image: (imageId && photos.get(imageId)) || null };
  }

  /** @param {typeof teamMembers.$inferSelect} row @param {Map<string, Image>} photos @returns {TeamMember} */
  const toTeamMember = (row, photos) => ({
    id: row.id,
    status: collection.statusOf(row),
    draft: details(row.draft, photos),
    published: row.published === null ? null : details(row.published, photos),
  });

  /** @param {import('../publishing/collection.js').Outcome} outcome */
  async function withTeamMember(outcome) {
    if (outcome.result !== 'done') return outcome;
    const { row, ...rest } = outcome;
    return { ...rest, teamMember: toTeamMember(row, await photosFor([row])) };
  }

  return {
    async list() {
      const rows = await collection.list();
      const photos = await photosFor(rows);
      return rows.map((row) => toTeamMember(row, photos));
    },

    /** @returns {Promise<PublicTeamMember[]>} */
    async listPublished() {
      const rows = await collection.listPublished();
      const photos = await photosFor(rows);
      return rows.map((row) => ({ id: row.id, ...details(row.published, photos) }));
    },

    create: async (input) => withTeamMember(await collection.create(input)),
    /** @param {string} id */
    update: async (id, input) => withTeamMember(await collection.update(id, input)),
    /** @param {string} id */
    publish: async (id) => withTeamMember(await collection.publish(id)),
    /** @param {string} id */
    unpublish: async (id) => withTeamMember(await collection.unpublish(id)),
    /** @param {string} id */
    remove: async (id) => withTeamMember(await collection.remove(id)),
    /** @param {unknown} ids */
    reorder: (ids) => collection.reorder(ids),
    /** @param {string} importKey @param {{ name: string, role: string, imageId: string | null }} details */
    importPublished: (importKey, details) => collection.importPublished(importKey, details),
  };
}

/** @typedef {ReturnType<typeof createTeamMembers>} TeamMembers */
