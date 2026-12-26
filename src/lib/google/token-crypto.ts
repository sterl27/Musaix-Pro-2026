import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * AES-256-GCM for the Google refresh token at rest. The key is
 * GOOGLE_TOKEN_ENCRYPTION_KEY (base64 of 32 random bytes) and never leaves the
 * server. The owner's user id is authenticated as additional data, so a sealed
 * token copied into another user's row does not open. Stored form:
 * v1.<iv>.<tag>.<ciphertext>, each part base64url.
 */

const VERSION = 'v1';
const TAG_BYTES = 16;

/** The decoded key, or null when it is not base64 of exactly 32 bytes. */
export function decodeTokenKey(encodedKey: string): Buffer | null {
  const key = Buffer.from(encodedKey, 'base64');
  return key.length === 32 ? key : null;
}

function keyBytes(encodedKey: string): Buffer {
  const key = decodeTokenKey(encodedKey);
  if (!key) throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY must be base64 of exactly 32 bytes.');
  return key;
}

export function encryptToken(plain: string, encodedKey: string, ownerId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBytes(encodedKey), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(ownerId, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptToken(sealed: string, encodedKey: string, ownerId: string): string {
  const [version, iv, tag, ciphertext, extra] = sealed.split('.');
  if (version !== VERSION || !iv || !tag || !ciphertext || extra !== undefined) {
    throw new Error('Stored Google token has an unknown format.');
  }
  const tagBytes = Buffer.from(tag, 'base64url');
  if (tagBytes.length !== TAG_BYTES) throw new Error('Stored Google token has an unknown format.');
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(encodedKey), Buffer.from(iv, 'base64url'), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(ownerId, 'utf8'));
  decipher.setAuthTag(tagBytes);
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}

/** HMAC-SHA256 with the same key, for values the server sets and later checks, such as the OAuth state cookie. */
export function signValue(value: string, encodedKey: string): string {
  return createHmac('sha256', keyBytes(encodedKey)).update(value, 'utf8').digest('base64url');
}

export function signatureMatches(value: string, signature: string, encodedKey: string): boolean {
  const expected = Buffer.from(signValue(value, encodedKey));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
