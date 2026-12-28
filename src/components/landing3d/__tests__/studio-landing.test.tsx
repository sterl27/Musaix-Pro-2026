import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
// jsdom has no WebGL: the stage fails to start, and the page must still work.
vi.mock('@/components/landing3d/engine/stage-engine', () => ({
  StageEngine: class {
    constructor() {
      throw new Error('no WebGL in jsdom');
    }
  },
}));

import { StudioLanding as LandingRoute } from '@/components/landing3d/studio-landing';

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

describe('3D front door', () => {
  beforeEach(() => {
    router.push.mockReset();
    router.prefetch.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    setReducedMotion(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the studio hero copy with a way into the app and no site navigation', () => {
    render(<LandingRoute />);
    expect(screen.getByRole('heading', { level: 1, name: 'Musaix Pro' })).toBeInTheDocument();
    expect(screen.getByText(/AI is the instrument, never the hand\./, { selector: '.l3d-quote' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter' })).toHaveAttribute('href', '/home');
    expect(screen.getByRole('link', { name: 'Step into the studio' })).toHaveAttribute('href', '/home');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(router.prefetch).toHaveBeenCalledWith('/home');
  });

  it('keeps the five pillars, the seven steps and the mission below the hero', () => {
    render(<LandingRoute />);
    expect(screen.getByRole('heading', { level: 2, name: 'The Five Pillars' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Creative Hub',
      'Artist Control',
      'Specialist Tools',
      'Connected Workflow',
      'Creative Intelligence',
    ]);
    const steps = within(screen.getByRole('list', { name: 'The seven steps' }));
    expect(steps.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1Ideas', '2Research', '3Create', '4Record', '5Develop', '6Visualize', '7Export']);
    expect(screen.getByText('Our Mission')).toBeInTheDocument();
  });

  it('falls back to the static backdrop when WebGL is unavailable', async () => {
    render(<LandingRoute />);
    await waitFor(() => expect(screen.getByRole('main')).toHaveAttribute('data-stage', 'failed'));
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
    fireEvent.click(screen.getByRole('link', { name: 'Enter' }));
    fireEvent.click(screen.getByRole('link', { name: 'Step into the studio' }));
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
