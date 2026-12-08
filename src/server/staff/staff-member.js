import { areas } from './permissions.js';

/** @type {Record<string, 'view' | 'edit'>} */
const everyArea = Object.fromEntries(areas.map((area) => [area, 'edit']));

/**
 * The shape of a Staff member the API returns; never includes the password hash.
 * The Super Admin is shown with edit rights everywhere, which is what the Permission check grants them.
 * @param {typeof import('../db/schema.js').staff.$inferSelect} row
 */
export const toStaffMember = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  isSuperAdmin: row.isSuperAdmin,
  deactivated: row.deactivatedAt !== null,
  permissions: row.isSuperAdmin ? everyArea : /** @type {Record<string, 'view' | 'edit'>} */ (row.permissions),
});

/** @typedef {ReturnType<typeof toStaffMember>} StaffMember */
