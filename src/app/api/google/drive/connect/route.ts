import { NextResponse } from 'next/server';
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
    return NextResponse.json({ error: 'Google Drive is not set up for this app yet.' }, { status: 503 });
  }

  // Google always returns to the configured callback host, and the state cookie
  // only lives on one host, so the flow has to start there.
  const callbackOrigin = new URL(config.redirectUri).origin;
  if (new URL(request.url).origin !== callbackOrigin) {
    return NextResponse.redirect(new URL('/api/google/drive/connect', callbackOrigin));
  }

  const user = await signedInUser();
  if (!user) {
    return NextResponse.redirect(new URL('/sign-in?next=/studio', request.url));
  }

  try {
    if (await hasDriveLink(user)) {
      return NextResponse.json({ error: 'Google Drive is already connected. Disconnect it first to connect another account.' }, { status: 409 });
    }
  } catch {
    return NextResponse.json({ error: 'Could not read the Drive connection.' }, { status: 500 });
  }

  const state = newOAuthState();
  const response = NextResponse.redirect(buildDriveAuthUrl(config, state));
  response.cookies.set(OAUTH_STATE_COOKIE, sealStateCookie(state, user.id, config.encryptionKey), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/google/drive',
    maxAge: OAUTH_STATE_MAX_AGE
  });
  return response;
}
