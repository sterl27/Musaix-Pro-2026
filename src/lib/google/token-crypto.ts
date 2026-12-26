import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM for the Google refresh token at rest. The key is
 * GOOGLE_TOKEN_ENCRYPTION_KEY (base64 of 32 random bytes) and never leaves the
 * server. Stored form: v1.<iv>.<tag>.<ciphertext>, each part base64url.
 */

const VERSION = 'v1';

function keyBytes(encodedKey: string): Buffer {
  const key = Buffer.from(encodedKey, 'base64');
  if (key.length !== 32) {
    throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY must be base64 of exactly 32 bytes.');
  }
  return key;
}

export function encryptToken(plain: string, encodedKey: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBytes(encodedKey), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptToken(sealed: string, encodedKey: string): string {
  const [version, iv, tag, ciphertext] = sealed.split('.');
  if (version !== VERSION || !iv || !tag || !ciphertext) throw new Error('Stored Google token has an unknown format.');
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(encodedKey), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}
