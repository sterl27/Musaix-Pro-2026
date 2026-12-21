'use client';

import { usePathname } from 'next/navigation';
import { hidesGlobalPlayer } from '@/lib/auth/paths';
import { SunoPlayer } from './suno-player';
import { useSunoPlayer } from './suno-player-provider';

export function SunoPlayerHost() {
  const pathname = usePathname() || '/';
  const player = useSunoPlayer();
  if (hidesGlobalPlayer(pathname) || !player.ready) return null;
  return <SunoPlayer />;
}
