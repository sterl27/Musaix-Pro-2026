import { NextResponse } from 'next/server';
import { originFromRequest } from '@/lib/auth/origin';
import { exchangeDriveCode, revokeDriveToken } from '@/lib/google/drive';
import { DriveLinkExistsError, hasDriveLink, saveDriveLink } from '@/lib/google/drive-store';
import { driveOAuthConfig } from '@/lib/google/env';
import { DRIVE_RETURN_PATH, OAUTH_STATE_COOKIE, openStateCookie, readCookie, statesMatch } from '@/lib/google/oauth-state';
import { signedInUser } from '@/lib/google/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function finish(request: Request, outcome: 'connected' | 'denied' | 'error') {
  const response = NextResponse.redirect(new URL(`${DRIVE_RETURN_PATH}?drive=${outcome}`, originFromRequest(request)));
  response.cookies.set(OAUTH_STATE_COOKIE, '', { httpOnly: true, secure: originFromRequest(request).startsWith('https://'), sameSite: 'lax', path: '/api/google/drive', maxAge: 0 });
  return response;
}

/** Google sends the artist back here with a one-time code after they allow access. */
export async function GET(request: Request) {
  const config = driveOAuthConfig();
  if (!config) return finish(request, 'error');

  const params = new URL(request.url).searchParams;
  const cookie = openStateCookie(readCookie(request.headers.get('cookie'), OAUTH_STATE_COOKIE), config.encryptionKey);
  if (!cookie || !statesMatch(cookie.state, params.get('state'))) return finish(request, 'error');
  if (params.get('error')) return finish(request, 'denied');

  const code = params.get('code');
  const user = await signedInUser();
  // The token is saved only for the Musaix user who started connecting.
  if (!code || !user || user.id !== cookie.userId) return finish(request, 'error');

  try {
    // Never replace a link here: the code is not exchanged, so no new grant is left behind.
    if (await hasDriveLink(user)) return finish(request, 'error');
    const { refreshToken, scope } = await exchangeDriveCode(config, code);
    try {
      await saveDriveLink(user, config, refreshToken, scope);
    } catch (error) {
      // Another callback for this user saved first. Its token most likely belongs
      // to the same Google grant, and revoking this one would cut that link too,
      // so leave it: the saved link can still revoke the grant on disconnect.
      if (error instanceof DriveLinkExistsError) return finish(request, 'connected');
      // Otherwise nothing could revoke this grant later, so revoke it now.
      await revokeDriveToken(refreshToken).catch(() => undefined);
      return finish(request, 'error');
    }
    return finish(request, 'connected');
  } catch {
    return finish(request, 'error');
  }
}
