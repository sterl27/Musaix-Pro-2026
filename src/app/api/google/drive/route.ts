import { NextResponse } from 'next/server';
import { driveLinkStatus, removeDriveLink } from '@/lib/google/drive-store';
import { driveOAuthConfig } from '@/lib/google/env';
import { signedInUser } from '@/lib/google/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Whether Drive is set up for the app and connected for this artist. */
export async function GET() {
  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  const configured = Boolean(driveOAuthConfig());
  try {
    const status = await driveLinkStatus(user);
    return NextResponse.json({ configured, ...status });
  } catch {
    return NextResponse.json({ configured, connected: false, folderId: null, error: 'Could not read the Drive connection.' }, { status: 500 });
  }
}

/** Disconnects Drive: revokes access at Google and forgets the token. Files already in Drive stay there. */
export async function DELETE() {
  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  try {
    await removeDriveLink(user);
    return NextResponse.json({ connected: false });
  } catch {
    // The link is kept when Google could not confirm the revocation, so this can be tried again.
    return NextResponse.json({ error: 'Could not disconnect Google Drive. Try again in a moment.' }, { status: 502 });
  }
}
