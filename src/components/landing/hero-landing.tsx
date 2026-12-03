'use client';

import { useCallback, useEffect, useRef } from 'react';
import { createSignalField, type SignalField } from './signal-field';
import { EnterLink, LandingCopy, LandingFoot, LandingLayers } from './landing-parts';
import { prefersReducedMotion, useLandingEnter } from './use-landing-enter';
import './landing.css';

/** Front door A: waveforms on a kick, behind the wordmark. One screen, one way in. */
export function HeroLanding() {
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<SignalField | null>(null);
  const surge = useCallback(() => fieldRef.current?.surge(), []);
  const { leaving, onEnterClick } = useLandingEnter(rootRef, surge);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const field = createSignalField(canvas, { reducedMotion: prefersReducedMotion() });
    fieldRef.current = field;
    return () => {
      field?.destroy();
      fieldRef.current = null;
    };
  }, []);

  function onPointerMove(event: React.PointerEvent<HTMLElement>) {
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    root.style.setProperty('--mx-px', `${x}px`);
    root.style.setProperty('--mx-py', `${y}px`);
    fieldRef.current?.setPointer(x, y);
  }

  function onCharge(on: boolean) {
    fieldRef.current?.setCharge(on ? 1 : 0);
  }

  return (
    <main
      ref={rootRef}
      className="mx-landing"
      data-leaving={leaving ? 'true' : undefined}
      aria-labelledby="mx-landing-title"
      onPointerMove={onPointerMove}
      onPointerLeave={() => fieldRef.current?.setPointer(null, null)}
    >
      <canvas ref={canvasRef} className="mx-landing-canvas" aria-hidden="true" />
      <LandingLayers />

      <div className="mx-landing-inner">
        <LandingCopy />
        <EnterLink onClick={onEnterClick} onCharge={onCharge} />
      </div>

      <LandingFoot />
      <div className="mx-landing-curtain" aria-hidden="true" />
    </main>
  );
}
