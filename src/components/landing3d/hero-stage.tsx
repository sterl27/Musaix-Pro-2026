'use client';

import { useEffect, useRef } from 'react';

type HeroStageProps = { room?: string; onReady?: () => void; onFail?: () => void };

/**
 * Full-bleed WebGL canvas for the hero. three.js loads only in the browser,
 * after first paint; until then (or without WebGL) the CSS backdrop shows.
 */
export function HeroStage({ room, onReady, onFail }: HeroStageProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onReady, onFail });

  useEffect(() => {
    callbacks.current = { onReady, onFail };
  }, [onReady, onFail]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;

    (async () => {
      try {
        // The rooms import three.js too, so they load with the engine and stay out of the first paint.
        const [{ StageEngine }, { getRoom }] = await Promise.all([import('./engine/stage-engine'), import('./rooms')]);
        if (cancelled) return;
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        const stage = new StageEngine(el, getRoom(room), { reducedMotion: mq.matches });

        const onMq = (ev: MediaQueryListEvent) => stage.setReducedMotion(ev.matches);
        const onScroll = () => stage.setScroll(window.scrollY / Math.max(1, window.innerHeight));
        const onPointer = (ev: PointerEvent) =>
          stage.setPointer((ev.clientX / window.innerWidth) * 2 - 1, -((ev.clientY / window.innerHeight) * 2 - 1));
        // Stop rendering once the hero has scrolled out of view.
        const io = new IntersectionObserver(([entry]) => stage.setPaused(!entry.isIntersecting), { threshold: 0 });

        mq.addEventListener('change', onMq);
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('pointermove', onPointer, { passive: true });
        io.observe(el);
        onScroll();

        destroy = () => {
          mq.removeEventListener('change', onMq);
          window.removeEventListener('scroll', onScroll);
          window.removeEventListener('pointermove', onPointer);
          io.disconnect();
          stage.destroy();
        };
        callbacks.current.onReady?.();
      } catch (err) {
        console.warn('3D front door: WebGL unavailable, keeping the static backdrop.', err);
        if (!cancelled) callbacks.current.onFail?.();
      }
    })();

    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [room]);

  return <div ref={mountRef} className="l3d-stage-mount" aria-hidden="true" />;
}
