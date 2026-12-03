'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createObsidianOrb, type ObsidianOrb } from './obsidian-orb';
import { EnterLink, LandingCopy, LandingFoot } from './landing-parts';
import { prefersReducedMotion, useLandingEnter } from './use-landing-enter';
import './landing.css';

/** Front door B: a liquid obsidian object in real-time 3D, behind the wordmark. */
export function OrbLanding() {
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const orbRef = useRef<ObsidianOrb | null>(null);
  const [fallback, setFallback] = useState(false);
  const surge = useCallback(() => orbRef.current?.surge(), []);
  const { leaving, onEnterClick } = useLandingEnter(rootRef, surge);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const orb = createObsidianOrb(canvas, { reducedMotion: prefersReducedMotion() });
    orbRef.current = orb;
    // No WebGL: show the CSS stand-in instead of an empty room.
    if (!orb) queueMicrotask(() => setFallback(true));
    return () => {
      orb?.destroy();
      orbRef.current = null;
    };
  }, []);

  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    orbRef.current?.setPointer(x, y);
  }

  function onCharge(on: boolean) {
    orbRef.current?.setCharge(on ? 1 : 0);
  }

  return (
    <main
      ref={rootRef}
      className="mx-landing mx-landing--orb"
      data-leaving={leaving ? 'true' : undefined}
      aria-labelledby="mx-landing-title"
      onPointerMove={onPointerMove}
      onPointerLeave={() => orbRef.current?.setPointer(null, null)}
    >
      <canvas ref={canvasRef} className="mx-landing-canvas mx-orb-canvas" aria-hidden="true" />
      {fallback ? <div className="mx-orb-fallback" aria-hidden="true" /> : null}
      <div className="mx-landing-grain" aria-hidden="true" />

      <div className="mx-landing-inner mx-orb-inner">
        <LandingCopy />
        <EnterLink onClick={onEnterClick} onCharge={onCharge} />
      </div>

      <LandingFoot />
      <div className="mx-landing-curtain" aria-hidden="true" />
    </main>
  );
}
