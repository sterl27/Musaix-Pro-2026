import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));

import { HeroLanding } from '@/components/landing/hero-landing';

const LandingRoute = () => <HeroLanding />;

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

describe('A Signal (kept, not routed)', () => {
  beforeEach(() => {
    router.push.mockReset();
    router.prefetch.mockReset();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    setReducedMotion(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is one screen with one way in, and no site navigation', () => {
    render(<LandingRoute />);
    expect(screen.getByRole('heading', { level: 1, name: 'Musaix Pro' })).toBeInTheDocument();
    expect(screen.getByText('Artist sold separately.')).toBeInTheDocument();
    expect(screen.getByText(/Agentic tools for pro music producers\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter' })).toHaveAttribute('href', '/home');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(router.prefetch).toHaveBeenCalledWith('/home');
  });

  it('goes straight in when motion is reduced', () => {
    render(<LandingRoute />);
    fireEvent.click(screen.getByRole('link', { name: 'Enter' }));
    expect(router.push).toHaveBeenCalledWith('/home');
  });

  it('plays the exit before going in, and only once', () => {
    vi.useFakeTimers();
    setReducedMotion(false);
    render(<LandingRoute />);
    const enter = screen.getByRole('link', { name: 'Enter' });
    fireEvent.click(enter);
    fireEvent.click(enter);
    expect(screen.getByRole('main')).toHaveAttribute('data-leaving', 'true');
    expect(router.push).not.toHaveBeenCalled();
    vi.advanceTimersByTime(800);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/home');
  });

  it('lets a new-tab click behave like a normal link', () => {
    render(<LandingRoute />);
    fireEvent.click(screen.getByRole('link', { name: 'Enter' }), { metaKey: true });
    expect(router.push).not.toHaveBeenCalled();
  });

  it('goes in on the Enter key', () => {
    render(<LandingRoute />);
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(router.push).toHaveBeenCalledWith('/home');
  });
});
