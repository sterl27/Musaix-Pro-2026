import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IntakeRow } from '@/lib/intake/fields';

const actions = vi.hoisted(() => ({
  saveDraft: vi.fn(),
  submitIntake: vi.fn(),
  startNewVersion: vi.fn(),
  logPaste: vi.fn(),
  createProject: vi.fn()
}));

vi.mock('@/lib/intake/actions', () => actions);

import { ModuleOne } from '@/components/gateway/module-one';

function row(overrides: Partial<IntakeRow> = {}): IntakeRow {
  return {
    id: 'intake-1',
    artist_id: 'artist-1',
    project_id: null,
    version: 1,
    previous_version_id: null,
    status: 'draft',
    song_title: null,
    lyrics: null,
    lyrics_word_count: null,
    lyrics_structure: null,
    rhyme_patterns: null,
    story: null,
    emotion: [],
    genre_primary: null,
    genre_secondary: [],
    instruments: [],
    inspirations: null,
    sound_design: null,
    research: null,
    song_meaning: null,
    style_description: null,
    vocal_range_type: null,
    vocal_range_low: null,
    vocal_range_high: null,
    cadence: null,
    tempo_bpm: null,
    human_attested: false,
    submitted_at: null,
    created_at: '2026-12-02T00:00:00Z',
    updated_at: '2026-12-02T00:00:00Z',
    ...overrides
  };
}

describe('ModuleOne', () => {
  beforeEach(() => {
    Object.values(actions).forEach(fn => fn.mockReset());
  });

  it('keeps the AI stage locked on a new brief', () => {
    render(<ModuleOne initialRow={null} projects={[]} history={[]} />);
    expect(screen.getByRole('heading', { name: /AI stage locked/i })).toBeInTheDocument();
    expect(screen.getByText(/New brief · not saved yet/)).toBeInTheDocument();
  });

  it('saves a blank draft', async () => {
    actions.saveDraft.mockResolvedValue({ ok: true, row: row(), message: 'Draft saved.' });
    render(<ModuleOne initialRow={null} projects={[]} history={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(screen.getByText('Draft saved.')).toBeInTheDocument());
    expect(actions.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ song_title: '' }), null);
    expect(screen.getByText(/Version 1 · draft/)).toBeInTheDocument();
  });

  it('shows field errors from a refused submit', async () => {
    actions.submitIntake.mockResolvedValue({ ok: false, error: 'A few fields still need you.', fieldErrors: { story: 'Story is needed before you submit.' } });
    render(<ModuleOne initialRow={row()} projects={[]} history={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Submit and lock' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('A few fields still need you.'));
    expect(screen.getByText('Story is needed before you submit.')).toBeInTheDocument();
    expect(actions.submitIntake).toHaveBeenCalledWith(expect.any(Object), 'intake-1');
  });

  it('locks a submitted version and opens the AI stage', () => {
    render(<ModuleOne initialRow={row({ status: 'submitted', submitted_at: '2026-12-02T01:00:00Z', song_title: 'Done' })} projects={[]} history={[]} />);
    expect(screen.getByRole('heading', { name: /AI stage open/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Done')).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Submit and lock' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit as a new version' })).toBeInTheDocument();
  });

  it('starts a new version from a submitted one', async () => {
    actions.startNewVersion.mockResolvedValue({
      ok: true,
      row: row({ id: 'intake-2', version: 2, previous_version_id: 'intake-1', song_title: 'Done' }),
      message: 'Version 2 started from version 1.'
    });
    render(<ModuleOne initialRow={row({ status: 'submitted', song_title: 'Done' })} projects={[]} history={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit as a new version' }));
    await waitFor(() => expect(screen.getByText(/Version 2 · draft/)).toBeInTheDocument());
    expect(actions.startNewVersion).toHaveBeenCalledWith('intake-1');
    expect(screen.getByRole('heading', { name: /AI stage locked/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Done')).not.toHaveAttribute('readonly');
  });

  it('logs a paste by field and length only', async () => {
    actions.logPaste.mockResolvedValue({ ok: true });
    render(<ModuleOne initialRow={row()} projects={[]} history={[]} />);
    const lyrics = screen.getByPlaceholderText('The words, as you want them.');
    fireEvent.paste(lyrics, { clipboardData: { getData: () => 'pasted words' } });
    await waitFor(() => expect(actions.logPaste).toHaveBeenCalledWith('intake-1', 'lyrics', 12));
  });

  it('creates a draft before logging the first paste on a new brief', async () => {
    actions.saveDraft.mockResolvedValue({ ok: true, row: row({ id: 'fresh' }), message: 'Draft saved.' });
    actions.logPaste.mockResolvedValue({ ok: true });
    render(<ModuleOne initialRow={null} projects={[]} history={[]} />);
    fireEvent.paste(screen.getByPlaceholderText('What happens in the song.'), { clipboardData: { getData: () => 'abc' } });
    await waitFor(() => expect(actions.logPaste).toHaveBeenCalledWith('fresh', 'story', 3));
    expect(actions.saveDraft).toHaveBeenCalledTimes(1);
  });
});
