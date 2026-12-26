'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

const isOnline = () => navigator.onLine;
// The server always renders the online state, so nothing flashes on load.
const serverOnline = () => true;

/** A quiet bar while the browser is offline, so a failed save or a silent player has a reason. */
export function OfflineNotice() {
  const online = useSyncExternalStore(subscribe, isOnline, serverOnline);
  return (
    <div className="offline-notice" role="status" aria-live="polite" hidden={online}>
      {online ? null : "You're offline. Saving, sign-in and streaming come back when your connection does."}
    </div>
  );
}
