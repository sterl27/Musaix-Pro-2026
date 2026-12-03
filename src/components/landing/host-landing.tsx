'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EnterLink, LandingCopy, LandingFoot, LandingLayers } from './landing-parts';
import { prefersReducedMotion, useLandingEnter } from './use-landing-enter';
import './landing.css';

/** What the host says. Plain copy, no claims beyond the tagline. */
export const HOST_LINE =
  "Welcome to Musaix Pro. Agentic tools for pro music producers. The artist is sold separately, and that's you. Press Enter when you're ready to work.";

const WORDS = HOST_LINE.split(' ');
const WORDS_PER_SECOND = 2.7;

type Voice = 'idle' | 'speaking' | 'unsupported';

function pickVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | undefined {
  const voices = synth.getVoices().filter(voice => voice.lang.toLowerCase().startsWith('en'));
  const preferred = ['Google UK English Male', 'Daniel', 'Google US English', 'Samantha', 'Alex'];
  for (const name of preferred) {
    const hit = voices.find(voice => voice.name.includes(name));
    if (hit) return hit;
  }
  return voices[0];
}

/**
 * Front door C: a studio host that greets the artist.
 * The caption types itself on arrival; the voice plays only after a tap, through
 * the browser's own speech engine. No audio autoplays and nothing is sent anywhere.
 */
export function HostLanding() {
  const rootRef = useRef<HTMLElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);
  const ampRef = useRef(0);
  const ampTargetRef = useRef(0);
  const [shown, setShown] = useState(0);
  const [voice, setVoice] = useState<Voice>('idle');
  const { leaving, onEnterClick } = useLandingEnter(rootRef);

  // The caption types itself in silence on arrival (all at once when motion is reduced).
  useEffect(() => {
    if (prefersReducedMotion()) {
      queueMicrotask(() => setShown(WORDS.length));
      return;
    }
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setShown(i);
      if (i >= WORDS.length) window.clearInterval(id);
    }, 1000 / WORDS_PER_SECOND);
    return () => window.clearInterval(id);
  }, []);

  // The mouth: a row of bars driven by a level that jumps on each spoken word and decays.
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let frame = 0;
    const tick = (now: number) => {
      const target = ampTargetRef.current;
      ampRef.current += (target - ampRef.current) * 0.25;
      ampTargetRef.current *= 0.9;
      const wobble = ampRef.current * (0.65 + 0.35 * Math.sin(now / 55));
      faceRef.current?.style.setProperty('--amp', wobble.toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  const speak = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoice('unsupported');
      return;
    }
    const synth = window.speechSynthesis;
    if (voice === 'speaking') {
      synth.cancel();
      setVoice('idle');
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(HOST_LINE);
    const chosen = pickVoice(synth);
    if (chosen) utterance.voice = chosen;
    utterance.rate = 1;
    utterance.pitch = 0.92;

    let heardBoundary = false;
    let word = 0;
    setShown(0);
    // Some engines never report word boundaries; a timer keeps the caption moving.
    const fallback = window.setInterval(() => {
      if (heardBoundary) return;
      word += 1;
      setShown(Math.min(word, WORDS.length));
      ampTargetRef.current = 0.7 + Math.random() * 0.3;
    }, 1000 / WORDS_PER_SECOND);

    utterance.onboundary = event => {
      if (event.name && event.name !== 'word') return;
      heardBoundary = true;
      word = HOST_LINE.slice(0, event.charIndex + 1).split(' ').length;
      setShown(Math.min(word, WORDS.length));
      ampTargetRef.current = 0.75 + Math.random() * 0.25;
    };
    const finish = () => {
      window.clearInterval(fallback);
      setShown(WORDS.length);
      ampTargetRef.current = 0;
      setVoice('idle');
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    setVoice('speaking');
    synth.speak(utterance);
  }, [voice]);

  const speaking = voice === 'speaking';

  return (
    <main ref={rootRef} className="mx-landing mx-landing--host" data-leaving={leaving ? 'true' : undefined} aria-labelledby="mx-landing-title">
      <LandingLayers />

      <div className="mx-landing-inner mx-host-inner">
        <div ref={faceRef} className="mx-host" data-speaking={speaking ? 'true' : undefined} aria-hidden="true">
          <span className="mx-host-ring mx-host-ring--outer" />
          <span className="mx-host-ring mx-host-ring--mid" />
          <span className="mx-host-core">
            <span className="mx-host-eyes">
              <i />
              <i />
            </span>
            <span className="mx-host-mouth">
              {Array.from({ length: 9 }, (_, i) => (
                <i key={i} style={{ '--b': i } as React.CSSProperties} />
              ))}
            </span>
          </span>
        </div>

        <p className="mx-host-name">Studio host</p>

        <figure className="mx-host-caption">
          <figcaption className="mx-sr-only">What the host says</figcaption>
          <blockquote aria-live="off">
            <span className="mx-sr-only">{HOST_LINE}</span>
            <span aria-hidden="true">
              {WORDS.map((word, i) => (
                <span key={i} className="mx-host-word" data-on={i < shown ? 'true' : undefined}>
                  {word}{' '}
                </span>
              ))}
            </span>
          </blockquote>
        </figure>

        <div className="mx-host-actions">
          <button type="button" className="mx-host-play" onClick={speak} aria-pressed={speaking} disabled={voice === 'unsupported'}>
            {speaking ? (
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M4 10v4h4l5 4V6L8 10H4zm12.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z" fill="currentColor" />
              </svg>
            )}
            <span>{voice === 'unsupported' ? 'Voice not available here' : speaking ? 'Stop' : 'Hear the host'}</span>
          </button>
        </div>

        <div className="mx-host-copy">
          <LandingCopy compact />
        </div>
        <EnterLink onClick={onEnterClick} hint={false} />
      </div>

      <LandingFoot />
      <div className="mx-landing-curtain" aria-hidden="true" />
    </main>
  );
}
