import { NextResponse } from 'next/server';
import { buildDriveAuthUrl } from '@/lib/google/drive';
import { driveOAuthConfig } from '@/lib/google/env';
import { newOAuthState, OAUTH_STATE_COOKIE, OAUTH_STATE_MAX_AGE } from '@/lib/google/oauth-state';
import { signedInUser } from '@/lib/google/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Sends the signed-in artist to Google to let Musaix Pro use its own folder in their Drive. */
export async function GET(request: Request) {
  const config = driveOAuthConfig();
  if (!config) {
    return NextResponse.json({ error: 'Google Drive is not set up for this app yet.' }, { status: 503 });
  }
  const user = await signedInUser();
  if (!user) {
    return NextResponse.redirect(new URL('/sign-in?next=/studio', request.url));
  }

  const state = newOAuthState();
  const response = NextResponse.redirect(buildDriveAuthUrl(config, state));
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/google/drive',
    maxAge: OAUTH_STATE_MAX_AGE
  });
  return response;
}
