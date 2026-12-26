import { randomBytes, timingSafeEqual } from 'node:crypto';

export const OAUTH_STATE_COOKIE = 'musaix_google_oauth_state';
export const OAUTH_STATE_MAX_AGE = 600;
/** Where the browser lands after connecting or failing to connect Drive. */
export const DRIVE_RETURN_PATH = '/studio';

export function newOAuthState(): string {
  return randomBytes(24).toString('base64url');
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function statesMatch(expected: string | null, received: string | null): boolean {
  if (!expected || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}
