import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/home' }));

vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));
vi.mock('@/lib/auth/actions', () => ({ signOut: vi.fn() }));

import { SITE_LINKS, SiteNav, isCurrent } from '@/components/site/site-nav';

describe('SiteNav', () => {
  beforeEach(() => {
    nav.pathname = '/home';
  });

  it('shows the same rooms on every page', () => {
    for (const pathname of ['/home', '/studio', '/audio', '/canvas', '/research', '/visualizer', '/brief', '/privacy', '/sign-in']) {
      nav.pathname = pathname;
      const view = render(<SiteNav />);
      const links = within(screen.getByRole('navigation', { name: 'Workspace' })).getAllByRole('link');
      expect(links.map(link => link.getAttribute('href'))).toEqual(SITE_LINKS.map(link => link.href));
      expect(screen.getByRole('link', { name: /MUSAIX PRO/ })).toHaveAttribute('href', '/home');
      view.unmount();
    }
  });

  it('stays off the front door, which draws its own full screen', () => {
    nav.pathname = '/';
    const { container } = render(<SiteNav />);
    expect(container).toBeEmptyDOMElement();
  });

  it('marks the current room', () => {
    nav.pathname = '/research';
    render(<SiteNav />);
    const workspace = screen.getByRole('navigation', { name: 'Workspace' });
    expect(within(workspace).getByRole('link', { name: 'Research' })).toHaveAttribute('aria-current', 'page');
    expect(within(workspace).getByRole('link', { name: 'Studio' })).not.toHaveAttribute('aria-current');
  });

  it('links Module One to the brief', () => {
    render(<SiteNav />);
    expect(within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Module One' })).toHaveAttribute('href', '/brief');
  });

  it('matches nested paths to their room', () => {
    expect(isCurrent('/studio', '/studio')).toBe(true);
    expect(isCurrent('/studio/mix', '/studio')).toBe(true);
    expect(isCurrent('/studios', '/studio')).toBe(false);
  });
});
