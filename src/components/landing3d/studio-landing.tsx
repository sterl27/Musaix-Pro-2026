'use client';

import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';
import { APP_HOME_PATH } from '@/lib/auth/paths';
import { useLandingEnter } from '@/components/landing/use-landing-enter';
import { HeroStage } from './hero-stage';
import { ClosingSection, PillarsSection, PipelineSection } from './sections';
import './landing3d.css';

type EnterProps = { label: string; onClick: (event: React.MouseEvent<HTMLAnchorElement>) => void };

function EnterButton({ label, onClick }: EnterProps) {
  return (
    <Link href={APP_HOME_PATH} className="l3d-enter" onClick={onClick}>
      <span className="l3d-enter-label">{label}</span>
      <svg className="l3d-enter-arrow" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}

/**
 * Front door: the 3D studio (from the standalone Musaix Pro landing page),
 * then the five pillars, the seven steps and the mission. Enter, the Enter
 * key, or the link at the foot all go into the app.
 */
export function StudioLanding({ room }: { room?: string }) {
  const rootRef = useRef<HTMLElement>(null);
  const [stage, setStage] = useState<'loading' | 'ready' | 'failed'>('loading');
  const { leaving, onEnterClick } = useLandingEnter(rootRef);
  const onReady = useCallback(() => setStage('ready'), []);
  const onFail = useCallback(() => setStage('failed'), []);

  return (
    <main ref={rootRef} className="l3d" data-stage={stage} data-leaving={leaving ? 'true' : undefined} aria-labelledby="l3d-title">
      <div className="l3d-grain" aria-hidden="true" />

      <section className="l3d-hero">
        <div className="l3d-backdrop" aria-hidden="true">
          <span className="l3d-blob l3d-blob-violet" />
          <span className="l3d-blob l3d-blob-teal" />
          <span className="l3d-blob l3d-blob-pink" />
          <span className="l3d-grid" />
        </div>
        <div className="l3d-stage">
          <HeroStage room={room} onReady={onReady} onFail={onFail} />
        </div>
        <div className="l3d-vignette" aria-hidden="true" />

        <div className="l3d-hero-copy">
          <p className="l3d-kicker l3d-rise" style={{ animationDelay: '0.1s' }}>
            Create · Develop · Produce
          </p>
          <h1 id="l3d-title" className="l3d-title l3d-rise" style={{ animationDelay: '0.25s' }}>
            Musaix Pro
          </h1>
          <p className="l3d-quote l3d-rise" style={{ animationDelay: '0.45s' }}>
            &ldquo;AI is the instrument, never the hand.&rdquo;
          </p>
          <p className="l3d-strap l3d-rise" style={{ animationDelay: '0.6s' }}>
            One hub. Multiple tools. Artist in control.
          </p>
          <div className="l3d-rise l3d-enter-row" style={{ animationDelay: '0.8s' }}>
            <EnterButton label="Enter" onClick={onEnterClick} />
            <p className="l3d-hint" aria-hidden="true">
              or press <kbd>Enter</kbd>
            </p>
          </div>
        </div>

        <a href="#pillars" className="l3d-scroll" aria-label="Scroll to The Five Pillars">
          Scroll
          <span className="l3d-scroll-track" aria-hidden="true">
            <span className="l3d-scroll-dot" />
          </span>
        </a>
      </section>

      <PillarsSection />
      <PipelineSection />
      <ClosingSection>
        <div className="l3d-closing-cta">
          <EnterButton label="Step into the studio" onClick={onEnterClick} />
        </div>
      </ClosingSection>

      <div className="l3d-curtain" aria-hidden="true" />
    </main>
  );
}
