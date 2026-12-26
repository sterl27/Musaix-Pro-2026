import { NextResponse } from 'next/server';
import { exchangeDriveCode } from '@/lib/google/drive';
import { saveDriveLink } from '@/lib/google/drive-store';
import { driveOAuthConfig } from '@/lib/google/env';
import { DRIVE_RETURN_PATH, OAUTH_STATE_COOKIE, readCookie, statesMatch } from '@/lib/google/oauth-state';
import { signedInUser } from '@/lib/google/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function finish(request: Request, outcome: 'connected' | 'denied' | 'error') {
  const response = NextResponse.redirect(new URL(`${DRIVE_RETURN_PATH}?drive=${outcome}`, request.url));
  response.cookies.set(OAUTH_STATE_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/google/drive', maxAge: 0 });
  return response;
}

/** Google sends the artist back here with a one-time code after they allow access. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const expected = readCookie(request.headers.get('cookie'), OAUTH_STATE_COOKIE);
  if (!statesMatch(expected, params.get('state'))) return finish(request, 'error');
  if (params.get('error')) return finish(request, 'denied');

  const code = params.get('code');
  const config = driveOAuthConfig();
  const user = await signedInUser();
  if (!code || !config || !user) return finish(request, 'error');

  try {
    const { refreshToken, scope } = await exchangeDriveCode(config, code);
    await saveDriveLink(user, config, refreshToken, scope);
    return finish(request, 'connected');
  } catch {
    return finish(request, 'error');
  }
}
