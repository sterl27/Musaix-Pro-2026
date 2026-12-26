import { randomBytes, timingSafeEqual } from 'node:crypto';
import { signatureMatches, signValue } from './token-crypto';

export const OAUTH_STATE_COOKIE = 'musaix_google_oauth_state';
export const OAUTH_STATE_MAX_AGE = 600;
/** Where the browser lands after connecting or failing to connect Drive. */
export const DRIVE_RETURN_PATH = '/studio';

export function newOAuthState(): string {
  return randomBytes(24).toString('base64url');
}

/**
 * The state cookie carries the nonce and the id of the user who started
 * connecting, signed with the server key, so the callback saves Google's token
 * only for that same user. Form: <nonce>.<userId>.<signature>.
 */
export function sealStateCookie(state: string, userId: string, encodedKey: string): string {
  const body = `${state}.${userId}`;
  return `${body}.${signValue(body, encodedKey)}`;
}

export function openStateCookie(cookie: string | null, encodedKey: string): { state: string; userId: string } | null {
  if (!cookie) return null;
  const parts = cookie.split('.');
  if (parts.length !== 3 || parts.some(part => !part)) return null;
  const [state, userId, signature] = parts;
  if (!signatureMatches(`${state}.${userId}`, signature, encodedKey)) return null;
  return { state, userId };
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function statesMatch(expected: string | null, received: string | null): boolean {
  if (!expected || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}
