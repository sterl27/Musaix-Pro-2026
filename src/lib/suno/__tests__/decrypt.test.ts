import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptSunoMedia, parseRights } from '../decrypt';

function wrap(secret: Buffer, userKey: Buffer, clipId: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', userKey, nonce);
  cipher.setAAD(Buffer.from(clipId, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(secret), cipher.final(), cipher.getAuthTag()]);
  return Buffer.concat([nonce, encrypted]).toString('base64');
}

describe('Suno playback decrypt', () => {
  it('unwraps guest rights and restores the original bytes', () => {
    const clipId = 'f5cd1011-f927-43e3-89b8-271d5d91d3e6';
    const glt = 'guest-token-for-test';
    const userKey = createHash('sha256').update(glt, 'utf8').digest();
    const contentKey = randomBytes(16);
    const contentIv = randomBytes(16);
    const plain = Buffer.from('ftyp-suno-fixture-bytes');
    const stream = createCipheriv('aes-128-ctr', contentKey, contentIv);
    const encrypted = Buffer.concat([stream.update(plain), stream.final()]);
    const rights = {
      key: wrap(contentKey, userKey, clipId),
      iv: wrap(contentIv, userKey, clipId),
      glt
    };
    expect(parseRights(rights)).toEqual(rights);
    expect(decryptSunoMedia(encrypted, rights, clipId).equals(plain)).toBe(true);
  });
});
