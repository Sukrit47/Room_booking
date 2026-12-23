import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const OPTS = { N: 2 ** 16, r: 8, p: 2, maxmem: 128 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 32, OPTS);
  return `${salt.toString('base64')}.${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [salt, key] = stored.split('.').map((s) => Buffer.from(s, 'base64'));
  return crypto.timingSafeEqual(key, await scrypt(password, salt, 32, OPTS));
}
