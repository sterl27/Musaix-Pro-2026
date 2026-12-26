import { NextResponse } from 'next/server';
import { DriveError } from './drive';

/** The JSON answer for a failed Drive request: 401 to reconnect, 409 to retry, 502 otherwise. */
export function driveFailure(error: unknown, fallback: string) {
  if (error instanceof DriveError && error.status === 401) {
    return NextResponse.json({ error: 'Google Drive access has lapsed. Connect Drive again.' }, { status: 401 });
  }
  if (error instanceof DriveError && error.status === 409) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  return NextResponse.json({ error: fallback }, { status: 502 });
}
