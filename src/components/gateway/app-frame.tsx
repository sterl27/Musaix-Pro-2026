'use client';

import { usePathname } from 'next/navigation';
import { GlobalPlayer } from '@/components/audio/global-player';
import { hidesGlobalPlayer } from '@/lib/auth/paths';

export function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  // Studio owns its header player; the provider and media element remain mounted.
  const quiet = hidesGlobalPlayer(pathname) || pathname === '/studio';
  return (
    <>
      <div className={quiet ? undefined : 'audio-route-content'}>{children}</div>
      {quiet ? null : <GlobalPlayer />}
    </>
  );
}
