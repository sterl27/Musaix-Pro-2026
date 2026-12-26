import { NextResponse } from 'next/server';
import { DriveError, startDriveResumableUpload } from '@/lib/google/drive';
import { parseUpload } from '@/lib/google/drive-input';
import { openDriveSession } from '@/lib/google/drive-store';
import { signedInUser } from '@/lib/google/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The page's own origin, so Google lets the browser send the bytes to the upload address. */
function pageOrigin(request: Request): string {
  const own = new URL(request.url).origin;
  const sent = request.headers.get('origin');
  return sent === own ? sent : own;
}

/**
 * Starts a resumable upload into the Musaix Pro folder and returns Google's
 * upload address. The browser PUTs the file there directly.
 */
export async function POST(request: Request) {
  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send the file name, type and size.' }, { status: 400 });
  }
  const input = parseUpload(payload);
  if ('error' in input) return NextResponse.json({ error: input.error }, { status: 400 });

  try {
    const session = await openDriveSession(user);
    if (!session) return NextResponse.json({ error: 'Connect Google Drive first.' }, { status: 409 });
    const uploadUrl = await startDriveResumableUpload(session.accessToken, session.folderId, input, pageOrigin(request));
    return NextResponse.json({ uploadUrl }, { status: 201 });
  } catch (error) {
    const lapsed = error instanceof DriveError && error.status === 401;
    return NextResponse.json(
      { error: lapsed ? 'Google Drive access has lapsed. Connect Drive again.' : 'Google Drive did not start the upload.' },
      { status: lapsed ? 401 : 502 }
    );
  }
}
