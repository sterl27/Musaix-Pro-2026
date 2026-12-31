'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};
const isDeleted = () => new URLSearchParams(window.location.search).get('account') === 'deleted';

/** Shown on the front door after account deletion redirects to /?account=deleted. */
export function DeletedNotice() {
  const deleted = useSyncExternalStore(subscribe, isDeleted, () => false);
  if (!deleted) return null;
  return (
    <p role="status" className="bg-[var(--bc-surface,#141517)] px-4 py-3 text-center text-sm text-[var(--bc-text,#f3f0eb)]">
      Your account and its saved data have been deleted.
    </p>
  );
}
