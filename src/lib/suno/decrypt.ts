import { createDecipheriv, createHash } from 'node:crypto';

export type SunoRights = {
  key: string;
  iv: string;
  glt: string;
};

export function parseRights(payload: unknown): SunoRights | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as Record<string, unknown>;
  if (typeof data.key !== 'string' || typeof data.iv !== 'string' || typeof data.glt !== 'string') return null;
  if (!data.key || !data.iv || !data.glt) return null;
  return { key: data.key, iv: data.iv, glt: data.glt };
}

export function decryptSunoMedia(encrypted: Buffer, rights: SunoRights, clipId: string): Buffer {
  const userKey = createHash('sha256').update(rights.glt, 'utf8').digest();
  const contentKey = unwrapSecret(rights.key, userKey, clipId);
  const contentIv = unwrapSecret(rights.iv, userKey, clipId);
  if (contentKey.length !== 16 || contentIv.length !== 16) {
    throw new Error('Suno returned an unexpected playback key.');
  }
  const decipher = createDecipheriv('aes-128-ctr', contentKey, contentIv);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

function unwrapSecret(wrapped: string, userKey: Buffer, clipId: string): Buffer {
  const raw = Buffer.from(wrapped, 'base64');
  if (raw.length < 12 + 16) throw new Error('Suno returned an incomplete playback key.');
  const nonce = raw.subarray(0, 12);
  const tag = raw.subarray(raw.length - 16);
  const ciphertext = raw.subarray(12, raw.length - 16);
  const decipher = createDecipheriv('aes-256-gcm', userKey, nonce);
  decipher.setAAD(Buffer.from(clipId, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
