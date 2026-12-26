import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import NotFound from '../not-found';
import RouteError from '../error';
import nextConfig from '../../../next.config.js';

describe('status pages', () => {
  it('shows a branded 404 with a way back', () => {
    render(<NotFound />);
    expect(screen.getByRole('heading', { level: 1, name: "This page isn't here." })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Studio' })).toHaveAttribute('href', '/studio');
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/home');
  });

  it('lets the visitor retry a failed route', () => {
    const reset = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<RouteError error={Object.assign(new Error('boom'), { digest: 'abc123' })} reset={reset} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Reference: abc123')).toBeInTheDocument();
  });
});

describe('security headers', () => {
  it('hides the framework banner and sends hardening headers on every path', async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers!();
    expect(rules[0].source).toBe('/:path*');
    const keys = rules[0].headers.map(header => header.key);
    for (const key of ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Strict-Transport-Security', 'Permissions-Policy']) {
      expect(keys).toContain(key);
    }
    const permissions = rules[0].headers.find(header => header.key === 'Permissions-Policy')!.value;
    expect(permissions).toContain('microphone=(self)');
  });
});
