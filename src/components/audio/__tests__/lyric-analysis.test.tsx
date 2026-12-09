import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { LyricAnalysisPanel } from '../lyric-analysis';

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
});
