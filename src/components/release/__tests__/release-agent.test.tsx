import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ReleaseAgent, WORKER_IDLE_MS } from '../release-agent';
import { fakeSupabase, fakeWorker } from '@/test/fake-supabase';

const OWNER = '11111111-1111-4111-8111-111111111111';

function wav(name = 'Night Shift.wav') {
  const bytes = new Uint8Array(44);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  bytes.set(new TextEncoder().encode('WAVE'), 8);
  return new File([bytes], name, { type: 'audio/wav' });
}

const asClient = (c: unknown) => c as SupabaseClient;

describe('ReleaseAgent page', () => {
  it('asks signed-out visitors to sign in and shows nothing private', async () => {
    const { client } = fakeSupabase(null);
    render(<ReleaseAgent client={asClient(client)} />);
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in?next=/release');
    expect(screen.queryByText('Your tracks')).not.toBeInTheDocument();
  });

  it('runs the whole flow against a fake worker: upload, queue, GPU progress, results, notes, save', async () => {
    const user = userEvent.setup();
    const { client, db, uploads } = fakeSupabase(OWNER, {
      musaix_tracks: [{ id: 'old', user_id: OWNER, title: 'Cold Block', audio_path: `${OWNER}/old.wav`, tempo_bpm: 130, estimated_key: 'G# major', created_at: '2026-12-01T00:00:00Z' }],
      suno_songs: [{ id: 's1', title: 'Quiet City', lyrics: 'Streets too quiet when the city sleep\nsomething else' }],
    });
    const worker = fakeWorker(db);
    const writeNotes = vi.fn().mockResolvedValue({ markdown: '## Night Shift\nDraft', checklist: [{ item: 'Proofread lyrics', done: false }] });
    render(<ReleaseAgent client={asClient(client)} writeNotes={writeNotes} />);

    await user.upload(await screen.findByLabelText('Choose a track to analyze'), wav());
    expect(await screen.findByText('Night Shift is queued for your GPU.')).toBeInTheDocument();
    expect(uploads[0]).toMatch(new RegExp(`^${OWNER}/.+\\.wav$`));
    const job = db.musaix_analysis_jobs[0];
    expect(job).toMatchObject({ status: 'queued', progress: 0, user_id: OWNER, input_path: uploads[0] });
    expect(screen.getAllByText('Waiting for your PC').length).toBeGreaterThan(0);

    worker.claim();
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByRole('progressbar', { name: 'GPU analysis progress' })).toHaveAttribute('aria-valuenow', '40');

    worker.finish();
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    const detail = screen.getByRole('region', { name: 'Track details' });
    expect(await within(detail).findByText('131.0')).toBeInTheDocument();
    expect(within(detail).getByText('F minor')).toBeInTheDocument();
    expect(within(detail).getByText('-9.4')).toBeInTheDocument();
    expect(within(detail).getByText(/above -1/)).toBeInTheDocument();
    expect(within(detail).getByText('Cold Block', { selector: 'li' })).toBeInTheDocument();
    expect(await within(detail).findByText('Quiet City')).toBeInTheDocument();

    await user.click(within(detail).getByRole('button', { name: /Write release notes/ }));
    expect(writeNotes).toHaveBeenCalledWith(job.track_id);
    const box = await within(detail).findByRole('textbox');
    expect(box).toHaveValue('## Night Shift\nDraft');
    await user.click(within(detail).getByRole('checkbox', { name: 'Proofread lyrics' }));
    await user.click(within(detail).getByRole('button', { name: /Save to track/ }));
    expect(await screen.findByText('Saved on the track.')).toBeInTheDocument();
    const saved = db.musaix_tracks.find((t) => t.id === job.track_id)!.metadata as { release_notes: { checklist: { done: boolean }[] } };
    expect(saved.release_notes.checklist[0].done).toBe(true);
  });

  it('says the PC worker looks off when a job waits too long', async () => {
    const created = '2026-12-19T00:00:00Z';
    const { client } = fakeSupabase(OWNER, {
      musaix_tracks: [{ id: 't1', user_id: OWNER, title: 'Night Shift', audio_path: `${OWNER}/t1.wav`, created_at: created }],
      musaix_analysis_jobs: [{ id: 'j1', user_id: OWNER, track_id: 't1', status: 'queued', progress: 0, created_at: created }],
    });
    const user = userEvent.setup();
    render(<ReleaseAgent client={asClient(client)} now={() => new Date(created).getTime() + WORKER_IDLE_MS + 1} />);
    await user.click(await screen.findByRole('button', { name: /Night Shift/ }));
    expect(await screen.findByText(/hasn.t picked this up yet/)).toBeInTheDocument();
  });

  it('shows a failed job and lets you send it again', async () => {
    const { client, db } = fakeSupabase(OWNER, {
      musaix_tracks: [{ id: 't1', user_id: OWNER, title: 'Night Shift', audio_path: `${OWNER}/t1.wav`, created_at: 'a' }],
      musaix_analysis_jobs: [{ id: 'j1', user_id: OWNER, track_id: 't1', status: 'failed', progress: 10, error_message: 'CUDA out of memory', created_at: 'a' }],
    });
    const user = userEvent.setup();
    render(<ReleaseAgent client={asClient(client)} />);
    await user.click(await screen.findByRole('button', { name: /Night Shift/ }));
    expect(await screen.findByText('CUDA out of memory')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Analyze' }));
    await waitFor(() => expect(db.musaix_analysis_jobs.filter((j) => j.status === 'queued')).toHaveLength(1));
  });

  it('refuses to queue a track whose audio is outside your folder', async () => {
    const { client, db } = fakeSupabase(OWNER, {
      musaix_tracks: [{ id: 't1', user_id: OWNER, title: 'Borrowed', audio_path: 'someone-else/t1.wav', created_at: 'a' }],
    });
    const user = userEvent.setup();
    render(<ReleaseAgent client={asClient(client)} />);
    await user.click(await screen.findByRole('button', { name: 'Analyze' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no audio in your private library/);
    expect(db.musaix_analysis_jobs ?? []).toHaveLength(0);
  });
});
