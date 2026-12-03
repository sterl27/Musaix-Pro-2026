import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/landing' }));

import ConceptB from '@/app/landing/b/page';
import ConceptC from '@/app/landing/c/page';
import Concepts from '@/app/landing/page';
import { HOST_LINE } from '@/components/landing/host-landing';
import { hidesGlobalPlayer, isLandingRoute } from '@/lib/auth/paths';

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function expectSharedCopy() {
  expect(screen.getByRole('heading', { level: 1, name: 'Musaix Pro' })).toBeInTheDocument();
  expect(screen.getByText('Artist sold separately.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Enter' })).toHaveAttribute('href', '/home');
}

describe('front-door concepts', () => {
  beforeEach(() => {
    router.push.mockReset();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    setReducedMotion(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    // @ts-expect-error test cleanup of a stub
    delete window.speechSynthesis;
  });

  it('keeps the nav and player off every concept route', () => {
    for (const path of ['/', '/landing', '/landing/b', '/landing/c']) {
      expect(isLandingRoute(path)).toBe(true);
      expect(hidesGlobalPlayer(path)).toBe(true);
    }
    expect(isLandingRoute('/landings')).toBe(false);
    expect(isLandingRoute('/home')).toBe(false);
  });

  it('lists the three concepts', () => {
    render(<Concepts />);
    const hrefs = screen.getAllByRole('link').map(link => link.getAttribute('href'));
    expect(hrefs).toEqual(['/', '/landing/b', '/landing/c']);
  });

  it('B shows the copy and a stand-in when WebGL is missing', async () => {
    const { container } = render(<ConceptB />);
    expectSharedCopy();
    await act(async () => {});
    expect(container.querySelector('.mx-orb-fallback')).not.toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Enter' }));
    expect(router.push).toHaveBeenCalledWith('/home');
  });

  it('C speaks only after a tap, and the tap stops it again', async () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    class Utterance {
      text: string;
      onboundary = null;
      onend = null;
      onerror = null;
      voice = null;
      rate = 1;
      pitch = 1;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.assign(window, {
      speechSynthesis: { speak, cancel, getVoices: () => [] },
      SpeechSynthesisUtterance: Utterance,
    });

    render(<ConceptC />);
    expectSharedCopy();
    await act(async () => {});
    expect(screen.getByText(HOST_LINE)).toBeInTheDocument();
    expect(speak).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Hear the host' }));
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0].text).toBe(HOST_LINE);
    expect(screen.getByRole('button', { name: 'Stop' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(cancel).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Hear the host' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('C says so when the browser has no voice', () => {
    render(<ConceptC />);
    fireEvent.click(screen.getByRole('button', { name: 'Hear the host' }));
    expect(screen.getByRole('button', { name: 'Voice not available here' })).toBeDisabled();
  });
});
