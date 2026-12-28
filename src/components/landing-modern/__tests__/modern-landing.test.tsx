import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/' }));
vi.mock('next/font/google', () => ({ Inter: () => ({ className: 'inter-mock' }) }));

import LandingRoute from '@/app/page';

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

describe('Black & Champagne front door', () => {
  it('shows the reference copy, the feature cards, and no workspace navigation', () => {
    render(<LandingRoute />);
    expect(screen.getByRole('heading', { level: 1, name: 'MUSAIX Pro' })).toBeInTheDocument();
    expect(screen.getByText('For musicians, producers, and creators.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Feature Overview' })).toBeInTheDocument();
    const features = within(screen.getByRole('region', { name: 'Feature Overview' }));
    expect(features.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Create', 'Organize', 'Refine']);
    expect(features.getByText('Build your workspace.')).toBeInTheDocument();
    expect(features.getByText('Keep projects in view.')).toBeInTheDocument();
    expect(features.getByText('Shape your process.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
  });

  it('wires Get Started and Workflow to the existing app home, and Explore Features to the cards', () => {
    render(<LandingRoute />);
    for (const link of screen.getAllByRole('link', { name: 'Get Started' })) {
      expect(link).toHaveAttribute('href', '/home');
    }
    expect(screen.getByRole('link', { name: 'Workflow' })).toHaveAttribute('href', '/home');
    expect(screen.getByRole('link', { name: 'Explore Features' })).toHaveAttribute('href', '#features');
    expect(screen.getByRole('link', { name: 'Features' })).toHaveAttribute('href', '#features');
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '#overview');
  });

  it('opens the mobile menu, closes it on Escape, and returns focus to the menu button', () => {
    render(<LandingRoute />);
    const toggle = screen.getByRole('button', { name: 'Menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('mm-mobile-menu')).not.toHaveAttribute('hidden');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('mm-mobile-menu')).toHaveAttribute('hidden');
    expect(toggle).toHaveFocus();
  });

  it('uses the studio hero photograph as a decorative background', () => {
    const { container } = render(<LandingRoute />);
    const img = container.querySelector('.mm-hero-media img');
    expect(img).toHaveAttribute('src', '/images/hero-desktop.jpg');
    expect(img).toHaveAttribute('alt', '');
  });
});
