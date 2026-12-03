'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { APP_HOME_PATH } from '@/lib/auth/paths';

const EXIT_MS = 720;

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The one way in, shared by every front-door variant: the Enter link, the Enter
 * key, prefetching the app home, and a short exit before the route changes.
 */
export function useLandingEnter(rootRef: RefObject<HTMLElement | null>, onSurge?: () => void) {
  const router = useRouter();
  const leavingRef = useRef(false);
  const surgeRef = useRef(onSurge);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    surgeRef.current = onSurge;
  }, [onSurge]);

  useEffect(() => {
    router.prefetch(APP_HOME_PATH);
  }, [router]);

  const enter = useCallback(() => {
    if (leavingRef.current) return;
    if (prefersReducedMotion()) {
      router.push(APP_HOME_PATH);
      return;
    }
    leavingRef.current = true;
    setLeaving(true);
    surgeRef.current?.();
    window.setTimeout(() => router.push(APP_HOME_PATH), EXIT_MS);
  }, [router]);

  // Enter (the key) also goes in, as long as nothing else on the page has focus.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Enter' || event.defaultPrevented || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target && target !== document.body && target !== rootRef.current) return;
      event.preventDefault();
      enter();
    }
    window.addEventListener('keydown', onKey);
    // Marks the page as interactive, so a key pressed from here on is heard.
    rootRef.current?.setAttribute('data-ready', 'true');
    return () => window.removeEventListener('keydown', onKey);
  }, [enter, rootRef]);

  const onEnterClick = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      // Let new-tab and new-window clicks behave like a normal link.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      enter();
    },
    [enter]
  );

  return { leaving, onEnterClick };
}
