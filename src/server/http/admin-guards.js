import { hasPermission } from '../staff/permissions.js';
import { readCookie, staffCookie } from './cookies.js';
import { HttpError } from './errors.js';

/**
 * Refuses requests without a valid Staff session; otherwise puts the Staff member in `response.locals.staff`
 * and their session token in `response.locals.sessionToken`.
 * @param {import('../staff/staff-auth.js').StaffAuth} staffAuth
 * @returns {import('express').RequestHandler}
 */
export const signedInStaff = (staffAuth) => async (request, response, next) => {
  const token = readCookie(request, staffCookie);
  const staff = await staffAuth.staffForSession(token);
  if (!staff) throw new HttpError(401, 'not-signed-in', 'Log in to continue.');
  response.locals.staff = staff;
  response.locals.sessionToken = token;
  next();
};

const readMethods = new Set(['GET', 'HEAD']);

/**
 * Guards every route in an area: reading needs view rights and anything else needs edit rights.
 * Use after `signedInStaff`.
 * @param {import('../staff/permissions.js').Area} area
 * @returns {import('express').RequestHandler}
 */
export const areaPermission = (area) => (request, response, next) => {
  const level = readMethods.has(request.method) ? 'view' : 'edit';
  if (!hasPermission(response.locals.staff, area, level)) {
    throw new HttpError(403, 'no-permission', `You don't have Permission to ${level} this area.`);
  }
  next();
};

/** Refuses anyone but the Super Admin; use after `signedInStaff`. @type {import('express').RequestHandler} */
export const superAdminOnly = (request, response, next) => {
  if (!response.locals.staff.isSuperAdmin) throw new HttpError(403, 'super-admin-only', 'Only the Super Admin can do this.');
  next();
};
