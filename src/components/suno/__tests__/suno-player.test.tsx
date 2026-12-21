import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SunoPlayer } from '../suno-player';
import { SunoPlayerProvider } from '../suno-player-provider';

const musaixTrack = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  title: 'Studio Sketch',
  handle: 'musaixpro',
  audioUrl: '/api/suno/stream?id=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  imageUrl: '',
  duration: 90,
  tags: ['ambient'],
  playCount: 1,
  upvoteCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  songUrl: 'https://suno.com/song/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
};

const s73rlTrack = {
  ...musaixTrack,
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  title: 'Night Drive',
  handle: 's73rl',
  audioUrl: '/api/suno/stream?id=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  tags: ['grime']
};

describe('floating Suno player', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function play(this: HTMLMediaElement) {
      this.dispatchEvent(new Event('play'));
    });
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('handle=s73rl')) {
        return json({ account: { handle: 's73rl', displayName: 'S73RL', avatarUrl: '', clipCount: 1, profileUrl: 'https://suno.com/@s73rl' }, tracks: [s73rlTrack], error: null });
      }
      return json({ account: { handle: 'musaixpro', displayName: 'musaixpro', avatarUrl: '', clipCount: 1, profileUrl: 'https://suno.com/@musaixpro' }, tracks: [musaixTrack], error: null });
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens the library, switches accounts, and starts a track', async () => {
    render(<SunoPlayerProvider><SunoPlayer /></SunoPlayerProvider>);
    expect(screen.getByRole('region', { name: 'Suno player' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expand Suno player' }));
    expect(await screen.findByRole('button', { name: '@musaixpro' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Tracklist' }));
    expect(await screen.findByRole('button', { name: /Studio Sketch/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '@s73rl' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '@s73rl' })).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.queryByText('No public clips on @musaixpro yet.')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Night Drive/ })).toBeInTheDocument();
    expect(localStorage.getItem('musaix.suno.handle')).toBe('s73rl');

    fireEvent.click(screen.getByRole('button', { name: /Night Drive/ }));
    expect(await screen.findByRole('button', { name: 'Pause Suno track' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pause Suno track' }));
    expect(screen.getByRole('button', { name: 'Play Suno track' })).toBeInTheDocument();
  });

  it('opens @s73rl when the default @musaixpro library has no public clips', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('handle=s73rl')) {
        return json({ account: { handle: 's73rl', displayName: 'S73RL', avatarUrl: '', clipCount: 1, profileUrl: 'https://suno.com/@s73rl' }, tracks: [s73rlTrack], error: null });
      }
      return json({ account: { handle: 'musaixpro', displayName: 'musaixpro', avatarUrl: '', clipCount: 0, profileUrl: 'https://suno.com/@musaixpro' }, tracks: [], error: 'No public clips on @musaixpro yet.' });
    }));

    render(<SunoPlayerProvider><SunoPlayer /></SunoPlayerProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Expand Suno player' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '@s73rl' })).toHaveAttribute('aria-pressed', 'true'));
    expect(await screen.findByText('No public clips on @musaixpro yet. Opened @s73rl.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tracklist' }));
    expect(await screen.findByRole('button', { name: /Night Drive/ })).toBeInTheDocument();
    expect(localStorage.getItem('musaix.suno.handle')).toBe('s73rl');

    fireEvent.click(screen.getByRole('button', { name: '@musaixpro' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '@musaixpro' })).toHaveAttribute('aria-pressed', 'true'));
    expect(await screen.findByText('No public clips on @musaixpro yet.')).toBeInTheDocument();
    expect(screen.queryByText('No public clips on @musaixpro yet. Opened @s73rl.')).not.toBeInTheDocument();
  });
});

function json(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
