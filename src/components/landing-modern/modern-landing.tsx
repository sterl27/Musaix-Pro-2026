'use client';

import Link from 'next/link';
import { Inter } from 'next/font/google';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import './modern-landing.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

/** The front door's one way in. The previous 3D front door used the same destination. */
const START_HREF = '/get-started';
const WORKFLOW_HREF = '/workflow';
const FEATURES_HREF = '/features';

function WaveMark({ className }: { className?: string }) {
  return (
    <svg className={cn('mm-brand-wave', className)} viewBox="0 0 32 28" width="32" height="28" aria-hidden="true" focusable="false">
      <rect x="1.2" y="10" width="2.6" height="8" rx="1.3" />
      <rect x="6.4" y="6" width="2.6" height="16" rx="1.3" />
      <rect x="11.6" y="2" width="2.6" height="24" rx="1.3" />
      <rect x="16.8" y="7" width="2.6" height="14" rx="1.3" />
      <rect x="22" y="4" width="2.6" height="20" rx="1.3" />
      <rect x="27.2" y="9" width="2.6" height="10" rx="1.3" />
    </svg>
  );
}

const FEATURES = [
  {
    title: 'Create',
    body: 'Build your workspace.',
    icon: (
      <svg className="mm-card-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
        <path d="M20 34.5V12.2c0-.7.5-1.3 1.2-1.4l14.2-2.6c.9-.2 1.8.5 1.8 1.4v5.2" />
        <path d="M21.2 16.4 37.2 13.5" />
        <ellipse cx="15.6" cy="35.2" rx="5.2" ry="4.1" transform="rotate(-18 15.6 35.2)" />
        <ellipse cx="32.6" cy="32.2" rx="5.2" ry="4.1" transform="rotate(-18 32.6 32.2)" />
        <path d="M37.2 14.8v17.2" />
      </svg>
    ),
  },
  {
    title: 'Organize',
    body: 'Keep projects in view.',
    icon: (
      <svg className="mm-card-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
        <path d="M24 6.5 41 15.2 24 23.9 7 15.2 24 6.5Z" />
        <path d="M7 23.2 24 31.9 41 23.2" />
        <path d="M7 30.6 24 39.3 41 30.6" />
      </svg>
    ),
  },
  {
    title: 'Refine',
    body: 'Shape your process.',
    icon: (
      <svg className="mm-card-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
        <path d="M12 7v34" />
        <path d="M24 7v34" />
        <path d="M36 7v34" />
        <rect x="7.5" y="16" width="9" height="7" rx="1.6" />
        <rect x="19.5" y="25" width="9" height="7" rx="1.6" />
        <rect x="31.5" y="13" width="9" height="7" rx="1.6" />
      </svg>
    ),
  },
] as const;

/**
 * Front door: Cinematic Studio / Black & Champagne.
 * Overview stays on this page. Features, Workflow, and Get Started lead to the
 * /features, /workflow, and /get-started pages, and /get-started leads on to /home.
 */
export function ModernLanding() {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);

  const closeMenu = useCallback((returnFocus: boolean) => {
    setMenuOpen(false);
    if (returnFocus) toggleRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeMenu(true);
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target) || toggleRef.current?.contains(target)) return;
      closeMenu(false);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen, closeMenu]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => {
      if (mq.matches) setMenuOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return (
    <div className={cn('mm-landing', inter.className)}>
      <a className="mm-skip" href="#overview">
        Skip to content
      </a>

      <header className="mm-header">
        <div className="mm-header-inner">
          <a className="mm-brand" href="#overview" aria-label="MUSAIX Pro, sterlai.com">
            <WaveMark />
            <span className="mm-brand-text">
              <span className="mm-brand-name">MUSAIX Pro</span>
              <span className="mm-brand-domain-mobile">sterlai.com</span>
            </span>
            <span className="mm-brand-divider" aria-hidden="true" />
            <span className="mm-brand-domain">sterlai.com</span>
          </a>

          <nav className="mm-nav-desktop" aria-label="Primary">
            <a href="#overview">Overview</a>
            <Link href={FEATURES_HREF}>Features</Link>
            <Link href={WORKFLOW_HREF}>Workflow</Link>
            <Button asChild variant="outline" className="mm-btn mm-btn-header">
              <Link href={START_HREF}>Get Started</Link>
            </Button>
          </nav>

          <button
            ref={toggleRef}
            type="button"
            className="mm-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mm-mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Menu'}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="mm-menu-bars" aria-hidden="true" />
          </button>
        </div>

        <nav
          ref={menuRef}
          id="mm-mobile-menu"
          className="mm-mobile-menu"
          aria-label="Primary"
          hidden={!menuOpen}
        >
          <a href="#overview" onClick={() => closeMenu(false)}>
            Overview
          </a>
          <Link href={FEATURES_HREF} onClick={() => closeMenu(false)}>
            Features
          </Link>
          <Link href={WORKFLOW_HREF} onClick={() => closeMenu(false)}>
            Workflow
          </Link>
          <Button asChild variant="outline" className="mm-btn mm-btn-header mm-mobile-menu-cta">
            <Link href={START_HREF} onClick={() => closeMenu(false)}>
              Get Started
            </Link>
          </Button>
        </nav>
      </header>

      <main id="overview">
        <section className="mm-hero" aria-labelledby="mm-hero-title">
          <picture className="mm-hero-media">
            <source media="(max-width: 767px)" type="image/webp" srcSet="/images/hero-mobile.webp" width={864} height={1152} />
            <source media="(max-width: 767px)" srcSet="/images/hero-mobile.jpg" width={864} height={1152} />
            <source type="image/webp" srcSet="/images/hero-desktop.webp" width={1280} height={720} />
            <img src="/images/hero-desktop.jpg" width={1280} height={720} alt="" decoding="async" fetchPriority="high" />
          </picture>
          <div className="mm-hero-shade" aria-hidden="true" />
          <div className="mm-hero-inner">
            <div className="mm-hero-copy">
              <h1 id="mm-hero-title">MUSAIX Pro</h1>
              <p className="mm-hero-sub">For musicians, producers, and creators.</p>
              <div className="mm-hero-actions">
                <Button asChild className="mm-btn mm-btn-primary">
                  <Link href={START_HREF}>Get Started</Link>
                </Button>
                <Button asChild variant="outline" className="mm-btn mm-btn-secondary">
                  <Link href={FEATURES_HREF}>Explore Features</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <section className="mm-features" id="features" aria-labelledby="mm-features-title">
          <div className="mm-features-inner">
            <div className="mm-section-head">
              <span className="mm-hairline" aria-hidden="true" />
              <h2 id="mm-features-title">Feature Overview</h2>
              <span className="mm-hairline" aria-hidden="true" />
            </div>
            <ul className="mm-cards">
              {FEATURES.map((feature) => (
                <li key={feature.title}>
                  <Card className="mm-card">
                    {feature.icon}
                    <div className="mm-card-copy">
                      <h3>{feature.title}</h3>
                      <p>{feature.body}</p>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mm-footer">
        <div className="mm-footer-inner">
          <span className="mm-footer-rule" aria-hidden="true" />
          <p>sterlai.com</p>
          <span className="mm-footer-rule" aria-hidden="true" />
        </div>
      </footer>
    </div>
  );
}
