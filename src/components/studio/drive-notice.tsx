'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';

const DRIVE_NOTICES: Record<string, string> = {
  connected: 'Google Drive is connected.',
  denied: 'Google Drive was not connected because access was not allowed.',
  error: 'Google Drive could not be connected. Try connecting again.',
  already: 'Google Drive is already connected. Disconnect it before connecting another account.',
  unavailable: 'Google Drive is not set up for this app yet.'
};

function Notice() {
  const drive = useSearchParams()?.get('drive') ?? '';
  const notice = DRIVE_NOTICES[drive];
  if (!notice) return null;
  return (
    <p role="status" className="border-b border-[#3d3128] px-9 py-3 text-sm text-[#eee2cd]">
      {notice}
    </p>
  );
}

/** Shows the result of a Google Drive connect attempt, which returns to /studio?drive=... */
export function DriveNotice() {
  return (
    <Suspense fallback={null}>
      <Notice />
    </Suspense>
  );
}
