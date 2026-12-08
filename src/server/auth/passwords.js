import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * @param {string} password
 * @param {Buffer} salt
 * @param {number} length
 * @param {import('node:crypto').ScryptOptions} options
 * @returns {Promise<Buffer>}
 */
const derive = (password, salt, length, options) => new Promise((resolve, reject) => {
  scrypt(password, salt, length, options, (error, key) => (error ? reject(error) : resolve(key)));
});
const cost = { N: 16384, r: 8, p: 1 };
const keyLength = 64;

/** @param {string} password */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password.normalize('NFKC'), salt, keyLength, cost);
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/**
 * @param {string} password
 * @param {string} stored
 */
export async function verifyPassword(password, stored) {
  const [scheme, N, r, p, salt, key] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const actual = await derive(password.normalize('NFKC'), Buffer.from(salt, 'base64url'), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
  return timingSafeEqual(actual, expected);
}

/** A hash of a random password, verified against unknown emails so their response time matches known ones. */
export const decoyHash = await hashPassword(randomBytes(16).toString('hex'));
