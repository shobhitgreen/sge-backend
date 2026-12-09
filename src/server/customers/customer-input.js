import { cleanEmail, emailProblem } from '../auth/credentials.js';
import { HttpError } from '../http/errors.js';
import { optionalText, optionalTextProblem, textProblem } from '../validation.js';

const maxPasswordLength = 72;

/** @param {unknown} password @returns {password is string} */
export function hasCustomerPassword(password) {
  return typeof password === 'string' && password.length > 0 && [...password].length <= maxPasswordLength;
}

/** @param {unknown} password */
export function customerPasswordProblem(password) {
  if (!hasCustomerPassword(password) || [...password].length < 8) return `Use 8 to ${maxPasswordLength} characters.`;
  if (!/\p{L}/u.test(password) || !/\p{Nd}/u.test(password)) return 'Use at least one letter and one number.';
  return null;
}

/** @param {Record<string, string | null>} problems */
export function validateCustomerFields(problems) {
  const fields = Object.fromEntries(Object.entries(problems).filter(([, problem]) => problem));
  if (Object.keys(fields).length) throw new HttpError(400, 'invalid-input', 'Check the highlighted fields.', fields);
}

/** @param {Record<string, unknown>} input */
export function customerProfile(input) {
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  return {
    value: { name: optionalText(input.name), phone },
    problems: {
      name: textProblem(input.name, 'Enter your name.', 120),
      phone: /^[6-9][0-9]{9}$/.test(phone) ? null : 'Enter a 10-digit Indian mobile number.',
    },
  };
}

/** @param {Record<string, unknown>} input */
export function customerSignup(input) {
  const profile = customerProfile(input);
  const email = cleanEmail(input.email);
  validateCustomerFields({ ...profile.problems, email: emailProblem(email), password: customerPasswordProblem(input.password) });
  return { ...profile.value, email, password: /** @type {string} */ (input.password) };
}

/** @param {Record<string, unknown>} input */
export function deliveryAddress(input) {
  const pinCode = optionalText(input.pinCode);
  validateCustomerFields({
    recipientName: textProblem(input.recipientName, 'Enter the recipient’s name.', 120),
    line1: textProblem(input.line1, 'Enter the street address.', 200),
    line2: optionalTextProblem(input.line2, 200),
    city: textProblem(input.city, 'Enter the city.', 100),
    state: textProblem(input.state, 'Enter the state or union territory.', 100),
    pinCode: /^[1-9][0-9]{5}$/.test(pinCode) ? null : 'Enter a 6-digit Indian PIN code.',
  });
  return {
    recipientName: optionalText(input.recipientName),
    line1: optionalText(input.line1),
    line2: optionalText(input.line2),
    city: optionalText(input.city),
    state: optionalText(input.state),
    pinCode,
  };
}
