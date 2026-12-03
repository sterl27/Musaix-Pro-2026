'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { APP_HOME_PATH } from '@/lib/auth/paths';
import { createSignalField, type SignalField } from './signal-field';
import './landing.css';

const EXIT_MS = 720;
const WORD = 'MUSAIX';

function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The front door of sterlai.com: one screen, one way in. */
export function HeroLanding() {
  const router = useRouter();
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<SignalField | null>(null);
  const leavingRef = useRef(false);
  const [leaving, setLeaving] = useState(false);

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
    fieldRef.current?.surge();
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
  }, [enter]);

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

  function onClick(event: React.MouseEvent<HTMLAnchorElement>) {
    // Let new-tab and new-window clicks behave like a normal link.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    enter();
  }

  function chargeUp() {
    fieldRef.current?.setCharge(1);
  }

  function chargeDown() {
    fieldRef.current?.setCharge(0);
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
      <div className="mx-landing-glow" aria-hidden="true" />
      <div className="mx-landing-vignette" aria-hidden="true" />
      <div className="mx-landing-grain" aria-hidden="true" />

      <div className="mx-landing-inner">
        <p className="mx-landing-kicker">
          <span className="mx-landing-dot" aria-hidden="true" />
          Artist-first music production
        </p>

        <h1 id="mx-landing-title" className="mx-landing-title" aria-label="Musaix Pro">
          <span className="mx-landing-word" aria-hidden="true">
            {WORD.split('').map((letter, i) => (
              <span key={i} className="mx-landing-letter" style={{ '--i': i } as React.CSSProperties}>
                {letter}
              </span>
            ))}
          </span>
          <span className="mx-landing-pro" aria-hidden="true">
            Pro
          </span>
        </h1>

        <p className="mx-landing-tagline">
          <em>Artist sold separately.</em> Agentic tools for pro music producers.
        </p>

        <Link
          href={APP_HOME_PATH}
          className="mx-landing-enter"
          onClick={onClick}
          onPointerEnter={chargeUp}
          onPointerLeave={chargeDown}
          onFocus={chargeUp}
          onBlur={chargeDown}
        >
          <span className="mx-landing-enter-ring" aria-hidden="true" />
          <span className="mx-landing-enter-label">Enter</span>
          <svg className="mx-landing-enter-arrow" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <p className="mx-landing-hint" aria-hidden="true">
          or press <kbd>Enter</kbd>
        </p>
      </div>

      <footer className="mx-landing-foot">
        <span>SterlAI</span>
        <span className="mx-landing-eq" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      </footer>

      <div className="mx-landing-curtain" aria-hidden="true" />
    </main>
  );
}
