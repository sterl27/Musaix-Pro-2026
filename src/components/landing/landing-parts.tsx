import Link from 'next/link';
import { APP_HOME_PATH } from '@/lib/auth/paths';

const WORD = 'MUSAIX';

export const TAGLINE_LEAD = 'Artist sold separately.';
export const TAGLINE_REST = 'Agentic tools for pro music producers.';

/** Kicker, wordmark and tagline. Every front-door variant says the same thing. */
export function LandingCopy({ titleId = 'mx-landing-title', compact = false }: { titleId?: string; compact?: boolean }) {
  return (
    <>
      <p className="mx-landing-kicker">
        <span className="mx-landing-dot" aria-hidden="true" />
        Artist-first music production
      </p>

      <h1 id={titleId} className="mx-landing-title" data-compact={compact ? 'true' : undefined} aria-label="Musaix Pro">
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
        <em>{TAGLINE_LEAD}</em> {TAGLINE_REST}
      </p>
    </>
  );
}

type EnterLinkProps = {
  onClick: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  onCharge?: (on: boolean) => void;
  hint?: boolean;
};

export function EnterLink({ onClick, onCharge, hint = true }: EnterLinkProps) {
  const up = () => onCharge?.(true);
  const down = () => onCharge?.(false);
  return (
    <>
      <Link href={APP_HOME_PATH} className="mx-landing-enter" onClick={onClick} onPointerEnter={up} onPointerLeave={down} onFocus={up} onBlur={down}>
        <span className="mx-landing-enter-ring" aria-hidden="true" />
        <span className="mx-landing-enter-label">Enter</span>
        <svg className="mx-landing-enter-arrow" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
      {hint ? (
        <p className="mx-landing-hint" aria-hidden="true">
          or press <kbd>Enter</kbd>
        </p>
      ) : null}
    </>
  );
}

export function LandingFoot() {
  return (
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
  );
}

export function LandingLayers() {
  return (
    <>
      <div className="mx-landing-glow" aria-hidden="true" />
      <div className="mx-landing-vignette" aria-hidden="true" />
      <div className="mx-landing-grain" aria-hidden="true" />
    </>
  );
}
