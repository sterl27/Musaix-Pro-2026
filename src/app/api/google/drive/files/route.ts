import { NextResponse } from 'next/server';
import { DriveError, listDriveFiles, uploadDriveText } from '@/lib/google/drive';
import { parseTextFile } from '@/lib/google/drive-input';
import { openDriveSession } from '@/lib/google/drive-store';
import { signedInUser } from '@/lib/google/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function failure(error: unknown) {
  const status = error instanceof DriveError && error.status === 401 ? 401 : 502;
  const message = status === 401 ? 'Google Drive access has lapsed. Connect Drive again.' : 'Google Drive did not answer as expected.';
  return NextResponse.json({ error: message }, { status });
}

/**
 * Lists the files in the artist's Musaix Pro folder, 100 at a time, newest
 * first. Pass the returned nextPageToken as ?pageToken= for the next page.
 */
export async function GET(request: Request) {
  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  const pageToken = new URL(request.url).searchParams.get('pageToken');
  if (pageToken !== null && (pageToken.length === 0 || pageToken.length > 1024)) {
    return NextResponse.json({ error: 'That page token is not valid.', files: [] }, { status: 400 });
  }
  try {
    const session = await openDriveSession(user);
    if (!session) return NextResponse.json({ error: 'Connect Google Drive first.', files: [] }, { status: 409 });
    const page = await listDriveFiles(session.accessToken, session.folderId, pageToken);
    return NextResponse.json({ folderId: session.folderId, ...page });
  } catch (error) {
    return failure(error);
  }
}

/** Saves a small text file (notes, lyrics, prompts, a JSON report) into the Musaix Pro folder. */
export async function POST(request: Request) {
  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send a name, a type and the text to save.' }, { status: 400 });
  }
  const input = parseTextFile(payload);
  if ('error' in input) return NextResponse.json({ error: input.error }, { status: 400 });

  try {
    const session = await openDriveSession(user);
    if (!session) return NextResponse.json({ error: 'Connect Google Drive first.' }, { status: 409 });
    const file = await uploadDriveText(session.accessToken, session.folderId, input);
    return NextResponse.json({ file }, { status: 201 });
  } catch (error) {
    return failure(error);
  }
}
