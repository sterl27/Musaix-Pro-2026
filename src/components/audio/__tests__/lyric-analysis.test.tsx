import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { LyricAnalysisPanel, type SongTempo } from '../lyric-analysis';

const LYRICS = '[Verse 1]\nCold case on the streets at night\nI keep my circle tight, I keep my vision bright\n\n[Hook]\nNo L, no L\nNo L, no L';

describe('lyric analysis panel', () => {
  it('starts empty and analyzes pasted lyrics', async () => {
    render(<LyricAnalysisPanel />);
    expect(screen.getByRole('heading', { name: 'Lyric analysis' })).toBeInTheDocument();
    expect(screen.getByText('Your analysis shows up here as you paste or type.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: LYRICS } });
    expect(await screen.findByRole('heading', { name: 'Verse 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hook' })).toBeInTheDocument();
    const stats = screen.getByText('Lines').closest('div')!;
    expect(within(stats).getByText('4')).toBeInTheDocument();
    expect(screen.getAllByText('AA', { selector: 'b' })).toHaveLength(2);
    const repeated = screen.getByRole('heading', { name: 'Repeated lines' }).parentElement!;
    expect(within(repeated).getByRole('listitem')).toHaveTextContent('“No L, no L” ×2');
    expect(screen.queryByText('Syllables per beat')).not.toBeInTheDocument();
  });

  it('adds flow numbers for a valid tempo and flags a bad one', async () => {
    render(<LyricAnalysisPanel />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: LYRICS } });
    const tempo = screen.getByLabelText('Tempo (BPM)');
    fireEvent.change(tempo, { target: { value: '92' } });
    expect(await screen.findByText('Syllables per beat')).toBeInTheDocument();
    expect(screen.getByText(/Busiest line/)).toBeInTheDocument();
    fireEvent.change(tempo, { target: { value: '5' } });
    expect(await screen.findByText('Use a tempo between 40 and 240 BPM.')).toBeInTheDocument();
    expect(tempo).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('Syllables per beat')).not.toBeInTheDocument();
  });

  it('clears lyrics and tempo', async () => {
    render(<LyricAnalysisPanel />);
    const clear = screen.getByRole('button', { name: 'Clear lyrics' });
    expect(clear).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: LYRICS } });
    await screen.findByRole('heading', { name: 'Hook' });
    fireEvent.click(clear);
    expect(screen.getByLabelText('Lyrics')).toHaveValue('');
    expect(await screen.findByText('Your analysis shows up here as you paste or type.')).toBeInTheDocument();
  });
  it('fills the tempo from the opened song and keeps a typed tempo until the next song', async () => {
    const { rerender } = render(<LyricAnalysisPanel songTempo={null} />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: LYRICS } });
    const tempo = screen.getByLabelText('Tempo (BPM)');
    rerender(<LyricAnalysisPanel songTempo={{ id: 'a', status: 'detecting', name: 'Night Drive' }} />);
    expect(screen.getByText('Finding the tempo of “Night Drive”…')).toBeInTheDocument();
    const nightDrive: SongTempo = { id: 'a', status: 'found', name: 'Night Drive', bpm: 92, confidence: 0.9 };
    rerender(<LyricAnalysisPanel songTempo={nightDrive} />);
    expect(tempo).toHaveValue(92);
    expect(await screen.findByText('Syllables per beat')).toBeInTheDocument();
    expect(screen.getByText(/Tempo from “Night Drive”/)).toBeInTheDocument();

    fireEvent.change(tempo, { target: { value: '184' } });
    rerender(<LyricAnalysisPanel songTempo={nightDrive} />);
    expect(tempo).toHaveValue(184);
    fireEvent.click(screen.getByRole('button', { name: 'Use 92 BPM from the song' }));
    expect(tempo).toHaveValue(92);

    const second: SongTempo = { id: 'b', status: 'found', name: 'Second Song', bpm: 140, confidence: 0.1 };
    rerender(<LyricAnalysisPanel songTempo={second} />);
    expect(tempo).toHaveValue(140);
    expect(screen.getByText(/rough guess/)).toBeInTheDocument();
    // Going back to the first song (Previous or the queue) brings back its tempo.
    rerender(<LyricAnalysisPanel songTempo={nightDrive} />);
    expect(tempo).toHaveValue(92);
  });

  it('keeps a tempo typed while the song is still being analyzed', () => {
    const { rerender } = render(<LyricAnalysisPanel songTempo={{ id: 'a', status: 'detecting', name: 'A' }} />);
    const tempo = screen.getByLabelText('Tempo (BPM)');
    fireEvent.change(tempo, { target: { value: '88' } });
    rerender(<LyricAnalysisPanel songTempo={{ id: 'a', status: 'found', name: 'A', bpm: 100, confidence: 1 }} />);
    expect(tempo).toHaveValue(88);
    expect(screen.getByRole('button', { name: 'Use 100 BPM from the song' })).toBeInTheDocument();
  });

  it('clears a song tempo when the playing song has none, but keeps a typed one', () => {
    const { rerender } = render(<LyricAnalysisPanel songTempo={{ id: 'a', status: 'found', name: 'A', bpm: 100, confidence: 1 }} />);
    const tempo = screen.getByLabelText('Tempo (BPM)');
    expect(tempo).toHaveValue(100);
    rerender(<LyricAnalysisPanel songTempo={{ id: 'b', status: 'missing', name: 'B' }} />);
    expect(tempo).toHaveValue(null);
    expect(screen.getByText('Couldn’t find a tempo in “B”. Type one to estimate flow.')).toBeInTheDocument();
    fireEvent.change(tempo, { target: { value: '88' } });
    rerender(<LyricAnalysisPanel songTempo={{ id: 'c', status: 'missing', name: 'C' }} />);
    expect(tempo).toHaveValue(88);
    rerender(<LyricAnalysisPanel songTempo={{ id: 'd', status: 'found', name: 'D', bpm: 120, confidence: 1 }} />);
    expect(tempo).toHaveValue(120);
    // A library song has no detected tempo, so a tempo from the previous song is cleared.
    rerender(<LyricAnalysisPanel songTempo={null} />);
    expect(tempo).toHaveValue(null);
  });
});

describe('saving lyric reports', () => {
  function account() {
    const saved = { id: 'r1', title: 'Cold case on the streets at night', lyrics_text: LYRICS, bpm: 92, summary: { lines: 4, rhymeDensity: 1 }, created_at: '2026-12-09T15:00:00Z' };
    const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: saved, error: null }) }) }));
    const limit = vi.fn(async () => ({ data: [] as unknown[], error: null }));
    const from = vi.fn(() => ({ insert, select: () => ({ order: () => ({ limit }) }), delete: () => ({ eq: () => ({ select: async () => ({ data: [{ id: 'r1' }], error: null }) }) }) }));
    const client = { auth: { getUser: async () => ({ data: { user: { id: 'owner' } }, error: null }) }, from } as unknown as SupabaseClient;
    return { account: { client, key: 'owner' }, insert, limit, saved };
  }

  it('asks signed-out visitors to sign in and shows no save button', async () => {
    render(<LyricAnalysisPanel accountsAvailable />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: LYRICS } });
    expect(await screen.findByText(/Sign in under Your library/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save report/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Saved reports' })).not.toBeInTheDocument();
  });

  it('saves a report and lists it, then reopens a saved one', async () => {
    const { account: acct, insert, limit, saved } = account();
    render(<LyricAnalysisPanel account={acct} accountsAvailable />);
    expect(await screen.findByText(/No saved reports yet/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: LYRICS } });
    fireEvent.change(screen.getByLabelText('Tempo (BPM)'), { target: { value: '92' } });
    limit.mockResolvedValueOnce({ data: [saved], error: null });
    fireEvent.click(await screen.findByRole('button', { name: 'Save report' }));
    expect(await screen.findByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(insert).toHaveBeenCalledOnce();
    expect(await screen.findByText(saved.title, { selector: 'strong' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear lyrics' }));
    fireEvent.click(screen.getByRole('button', { name: `Open ${saved.title}` }));
    expect(screen.getByLabelText('Lyrics')).toHaveValue(LYRICS);
    expect(screen.getByLabelText('Tempo (BPM)')).toHaveValue(92);
    expect(await screen.findByRole('button', { name: 'Saved' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Report title'), { target: { value: 'New name' } });
    expect(screen.getByRole('button', { name: 'Save report' })).toBeEnabled();
  });

  it('does not carry a saved marker to another account', async () => {
    const first = account();
    const { rerender } = render(<LyricAnalysisPanel account={first.account} accountsAvailable />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: LYRICS } });
    fireEvent.click(await screen.findByRole('button', { name: 'Save report' }));
    expect(await screen.findByRole('button', { name: 'Saved' })).toBeDisabled();
    const second = account();
    rerender(<LyricAnalysisPanel account={{ ...second.account, key: 'someone-else' }} accountsAvailable />);
    expect(await screen.findByRole('button', { name: 'Save report' })).toBeEnabled();
  });
});
