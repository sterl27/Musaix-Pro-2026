import { NextResponse } from 'next/server';
import { originFromRequest } from '@/lib/auth/origin';
import { buildDriveAuthUrl } from '@/lib/google/drive';
import { hasDriveLink } from '@/lib/google/drive-store';
import { driveOAuthConfig } from '@/lib/google/env';
import { newOAuthState, OAUTH_STATE_COOKIE, OAUTH_STATE_MAX_AGE, sealStateCookie } from '@/lib/google/oauth-state';
import { signedInUser } from '@/lib/google/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Sends the signed-in artist to Google to let Musaix Pro use its own folder in their Drive. */
export async function GET(request: Request) {
  const config = driveOAuthConfig();
  if (!config) {
    return NextResponse.redirect(new URL('/studio?drive=unavailable', originFromRequest(request)));
  }

  // Google always returns to the configured callback host, and the state cookie
  // only lives on one host, so the flow has to start there.
  const callbackOrigin = new URL(config.redirectUri).origin;
  if (originFromRequest(request) !== callbackOrigin) {
    return NextResponse.redirect(new URL('/api/google/drive/connect', callbackOrigin));
  }

  const user = await signedInUser();
  if (!user) {
    return NextResponse.redirect(new URL('/sign-in?next=/studio', callbackOrigin));
  }

  try {
    if (await hasDriveLink(user)) {
      return NextResponse.redirect(new URL('/studio?drive=already', callbackOrigin));
    }
  } catch {
    return NextResponse.redirect(new URL('/studio?drive=error', callbackOrigin));
  }

  const state = newOAuthState();
  const response = NextResponse.redirect(buildDriveAuthUrl(config, state));
  response.cookies.set(OAUTH_STATE_COOKIE, sealStateCookie(state, user.id, config.encryptionKey), {
    httpOnly: true,
    secure: callbackOrigin.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/google/drive',
    maxAge: OAUTH_STATE_MAX_AGE
  });
  return response;
}
