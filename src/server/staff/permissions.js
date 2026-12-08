/** The parts of the admin panel a Permission can be granted for; each is also its API path under `/api/admin`. */
export const areas = /** @type {const} */ (['products', 'orders', 'customers', 'blog', 'projects', 'gallery', 'team', 'faqs', 'seo', 'enquiries']);

/** @typedef {typeof areas[number]} Area */
/** @typedef {'view' | 'edit'} Level */

/**
 * The one Permission check: edit rights include view rights, and the Super Admin passes every check.
 * @param {import('./staff-member.js').StaffMember} staff
 * @param {Area} area
 * @param {Level} level
 */
export function hasPermission(staff, area, level) {
  if (staff.isSuperAdmin) return true;
  const granted = staff.permissions[area];
  return granted === 'edit' || (granted === 'view' && level === 'view');
}
